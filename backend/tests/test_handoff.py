"""
Test Suite: Multi-Agent Handoff (Main Agent <-> Maths Practice Specialist)
Tests:
- Specialist agent initialization, instructions, limits, and role
- Automatic speech on takeover via on_enter to eliminate silence
- Handoff tool registration, execution, and graceful fallback
- Path 1: Normal question handled directly by Main Agent (no handoff)
- Path 2: Math question triggers handoff to Maths Practice Specialist
- Context continuity & clear user-facing communication
"""

import json
import pytest
from unittest.mock import MagicMock, AsyncMock, patch

from livekit.agents import RunContext
from agent import Assistant, transfer_to_maths_specialist
from specialist import MathsSpecialistAgent, transfer_to_main_agent, MATHS_SPECIALIST_PROMPT
from prompt import SYSTEM_PROMPT


# ---------------------------------------------------------
# Test Step 2: Specialist Agent Definition & Boundaries
# ---------------------------------------------------------
def test_specialist_agent_initialization():
    """Verify MathsSpecialistAgent is initialized with dedicated prompt, role, and focused tools."""
    specialist = MathsSpecialistAgent(math_topic="algebra", problem_summary="Solve 3x + 9 = 24")
    assert specialist is not None
    assert specialist.math_topic == "algebra"
    assert specialist.problem_summary == "Solve 3x + 9 = 24"
    assert "Maths Practice Specialist" in specialist.instructions
    assert "Arithmetic" in specialist.instructions or "arithmetic" in specialist.instructions
    assert "FOCUS ON MATH ONLY" in specialist.instructions
    assert "INTRODUCTORY TAKEOVER PROTOCOL" in specialist.instructions
    assert len(specialist.tools) >= 1


@pytest.mark.asyncio
async def test_specialist_on_enter_triggers_automatic_speech():
    """Verify that on_enter triggers generate_reply immediately to prevent silence upon handoff."""
    specialist = MathsSpecialistAgent(
        math_topic="algebra",
        problem_summary="Solve 3x + 9 = 24",
    )

    mock_session = MagicMock()
    mock_session.generate_reply = MagicMock()

    # Mock the session property on Agent
    with patch.object(MathsSpecialistAgent, "session", new_callable=lambda: mock_session):
        await specialist.on_enter()

        mock_session.generate_reply.assert_called_once()
        call_kwargs = mock_session.generate_reply.call_args[1]
        assert "instructions" in call_kwargs
        instructions_text = call_kwargs["instructions"]
        assert "Maths Practice Specialist" in instructions_text
        assert "Solve 3x + 9 = 24" in instructions_text
        assert "Do NOT ask the student to repeat" in instructions_text


# ---------------------------------------------------------
# Test Step 3: Main Agent Handoff Tool Registration & Triggers
# ---------------------------------------------------------
def test_main_agent_has_handoff_tool():
    """Verify Assistant agent contains transfer_to_maths_specialist in its tools."""
    assistant = Assistant()
    tool_names = [tool.info.name if hasattr(tool, "info") else getattr(tool, "__name__", str(tool)) for tool in assistant.tools]
    assert "transfer_to_maths_specialist" in tool_names


@pytest.mark.asyncio
async def test_transfer_to_maths_specialist_tool_execution():
    """Verify transfer_to_maths_specialist executes cleanly and updates session active agent."""
    mock_session = MagicMock()
    mock_context = MagicMock(spec=RunContext)
    mock_context.session = mock_session

    result_raw = await transfer_to_maths_specialist(
        context=mock_context,
        math_topic="algebra",
        problem_summary="Solve 2x + 5 = 15",
        reason="user_needs_math_help",
    )

    result = json.loads(result_raw)
    assert result["status"] == "handoff_successful"
    assert result["specialist"] == "MathsSpecialistAgent"
    assert result["math_topic"] == "algebra"
    assert result["problem_summary"] == "Solve 2x + 5 = 15"
    assert "maths specialist" in result["spoken_transition"].lower()

    # Verify session update_agent was called with a MathsSpecialistAgent
    mock_session.update_agent.assert_called_once()
    called_agent = mock_session.update_agent.call_args[0][0]
    assert isinstance(called_agent, MathsSpecialistAgent)
    assert called_agent.math_topic == "algebra"
    assert called_agent.problem_summary == "Solve 2x + 5 = 15"


@pytest.mark.asyncio
async def test_transfer_to_maths_specialist_fallback_on_error():
    """Verify that if handoff fails, graceful spoken fallback is returned."""
    mock_context = MagicMock(spec=RunContext)
    mock_context.session = None  # No active session

    result_raw = await transfer_to_maths_specialist(
        context=mock_context,
        math_topic="algebra",
        problem_summary="Solve 2x + 5 = 15",
    )

    result = json.loads(result_raw)
    assert result["status"] == "error"
    assert result["error_type"] == "handoff_failed"
    assert "spoken_fallback_message" in result
    assert "couldn't connect you to the Maths Specialist" in result["spoken_fallback_message"]


@pytest.mark.asyncio
async def test_transfer_to_main_agent_tool_execution():
    """Verify transfer_to_main_agent switches session back to the Assistant."""
    mock_session = MagicMock()
    mock_context = MagicMock(spec=RunContext)
    mock_context.session = mock_session

    result_raw = await transfer_to_main_agent(
        context=mock_context,
        reason="non_math_query",
    )

    result = json.loads(result_raw)
    assert result["status"] == "handoff_successful"
    assert result["specialist"] == "Assistant"

    # Verify session update_agent was called with an Assistant
    mock_session.update_agent.assert_called_once()
    called_agent = mock_session.update_agent.call_args[0][0]
    assert isinstance(called_agent, Assistant)


# ---------------------------------------------------------
# Test Step 4 & 5: Context Continuity & Spoken Protocol in Prompts
# ---------------------------------------------------------
def test_main_agent_prompt_includes_handoff_protocol():
    """Verify Main Agent prompt contains clear handoff protocol and transition phrases."""
    assert "SPECIALIST HANDOFF DIRECTIVES" in SYSTEM_PROMPT
    assert "transfer_to_maths_specialist" in SYSTEM_PROMPT
    assert "I will connect you to our maths specialist." in SYSTEM_PROMPT


def test_specialist_prompt_includes_takeover_and_continuity_protocol():
    """Verify Specialist prompt contains continuous context and takeover introduction protocol."""
    assert "CONTINUOUS CONTEXT" in MATHS_SPECIALIST_PROMPT
    assert "NEVER ask the student to repeat the entire question" in MATHS_SPECIALIST_PROMPT
    assert "Hi! I'm your Maths Practice Specialist." in MATHS_SPECIALIST_PROMPT


# ---------------------------------------------------------
# Test Step 6: Path 1 (Normal Question) vs Path 2 (Math Question)
# ---------------------------------------------------------
def test_path_1_decision_criteria():
    """Verify Path 1: Non-math questions should be handled directly without triggering handoff."""
    # Check that main agent system prompt instructs answering general science & vocabulary directly
    assert "Explain difficult concepts in simple and easy-to-understand language." in SYSTEM_PROMPT
    assert "Do NOT hand off non-math questions" in SYSTEM_PROMPT


def test_path_2_decision_criteria():
    """Verify Path 2: Math questions trigger handoff with clear problem summary and transition phrase."""
    # Check that main agent system prompt specifies transfer when math questions arrive
    assert "When a student asks for mathematics help, math practice, arithmetic calculations" in SYSTEM_PROMPT


# ---------------------------------------------------------
# End-to-End Multi-Agent Handoff Chain Simulation
# ---------------------------------------------------------
@pytest.mark.asyncio
async def test_end_to_end_handoff_flow_simulation():
    """Verify the full chain: Tool Call -> Agent Switch -> on_enter -> generate_reply."""
    mock_session = MagicMock()
    mock_session.generate_reply = MagicMock()

    mock_context = MagicMock(spec=RunContext)
    mock_context.session = mock_session

    # 1. Main Agent calls handoff tool
    result_raw = await transfer_to_maths_specialist(
        context=mock_context,
        math_topic="algebra",
        problem_summary="Can you help me solve 3x + 9 = 24?",
    )
    result = json.loads(result_raw)
    assert result["status"] == "handoff_successful"

    # 2. Session update_agent was called with MathsSpecialistAgent
    mock_session.update_agent.assert_called_once()
    specialist_instance = mock_session.update_agent.call_args[0][0]

    # 3. Simulate LiveKit invoking on_enter on the new agent
    with patch.object(MathsSpecialistAgent, "session", new_callable=lambda: mock_session):
        await specialist_instance.on_enter()

    # 4. Assert specialist immediately generated reply without silence
    mock_session.generate_reply.assert_called_once()
    gen_kwargs = mock_session.generate_reply.call_args[1]
    assert "3x + 9 = 24" in gen_kwargs["instructions"]
