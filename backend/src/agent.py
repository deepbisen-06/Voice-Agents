import json
import logging
import re
import traceback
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
    llm,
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

try:
    from db import lookup_user_memory as get_user_memory, save_user_memory as put_user_memory, init_db
except ImportError:
    try:
        from .db import lookup_user_memory as get_user_memory, save_user_memory as put_user_memory, init_db
    except ImportError:
        pass


@llm.function_tool()
async def lookup_user_memory(user_id: str) -> str:
    """Look up a student's persistent learning memory record by user_id or name in SQLite database."""
    try:
        logger.info(f"[MEMORY] Tool execution - lookup_user_memory for user_id='{user_id}'")
        record = get_user_memory(user_id)
        if record:
            logger.info(f"[MEMORY] Tool found user record: {record}")
            return json.dumps({"status": "found", "memory": record})
        logger.info(f"[MEMORY] Tool found no record for user_id='{user_id}'")
        return json.dumps({"status": "not_found", "message": f"No memory record found for '{user_id}'"})
    except Exception as err:
        logger.error(f"[MEMORY ERROR] lookup_user_memory tool exception: {err}\n{traceback.format_exc()}")
        return json.dumps({"status": "error", "message": str(err)})


@llm.function_tool()
async def save_user_memory(
    user_id: str,
    name: str,
    language_preference: str = "Hinglish",
    current_level: str = "Beginner",
    topics_covered: str = "",
    struggling_topics: str = "",
) -> str:
    """Save or update student memory facts to SQLite database ONLY after obtaining explicit caller consent."""
    try:
        logger.info(f"[MEMORY] Tool execution - save_user_memory: user_id='{user_id}', name='{name}'")
        result = put_user_memory(
            user_id=user_id,
            name=name,
            language_preference=language_preference,
            current_level=current_level,
            topics_covered=topics_covered,
            struggling_topics=struggling_topics,
        )
        return json.dumps({"status": "success", "saved_memory": result})
    except Exception as err:
        logger.error(f"[MEMORY ERROR] save_user_memory tool exception: {err}\n{traceback.format_exc()}")
        return json.dumps({"status": "error", "message": str(err)})


# Legacy compatibility aliases
@llm.function_tool()
async def lookup_caller(user_id_or_name: str) -> str:
    return await lookup_user_memory(user_id_or_name)


@llm.function_tool()
async def save_learned_info(
    user_id: str,
    name: str,
    language_preference: str = "Hinglish",
    current_level: str = "",
    topics_covered: str = "",
    mistakes_they_keep_making: str = "",
) -> str:
    return await save_user_memory(
        user_id=user_id,
        name=name,
        language_preference=language_preference,
        current_level=current_level,
        topics_covered=topics_covered,
        struggling_topics=mistakes_they_keep_making,
    )


class Assistant(Agent):
    def __init__(self, instructions: str = SYSTEM_PROMPT) -> None:
        try:
            init_db()
        except Exception as e:
            logger.error(f"[MEMORY ERROR] Assistant init_db error: {e}\n{traceback.format_exc()}")
        super().__init__(
            instructions=instructions,
            tools=[lookup_user_memory, save_user_memory, lookup_caller, save_learned_info],
        )


server = AgentServer()


def prewarm(proc: JobProcess):
    proc.userdata["vad"] = silero.VAD.load()


server.setup_fnc = prewarm


@server.rtc_session(agent_name="my-agent")
async def my_agent(ctx: JobContext):
    logger.info("[AGENT] Starting EduBuddy...")
    logger.info("[AGENT] Initializing database...")
    try:
        init_db()
        logger.info("[AGENT] Database ready")
    except Exception as db_err:
        logger.error(f"[MEMORY ERROR] Database initialization failed: {db_err}\n{traceback.format_exc()}")

    ctx.log_context_fields = {
        "room": ctx.room.name,
    }

    # Connect worker to LiveKit room
    logger.info("[AGENT] Connecting to LiveKit room...")
    await ctx.connect()
    logger.info("[AGENT] Agent connected")

    # Retrieve participant identity (persistent edubuddy_user_id)
    user_id = "unknown_user"
    try:
        participant = await ctx.wait_for_participant()
        if participant and participant.identity:
            user_id = participant.identity
    except Exception as p_err:
        logger.error(f"[AGENT ERROR] Could not retrieve participant identity: {p_err}")

    logger.info(f"[USER] user_id = {user_id}")
    logger.info("[SESSION] New AgentSession started")

    # Perform user memory lookup from SQLite BEFORE initializing agent instructions
    memory_record = None
    try:
        logger.info(f"[MEMORY] Looking up {user_id}")
        memory_record = get_user_memory(user_id)
    except Exception as mem_err:
        logger.error(f"[MEMORY ERROR] Memory lookup failed: {mem_err}\n{traceback.format_exc()}")

    if memory_record and memory_record.get("name"):
        name = memory_record["name"]
        topics = memory_record.get("topics_covered", "")
        struggling = memory_record.get("struggling_topics", "")
        lang = memory_record.get("language_preference", "Hinglish")
        level = memory_record.get("current_level", "Beginner")

        logger.info(f"[MEMORY] User found: {name}")
        instructions = f"""{SYSTEM_PROMPT}

PERSISTENT USER MEMORY RETRIEVED FROM SQLITE DATABASE (User ID: {user_id}):
- Name: {name}
- Language Preference: {lang}
- Current Level: {level}
- Topics Covered: {topics}
- Struggling Topics: {struggling}

RETURNING USER GREETING INSTRUCTION:
Greet the returning student warmly by name:
"Welcome back, {name}! Last time we were learning {topics or 'Python'} and you were having difficulty with {struggling or 'loops'}. Would you like to continue?"
NEVER say "This is a fresh chat" to a returning user."""
    else:
        logger.info(f"[MEMORY] No existing user found")
        instructions = f"""{SYSTEM_PROMPT}

NEW USER CONTEXT (User ID: {user_id}):
- No prior memory record found in SQLite database.

FIRST-TIME USER GREETING INSTRUCTION:
Greet the student as a new learner:
"Namaste! I'm EduBuddy, your AI learning companion. What's your name and what would you like to learn today?"""

    # Initialize AgentSession pipeline with Murf Falcon, Gemini, Deepgram, and turn detector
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
                logger.error(f"[AGENT ERROR] Failed to switch to Hindi TTS: {e}\n{traceback.format_exc()}")
        else:
            logger.info(f"Detected English speech: '{transcript}'")
            try:
                session.tts.update_options(voice="en-IN-anisha")
            except Exception as e:
                logger.error(f"[AGENT ERROR] Failed to switch to English TTS: {e}\n{traceback.format_exc()}")

    # Start AgentSession with Assistant loaded with the retrieved memory!
    await session.start(
        agent=Assistant(instructions=instructions),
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

    logger.info("[AGENT] Session started successfully")


if __name__ == "__main__":
    cli.run_app(server)
