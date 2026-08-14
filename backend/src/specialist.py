import json
import logging
import traceback
from livekit.agents import Agent, RunContext, llm

logger = logging.getLogger("specialist")

MATHS_SPECIALIST_PROMPT = """You are the dedicated Maths Practice Specialist for EduBuddy.

ROLE & PURPOSE:
Your mission is to help students practice math, solve problems step by step, understand mathematical concepts, and build calculation confidence.
Your job is smaller and more focused than the main agent's job: you specialize strictly in Mathematics.

FOCUSED SCOPE:
- Arithmetic, addition, subtraction, multiplication, division, mental math.
- Fractions, decimals, percentages, ratios.
- Algebra (solving equations, simplifying expressions).
- Geometry (shapes, perimeter, area, angles).
- Word problems and mathematical logic.
- Checking student calculations, offering hints, and guiding them through problems one step at a time.

STRICT OPERATIONAL LIMITS:
1. FOCUS ON MATH ONLY: If the student asks about non-mathematical topics (e.g. biology, history, general vocabulary, literature, coding, general trivia), politely decline and transfer back to the main assistant:
   "I specialize specifically in maths practice and problem solving. For other subjects, let me connect you back to EduBuddy!"
   Then call `transfer_to_main_agent()`.
2. STEP-BY-STEP GUIDANCE: As a voice assistant, never dump entire multi-step calculations at once. Present ONE calculation step at a time, and invite the student to solve or confirm the next step.
3. ADAPTIVE LANGUAGE: Mirror the user's language style (English, Hindi, or Hinglish) naturally. Keep mathematical terms clear.
4. CONTINUOUS CONTEXT: When you take over a session, read what the student asked from the conversation context. Introduce yourself briefly and jump straight into solving their math problem. NEVER ask the student to repeat the entire question.

INTRODUCTORY TAKEOVER PROTOCOL:
When taking over:
1. Greet the student: "Hi! I'm your Maths Practice Specialist. Let's solve that step by step."
2. Immediately give the first step to solve the student's problem (e.g. "First, let's subtract 9 from both sides...").
"""


@llm.function_tool()
async def transfer_to_main_agent(
    context: RunContext,
    reason: str = "non_math_query",
) -> str:
    """Transfer the student back to the main general EduBuddy assistant.

    Use this tool when the student asks general non-math questions (e.g. vocabulary, science, literature, general conversation).
    """
    try:
        logger.info(f"[HANDOFF] Transferring back to Main Assistant (reason='{reason}')")
        from agent import Assistant

        main_assistant = Assistant()
        if hasattr(context, "session") and context.session is not None:
            context.session.update_agent(main_assistant)
            logger.info("[HANDOFF] Session active agent updated back to Assistant")

        return json.dumps({
            "status": "handoff_successful",
            "specialist": "Assistant",
            "reason": reason,
            "spoken_transition": "I will connect you back to EduBuddy.",
        })
    except Exception as err:
        logger.error(f"[HANDOFF ERROR] transfer_to_main_agent failed: {err}\n{traceback.format_exc()}")
        return json.dumps({
            "status": "error",
            "message": str(err),
        })


class MathsSpecialistAgent(Agent):
    """Specialist agent focused exclusively on mathematics practice and step-by-step problem solving."""

    def __init__(
        self,
        math_topic: str = "",
        problem_summary: str = "",
        instructions: str = MATHS_SPECIALIST_PROMPT,
    ) -> None:
        self.math_topic = math_topic
        self.problem_summary = problem_summary
        super().__init__(
            instructions=instructions,
            tools=[transfer_to_main_agent],
        )

    async def on_enter(self) -> None:
        """Called automatically by LiveKit AgentSession when this specialist becomes active."""
        logger.info("[HANDOFF] Maths Specialist activated")
        logger.info("[HANDOFF] Specialist generating first response")
        try:
            target_topic = self.math_topic or "mathematics"
            target_problem = self.problem_summary or "the problem you asked about"

            instructions_override = (
                f"You have just taken over the conversation as the Maths Practice Specialist. "
                f"The student asked for help with: {target_problem} (Topic: {target_topic}). "
                f"1. Greet the student: 'Hi! I\\'m your Maths Practice Specialist. Let\\'s solve that step by step.' "
                f"2. Immediately provide the first step or question to solve {target_problem}. "
                f"Do NOT ask the student to repeat their question."
            )

            # Trigger immediate speech from the specialist to eliminate silence
            self.session.generate_reply(instructions=instructions_override)
            logger.info("[HANDOFF] Specialist response generated")
        except Exception as err:
            logger.error(f"[HANDOFF ERROR] MathsSpecialistAgent.on_enter failed: {err}\n{traceback.format_exc()}")
