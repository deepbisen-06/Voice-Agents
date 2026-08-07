import logging
import re
from dotenv import load_dotenv
from livekit import rtc
from livekit.agents import (
    Agent,
    AgentServer,
    AgentSession,
    JobContext,
    JobProcess,
    cli,
    inference,
    tokenize,
    room_io,
    UserInputTranscribedEvent,
)
from livekit.plugins import murf, silero, google, deepgram, noise_cancellation
from livekit.plugins.turn_detector.multilingual import MultilingualModel

logger = logging.getLogger("agent")

load_dotenv(".env.local")

try:
    from prompt import SYSTEM_PROMPT
except ImportError:
    try:
        from .prompt import SYSTEM_PROMPT
    except ImportError:
        SYSTEM_PROMPT = """You are a friendly, patient, and supportive AI Learning Assistant for students in India. Help users understand concepts and answer in the user's exact language style."""


class Assistant(Agent):
    def __init__(self) -> None:
        super().__init__(instructions=SYSTEM_PROMPT)


server = AgentServer()


def prewarm(proc: JobProcess):
    proc.userdata["vad"] = silero.VAD.load()


server.setup_fnc = prewarm


@server.rtc_session(agent_name="my-agent")
async def my_agent(ctx: JobContext):
    ctx.log_context_fields = {
        "room": ctx.room.name,
    }

    # Set up a voice AI pipeline using Murf Falcon, Gemini, Deepgram, and the LiveKit turn detector
    session = AgentSession(
        stt=deepgram.STT(model="nova-3", language="multi"),
        llm=google.LLM(
            model="gemini-3.5-flash-lite",
        ),
        tts=murf.TTS(
            voice="hi-IN-anisha",
            locale="en-IN",
            style="Conversation",
            tokenizer=tokenize.basic.SentenceTokenizer(min_sentence_len=2),
            text_pacing=True,
        ),
        turn_detection=MultilingualModel(),
        vad=ctx.proc.userdata["vad"],
        preemptive_generation=True,
    )

    # ---------------------------------------------------------
    # Language Detection & TTS Voice Switcher
    # ---------------------------------------------------------
    @session.on("user_input_transcribed")
    def on_user_input_transcribed(ev: UserInputTranscribedEvent):
        transcript = ev.transcript.strip()
        if not transcript:
            return

        text = transcript.lower()

        # 1. Detect native Hindi / Devanagari script
        has_devanagari = any("\u0900" <= char <= "\u097F" for char in text)

        # 2. Detect common Hinglish / Hindi keywords
        hindi_keywords = {
            "mujhe", "mujh", "mera", "meri", "mere",
            "main", "mai", "hum", "ham",
            "aap", "ap", "tum", "tu",
            "kya", "kyu", "kyun",
            "kaise", "kaisa", "kaisi",
            "hai", "hain", "ho", "tha", "thi",
            "haan", "nahi", "nahin",
            "aur", "lekin",
            "ye", "yeh", "woh", "vo",
            "iska", "uska", "iske", "uske",
            "ka", "ki", "ke",
            "ko", "se", "me", "mein",
            "par", "pe",
            "bhi", "toh", "to",
            "ab", "jab", "tab",
            "samjhao", "samjha",
            "batao", "bataiye",
            "karo", "karna",
            "karu", "karte",
            "chahiye",
            "pata",
            "acha", "achha",
            "kyunki",
            "bas",
            "phir",
            "kuch",
            "bahut",
            "thoda",
            "zyada",
            "shukriya",
            "dhanyawad",
            "namaste",
        }

        words = set(re.findall(r"[a-zA-Z\u0900-\u097F]+", text))
        hindi_word_count = len(words.intersection(hindi_keywords))

        is_hindi_or_hinglish = has_devanagari or hindi_word_count >= 1

        if is_hindi_or_hinglish:
            logger.info(f"Detected Hindi/Hinglish speech: '{transcript}'")
            try:
                session.tts.update_options(voice="hi-IN-anisha")
            except Exception as e:
                logger.error(f"Failed to switch to Hindi TTS: {e}")
        else:
            logger.info(f"Detected English speech: '{transcript}'")
            try:
                session.tts.update_options(voice="en-IN-anisha")
            except Exception as e:
                logger.error(f"Failed to switch to English TTS: {e}")

    # Start session & connect
    await session.start(
        agent=Assistant(),
        room=ctx.room,
        room_options=room_io.RoomOptions(
            audio_input=room_io.AudioInputOptions(
                noise_cancellation=lambda params: (
                    noise_cancellation.BVCTelephony()
                    if params.participant.kind == rtc.ParticipantKind.PARTICIPANT_KIND_SIP
                    else noise_cancellation.BVC()
                ),
            ),
        ),
    )

    await ctx.connect()


if __name__ == "__main__":
    cli.run_app(server)
