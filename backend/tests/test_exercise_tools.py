import json
import pytest
import sys
from pathlib import Path

# Add backend/src to path
sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

from agent import fetch_next_exercise, score_spoken_answer, EXERCISES_FILE


@pytest.mark.asyncio
async def test_fetch_next_exercise_success():
    """Verify fetch_next_exercise returns matched exercise with timestamp recency metadata."""
    res_str = await fetch_next_exercise(level="Beginner", topic="vocabulary")
    res = json.loads(res_str)
    
    assert res["status"] == "success"
    assert "exercise" in res
    assert res["exercise"]["level"] == "Beginner"
    assert "last_updated_date" in res
    assert "dataset_version" in res
    assert "retrieved_at" in res
    assert res["last_updated_date"] == "2026-08-10"


@pytest.mark.asyncio
async def test_fetch_next_exercise_intermediate_math():
    """Verify fetch_next_exercise works for Intermediate math exercises."""
    res_str = await fetch_next_exercise(level="Intermediate", topic="math")
    res = json.loads(res_str)
    
    assert res["status"] == "success"
    assert res["exercise"]["level"] == "Intermediate"
    assert res["exercise"]["topic"] == "math"


@pytest.mark.asyncio
async def test_score_spoken_answer_exact():
    """Verify score_spoken_answer returns 100% score for exact answer."""
    res_str = await score_spoken_answer(
        exercise_id="ex_beg_vocab_01",
        student_answer="Joyful",
        target_answer="Joyful"
    )
    res = json.loads(res_str)
    
    assert res["status"] == "success"
    assert res["score_percentage"] == 100
    assert res["grade"] == "Excellent"
    assert res["is_correct"] is True
    assert "scored_at" in res
    assert "data_source" in res


@pytest.mark.asyncio
async def test_score_spoken_answer_partial():
    """Verify score_spoken_answer returns good effort score for partial word overlap."""
    res_str = await score_spoken_answer(
        exercise_id="ex_int_vocab_01",
        student_answer="Process of green plants making their food with sunlight",
        target_answer="Process by which green plants make their own food using sunlight"
    )
    res = json.loads(res_str)
    
    assert res["status"] == "success"
    assert res["score_percentage"] >= 70
    assert res["is_correct"] is True


@pytest.mark.asyncio
async def test_score_spoken_answer_incorrect():
    """Verify score_spoken_answer returns practice score for wrong answer."""
    res_str = await score_spoken_answer(
        exercise_id="ex_beg_math_03",
        student_answer="100",
        target_answer="42"
    )
    res = json.loads(res_str)
    
    assert res["status"] == "success"
    assert res["score_percentage"] < 50
    assert res["is_correct"] is False


@pytest.mark.asyncio
async def test_fetch_next_exercise_missing_file_fallback():
    """Verify out-loud spoken fallback message when exercise file is missing or fails."""
    # Temporarily point EXERCISES_FILE to non-existent file
    import agent
    original_file = agent.EXERCISES_FILE
    agent.EXERCISES_FILE = Path(__file__).parent / "non_existent.json"
    
    try:
        res_str = await fetch_next_exercise(level="Beginner", topic="vocab")
        res = json.loads(res_str)
        
        assert res["status"] == "error"
        assert "spoken_fallback_message" in res
        assert len(res["spoken_fallback_message"]) > 0
    finally:
        agent.EXERCISES_FILE = original_file
