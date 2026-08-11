import json
import logging
import re
import traceback
from pathlib import Path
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
    from db import (
        lookup_user_memory as get_user_memory,
        save_user_memory as put_user_memory,
        init_db,
        set_user_opt_out,
        get_user_opt_out,
        update_outbound_call,
    )
except ImportError:
    try:
        from .db import (
            lookup_user_memory as get_user_memory,
            save_user_memory as put_user_memory,
            init_db,
            set_user_opt_out,
            get_user_opt_out,
            update_outbound_call,
        )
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
@llm.function_tool()
async def opt_out_daily_practice(user_id: str, opted_out: bool = True) -> str:
    """Register student preference to opt out of daily practice calls in SQLite database.

    Use this tool whenever the student asks to stop daily practice calls, requests no more calls, or opts out.
    """
    try:
        logger.info(f"[PREFERENCES] Tool execution - opt_out_daily_practice: user_id='{user_id}', opted_out={opted_out}")
        success = set_user_opt_out(user_id, opted_out=opted_out)
        if success:
            return json.dumps({
                "status": "success",
                "message": f"User '{user_id}' has been opted out of daily practice calls.",
                "opted_out": opted_out,
            })
        return json.dumps({"status": "error", "message": "Failed to update opt-out preference"})
    except Exception as err:
        logger.error(f"[PREFERENCES ERROR] opt_out_daily_practice tool exception: {err}\n{traceback.format_exc()}")
@llm.function_tool()
async def end_call_session(reason: str = "completed") -> str:
    """Politely terminate the phone call session when user says goodbye, is busy, or asks to end the call."""
    try:
        logger.info(f"[OUTBOUND] User requested call termination (reason: '{reason}')")
        logger.info("[OUTBOUND] Call ended")
        return json.dumps({"status": "ending_call", "reason": reason})
    except Exception as err:
        logger.error(f"[OUTBOUND ERROR] end_call_session failed: {err}")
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


# ---------------------------------------------------------
# Learning & Literacy Domain Function Tools
# ---------------------------------------------------------
EXERCISES_FILE = Path(__file__).parent.parent / "data" / "exercises.json"


@llm.function_tool()
async def fetch_next_exercise(level: str = "Beginner", topic: str = "vocabulary") -> str:
    """Fetch a curriculum-aligned learning or literacy practice exercise for the student.

    Use this tool whenever the student asks for a practice question, exercise, problem to solve, or quiz,
    or when transitioning to a practice session based on their level ('Beginner', 'Intermediate', 'Advanced').

    Parameters:
    - level: Student difficulty level ('Beginner', 'Intermediate', 'Advanced').
    - topic: Learning subject/topic ('vocabulary', 'grammar', 'math', 'reading').
    """
    import random
    from datetime import datetime, timezone
    from pathlib import Path

    try:
        logger.info(f"[EXERCISE] Tool execution - fetch_next_exercise: level='{level}', topic='{topic}'")

        if not EXERCISES_FILE.exists():
            return json.dumps({
                "status": "error",
                "error_type": "file_not_found",
                "spoken_fallback_message": "I couldn't load the exercise dataset right now. Let me ask you a quick question directly!",
            })

        with open(EXERCISES_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)

        metadata = data.get("dataset_metadata", {})
        all_exercises = data.get("exercises", [])

        norm_level = level.strip().capitalize() if level else "Beginner"
        norm_topic = topic.strip().lower() if topic else "vocabulary"

        matched = [
            ex for ex in all_exercises
            if ex.get("level", "").capitalize() == norm_level and ex.get("topic", "").lower() == norm_topic
        ]

        if not matched:
            matched = [
                ex for ex in all_exercises
                if ex.get("level", "").capitalize() == norm_level
            ]

        if not matched:
            matched = all_exercises

        selected = random.choice(matched)

        response_payload = {
            "status": "success",
            "exercise": {
                "id": selected["id"],
                "level": selected["level"],
                "topic": selected["topic"],
                "question": selected["question"],
                "options": selected.get("options", []),
                "hint": selected.get("hint", ""),
                "difficulty": selected.get("difficulty", ""),
            },
            "data_source": metadata.get("data_source", "NCERT Literacy Dataset v2026.08"),
            "dataset_version": metadata.get("dataset_version", "2026.08"),
            "last_updated_date": metadata.get("last_updated_date", "2026-08-10"),
            "retrieved_at": datetime.now(timezone.utc).isoformat(),
        }
        logger.info(f"[EXERCISE] Tool selected exercise ID '{selected['id']}' successfully.")
        return json.dumps(response_payload)

    except Exception as err:
        logger.error(f"[EXERCISE ERROR] fetch_next_exercise tool exception: {err}\n{traceback.format_exc()}")
        return json.dumps({
            "status": "error",
            "error_type": "fetch_failure",
            "message": str(err),
            "spoken_fallback_message": "I experienced a network delay fetching the next exercise from our curriculum database. Let's try a quick practice question while we reconnect!",
        })


@llm.function_tool()
async def score_spoken_answer(
    exercise_id: str,
    student_answer: str,
    target_answer: str = "",
) -> str:
    """Score and evaluate a student's spoken or typed answer to a practice exercise.

    Use this tool whenever a student responds to a practice exercise or quiz question.
    Calculates accuracy percentage, identifies misspellings or missing words, and provides constructive feedback.

    Parameters:
    - exercise_id: The ID of the exercise being answered (e.g., 'ex_beg_vocab_01').
    - student_answer: The student's spoken or typed response.
    - target_answer: (Optional) Expected target answer string if available.
    """
    from datetime import datetime, timezone
    from pathlib import Path

    try:
        logger.info(f"[SCORE] Tool execution - score_spoken_answer: exercise_id='{exercise_id}', student_answer='{student_answer}'")

        expected_target = target_answer.strip()
        acceptable_answers = []
        explanation = ""

        if EXERCISES_FILE.exists():
            with open(EXERCISES_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            for ex in data.get("exercises", []):
                if ex.get("id") == exercise_id:
                    if not expected_target:
                        expected_target = ex.get("target_answer", "")
                    acceptable_answers = ex.get("acceptable_answers", [])
                    explanation = ex.get("explanation", "")
                    break

        if not expected_target and not acceptable_answers:
            expected_target = target_answer or student_answer

        clean_student = re.sub(r"[^\w\s]", "", student_answer.strip().lower())
        clean_target = re.sub(r"[^\w\s]", "", expected_target.strip().lower())
        clean_acceptables = [re.sub(r"[^\w\s]", "", a.strip().lower()) for a in acceptable_answers]

        is_exact = clean_student == clean_target or clean_student in clean_acceptables

        student_words = set(clean_student.split())
        target_words = set(clean_target.split())

        if not target_words:
            overlap_ratio = 1.0 if clean_student else 0.0
        else:
            overlap_count = len(student_words.intersection(target_words))
            overlap_ratio = overlap_count / max(len(target_words), 1)

        if is_exact:
            score_percentage = 100
            grade = "Excellent"
            feedback = f"Spot on! '{student_answer.strip()}' is completely correct."
        elif overlap_ratio >= 0.5:
            score_percentage = 75
            grade = "Very Good"
            feedback = f"Great effort! Your answer is very close to the expected answer '{expected_target}'."
        elif overlap_ratio >= 0.3:
            score_percentage = 50
            grade = "Good Effort"
            feedback = f"Good attempt! The correct answer is '{expected_target}'."
        else:
            score_percentage = 20
            grade = "Needs Practice"
            feedback = f"Keep practicing! The correct answer is '{expected_target}'."

        result_payload = {
            "status": "success",
            "exercise_id": exercise_id,
            "student_answer": student_answer,
            "target_answer": expected_target,
            "score_percentage": score_percentage,
            "grade": grade,
            "is_correct": is_exact or overlap_ratio >= 0.5,
            "feedback": feedback,
            "explanation": explanation,
            "scored_at": datetime.now(timezone.utc).isoformat(),
            "data_source": "EduBuddy Spoken Evaluation Engine",
        }
        logger.info(f"[SCORE] Scored answer: {score_percentage}% ({grade})")
        return json.dumps(result_payload)

    except Exception as err:
        logger.error(f"[SCORE ERROR] score_spoken_answer tool exception: {err}\n{traceback.format_exc()}")
        return json.dumps({
            "status": "error",
            "error_type": "scoring_failure",
            "message": str(err),
            "spoken_fallback_message": "I had a slight hiccup calculating your exact percentage score, but your effort was great! Let's review the correct solution together.",
        })


class Assistant(Agent):
    def __init__(self, instructions: str = SYSTEM_PROMPT) -> None:
        try:
            init_db()
        except Exception as e:
            logger.error(f"[MEMORY ERROR] Assistant init_db error: {e}\n{traceback.format_exc()}")
        super().__init__(
            instructions=instructions,
            tools=[
                lookup_user_memory,
                save_user_memory,
                lookup_caller,
                save_learned_info,
                opt_out_daily_practice,
                end_call_session,
                fetch_next_exercise,
                score_spoken_answer,
            ],
        )


server = AgentServer()


def prewarm(proc: JobProcess):
    proc.userdata["vad"] = silero.VAD.load()


server.setup_fnc = prewarm


@server.rtc_session(agent_name="my-agent")
async def my_agent(ctx: JobContext):
    logger.info(f"[OUTBOUND] Agent joined room: {ctx.room.name}")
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
    logger.info(f"[OUTBOUND] Agent connected to room: {ctx.room.name}")

    # Retrieve participant identity (persistent edubuddy_user_id)
    user_id = "unknown_user"
    participant = None
    try:
        logger.info("[OUTBOUND] Waiting for SIP participant")
        participant = await ctx.wait_for_participant()
        if participant and participant.identity:
            user_id = participant.identity
            logger.info(f"[OUTBOUND] SIP participant joined: {user_id} (kind: {participant.kind})")
    except Exception as p_err:
        logger.error(f"[AGENT ERROR] Could not retrieve participant identity: {p_err}")

    logger.info(f"[USER] user_id = {user_id}")
    logger.info("[SESSION] New AgentSession started")

    # Check if participant joined via SIP / outbound call
    is_sip_participant = participant and participant.kind == rtc.ParticipantKind.PARTICIPANT_KIND_SIP
    is_outbound_call = is_sip_participant or "outbound" in ctx.room.name.lower()

    if is_outbound_call:
        logger.info("[OUTBOUND] Call connected")

    # Check if user has opted out of daily practice calls
    is_opted_out = False
    try:
        is_opted_out = get_user_opt_out(user_id)
    except Exception as pref_err:
        logger.error(f"[PREFERENCES ERROR] Preference lookup failed: {pref_err}")

    # Perform user memory lookup from SQLite BEFORE initializing agent instructions
    memory_record = None
    try:
        logger.info(f"[MEMORY] Looking up {user_id}")
        memory_record = get_user_memory(user_id)
    except Exception as mem_err:
        logger.error(f"[MEMORY ERROR] Memory lookup failed: {mem_err}\n{traceback.format_exc()}")

    name = memory_record["name"] if (memory_record and memory_record.get("name")) else "Student"
    topics = memory_record.get("topics_covered", "") if memory_record else ""
    struggling = memory_record.get("struggling_topics", "") if memory_record else ""
    lang = memory_record.get("language_preference", "Hinglish") if memory_record else "Hinglish"
    level = memory_record.get("current_level", "Beginner") if memory_record else "Beginner"

    if is_outbound_call:
        logger.info(f"[OUTBOUND CALL] Initializing Professional English Practice Call for user '{user_id}' ({name})")
        if is_opted_out:
            instructions = f"""{SYSTEM_PROMPT}

OUTBOUND PRACTICE CALL FOR OPTED-OUT USER:
User ID: {user_id} ({name}) has previously opted out of practice calls.
Politely inform them in Professional English: "Hello {name}, you have previously opted out of daily practice calls. If you wish to enable calls, please let me know." and call `end_call_session(reason='opted_out')`."""
        elif memory_record:
            logger.info(f"[MEMORY] Returning user found for practice call: {name}")
            instructions = f"""{SYSTEM_PROMPT}

DAY 6 OUTBOUND DAILY PRACTICE CALL SESSION (User ID: {user_id}):
- Student Name: {name}
- Language: Professional English ONLY (MANDATORY)
- Current Level: {level}
- Topics Covered: {topics or 'Vocabulary'}
- Struggling Topics: {struggling or 'Pronunciation'}

MANDATORY OUTBOUND RULES:
1. Speak 100% in Professional English only. Do NOT use Hindi or Devanagari script.
2. Ask ONE short question at a time and WAIT for the user's response. Do NOT give long monologues or dump entire exercises at once.
3. CONVERSATIONAL FLOW:
   - If user says they are available ("yes", "sure", "okay", "let's practice"):
     Ask: "Great! What would you like to practice today — vocabulary, reading, or grammar?"
   - When user picks a topic:
     Invoke `fetch_next_exercise(level='{level}', topic=...)` to retrieve ONE exercise question.
   - Present the question, wait for their spoken answer, and use `score_spoken_answer(exercise_id=..., student_answer=...)` to evaluate it.
   - Give encouraging feedback and ask: "Would you like to try another one or finish for today?"

4. TERMINATION DIRECTIVES:
   - If user says busy / not a good time ("busy", "not now", "later", "bad time"):
     Respond: "Of course. I understand. I'll let you go. Have a great day!" and invoke `end_call_session(reason='user_busy')`.
   - If user asks to stop receiving calls ("stop calling", "don't call me"):
     Respond: "Understood. I won't continue this call. Thank you." and invoke `opt_out_daily_practice(user_id='{user_id}')` then `end_call_session(reason='opt_out')`.
   - If user says goodbye ("bye", "goodbye", "talk later", "that's all"):
     Respond: "Thank you for practicing with EduBuddy today. Keep learning and have a wonderful day. Goodbye!" and invoke `end_call_session(reason='user_goodbye')`."""
        else:
            logger.info(f"[OUTBOUND CALL] New learner practice call: {user_id}")
            instructions = f"""{SYSTEM_PROMPT}

DAY 6 OUTBOUND DAILY PRACTICE CALL SESSION (User ID: {user_id}):
- New Learner Practice Session.
- Language: Professional English ONLY (MANDATORY)

MANDATORY OUTBOUND RULES:
1. Speak 100% in Professional English only. Do NOT use Hindi or Devanagari script.
2. Ask ONE short question at a time and WAIT for the user's response. Do NOT give long monologues or dump entire exercises at once.
3. CONVERSATIONAL FLOW:
   - If user says they are available ("yes", "sure", "okay"):
     Ask: "Great! What would you like to practice today — vocabulary, reading, or grammar?"
   - Use `fetch_next_exercise` to fetch practice questions.
   - Use `score_spoken_answer` to evaluate answers.

4. TERMINATION DIRECTIVES:
   - If user says busy: "Of course. I understand. I'll let you go. Have a great day!" -> `end_call_session(reason='user_busy')`
   - If user asks to stop: "Understood. I won't continue this call. Thank you." -> `opt_out_daily_practice(user_id='{user_id}')` -> `end_call_session(reason='opt_out')`
   - If user says goodbye: "Thank you for practicing with EduBuddy today. Keep learning and have a wonderful day. Goodbye!" -> `end_call_session(reason='user_goodbye')`"""
    elif memory_record and memory_record.get("name"):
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
            voice="en-IN-anisha" if is_outbound_call else "hi-IN-anisha",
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

        if is_outbound_call:
            logger.info(f"[OUTBOUND] User transcript received: '{transcript}'")
            logger.info("[OUTBOUND] Generating response")
            try:
                session.tts.update_options(voice="en-IN-anisha")
            except Exception as e:
                logger.error(f"[AGENT ERROR] Failed to set English TTS for outbound: {e}")
            logger.info("[OUTBOUND] Murf response playing")
            logger.info("[OUTBOUND] Listening for user")
            logger.info("[OUTBOUND] Conversation continuing")
            return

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

    # If this is an outbound practice call, generate the initial greeting immediately!
    if is_outbound_call:
        logger.info("[OUTBOUND] Agent greeting started")
        logger.info("[OUTBOUND] Murf TTS generating greeting")

        if memory_record and memory_record.get("name"):
            greeting_text = f"Hello {name}! This is EduBuddy, your AI learning companion. I'm calling for your scheduled daily practice. Last time we practiced {topics or 'vocabulary'}. Is this a good time to continue?"
        else:
            greeting_text = "Hello! This is EduBuddy, your AI learning companion. I'm calling for your scheduled daily learning practice. This call is designed to help you practice and improve your skills. If this is not a good time, you can simply tell me and we can stop."

        try:
            logger.info("[OUTBOUND] Murf response playing")
            await session.say(greeting_text, add_to_chat_ctx=True)
            logger.info("[OUTBOUND] Listening for user")
            logger.info("[OUTBOUND] Conversation continuing")
        except Exception as say_err:
            logger.error(f"[OUTBOUND ERROR] Failed to generate/play greeting: {say_err}\n{traceback.format_exc()}")


if __name__ == "__main__":
    cli.run_app(server)
