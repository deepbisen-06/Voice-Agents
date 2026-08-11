import json
import pytest
from pathlib import Path
import sys

# Add backend/src to path
sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

from db import (
    init_db,
    save_outbound_call,
    update_outbound_call,
    get_outbound_calls,
    set_user_opt_out,
    get_user_opt_out,
    mask_phone_number,
)
from agent import opt_out_daily_practice, fetch_next_exercise, score_spoken_answer


@pytest.fixture
def temp_db(tmp_path: Path) -> Path:
    db_file = tmp_path / "test_outbound.sqlite"
    init_db(db_file)
    return db_file


def test_mask_phone_number():
    """Verify phone numbers and SIP URIs are masked for safe storage and logging."""
    assert mask_phone_number("sip:deepbisen@sip.linphone.org") == "sip:de***n@sip.linphone.org"
    assert mask_phone_number("+919876543210") == "+91****10"
    assert mask_phone_number("") == "unknown"


def test_save_and_update_outbound_call(temp_db: Path):
    """Verify outbound call records can be created, updated, and retrieved."""
    # 1. Save new call
    rec = save_outbound_call(
        call_id="call_999",
        user_id="user_rahul",
        phone_number="sip:deepbisen@sip.linphone.org",
        status="initiated",
        db_path=temp_db,
    )
    assert rec["call_id"] == "call_999"
    assert rec["status"] == "initiated"
    assert rec["phone_reference"] == "sip:de***n@sip.linphone.org"

    # 2. Update status to completed
    upd = update_outbound_call(
        call_id="call_999",
        status="completed",
        outcome="completed",
        duration=120,
        reason="practice_session_finished",
        db_path=temp_db,
    )
    assert upd["status"] == "completed"
    assert upd["outcome"] == "completed"

    # 3. Retrieve history
    history = get_outbound_calls(user_id="user_rahul", limit=5, db_path=temp_db)
    assert len(history) == 1
    assert history[0]["call_id"] == "call_999"
    assert history[0]["duration"] == 120
    assert history[0]["status"] == "completed"


def test_opt_out_preferences(temp_db: Path):
    """Verify user opt-out preferences can be set and checked."""
    # Default is False
    assert get_user_opt_out("user_rahul", db_path=temp_db) is False

    # Set opt-out
    assert set_user_opt_out("user_rahul", opted_out=True, db_path=temp_db) is True
    assert get_user_opt_out("user_rahul", db_path=temp_db) is True

    # Re-enable
    assert set_user_opt_out("user_rahul", opted_out=False, db_path=temp_db) is True
    assert get_user_opt_out("user_rahul", db_path=temp_db) is False


@pytest.mark.asyncio
async def test_opt_out_tool(temp_db: Path, monkeypatch: pytest.MonkeyPatch):
    """Verify opt_out_daily_practice tool execution."""
    import db
    monkeypatch.setattr(db, "DB_PATH", temp_db)

    res_raw = await opt_out_daily_practice("edubuddy_user_rahul", opted_out=True)
    res = json.loads(res_raw)

    assert res["status"] == "success"
    assert res["opted_out"] is True
    assert get_user_opt_out("edubuddy_user_rahul", db_path=temp_db) is True


@pytest.mark.asyncio
async def test_day5_tools_remain_functional():
    """Verify Day 5 learning tools still function seamlessly alongside Day 6."""
    ex_res_str = await fetch_next_exercise(level="Beginner", topic="vocabulary")
    ex_res = json.loads(ex_res_str)
    assert ex_res["status"] == "success"
    assert "exercise" in ex_res

    score_res_str = await score_spoken_answer(
        exercise_id=ex_res["exercise"]["id"],
        student_answer=ex_res["exercise"].get("question", "Joyful"),
        target_answer="Joyful",
    )
    score_res = json.loads(score_res_str)
    assert score_res["status"] == "success"
    assert "score_percentage" in score_res
