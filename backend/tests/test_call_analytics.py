import json
import pytest
from pathlib import Path
import sys

# Add backend/src to python path
sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

from db import (
    init_db,
    record_call_start,
    record_call_success,
    record_call_failure,
    finalize_call_record,
    get_call_metrics,
    get_call_analytics,
    get_analytics_summary,
)
from agent import fetch_next_exercise, score_spoken_answer


@pytest.fixture
def temp_db(tmp_path: Path) -> Path:
    """Fixture providing a clean temporary SQLite database with all tables initialized."""
    db_file = tmp_path / "test_analytics.sqlite"
    init_db(db_file)
    return db_file


def test_call_record_creation(temp_db: Path):
    """Verify call start creation sets status='in_progress' and outcome=None (never defaults to failed)."""
    res = record_call_start(
        call_id="EDU-CALL-20260813-0001",
        user_id="edubuddy_user_rahul",
        channel="browser",
        db_path=temp_db,
    )
    assert res["call_id"] == "EDU-CALL-20260813-0001"
    assert res["status"] == "in_progress"
    assert res["outcome"] is None

    # Retrieve from DB to verify exact values
    records = get_call_analytics(user_id="edubuddy_user_rahul", db_path=temp_db)
    assert len(records) == 1
    assert records[0]["status"] == "in_progress"
    assert records[0]["outcome"] is None
    assert records[0]["channel"] == "browser"


def test_sip_channel_storage(temp_db: Path):
    """Verify SIP channel storage."""
    res = record_call_start(
        call_id="EDU-CALL-20260813-SIP1",
        user_id="edubuddy_user_rahul",
        channel="sip",
        db_path=temp_db,
    )
    assert res["channel"] == "sip"
    records = get_call_analytics(limit=1, db_path=temp_db)
    assert records[0]["channel"] == "sip"


def test_record_call_success(temp_db: Path):
    """Verify record_call_success sets outcome='success' and exercise_completed=1."""
    record_call_start("EDU-CALL-101", user_id="rahul", channel="browser", db_path=temp_db)
    succ = record_call_success("EDU-CALL-101", exercise_id="ex_beg_vocab_01", db_path=temp_db)
    assert succ["outcome"] == "success"

    records = get_call_analytics(limit=1, db_path=temp_db)
    assert records[0]["outcome"] == "success"
    assert records[0]["exercise_completed"] == 1
    assert records[0]["success_reason"] == "learning_exercise_completed"


def test_record_call_failure(temp_db: Path):
    """Verify record_call_failure sets outcome='failed' and records accurate failure category."""
    record_call_start("EDU-CALL-102", user_id="rahul", channel="browser", db_path=temp_db)
    fail = record_call_failure("EDU-CALL-102", failure_category="user_busy", db_path=temp_db)
    assert fail["outcome"] == "failed"

    records = get_call_analytics(limit=1, db_path=temp_db)
    assert records[0]["outcome"] == "failed"
    assert records[0]["failure_category"] == "user_busy"


def test_finalize_call_record(temp_db: Path):
    """Verify finalization updates status to completed, calculates duration, and resolves default failure if outcome is NULL."""
    # 1. Successful call finalization
    record_call_start("EDU-CALL-201", user_id="rahul", channel="browser", db_path=temp_db)
    record_call_success("EDU-CALL-201", exercise_id="ex_01", db_path=temp_db)
    fin1 = finalize_call_record("EDU-CALL-201", duration_seconds=124.5, db_path=temp_db)
    assert fin1["duration_seconds"] == 124.5

    records1 = get_call_analytics(limit=1, db_path=temp_db)
    assert records1[0]["status"] == "completed"
    assert records1[0]["outcome"] == "success"

    # 2. Incomplete call finalization (outcome is NULL when finalized -> resolves to failed / incomplete_session)
    record_call_start("EDU-CALL-202", user_id="rahul", channel="sip", db_path=temp_db)
    fin2 = finalize_call_record("EDU-CALL-202", duration_seconds=45.0, db_path=temp_db)
    assert fin2["duration_seconds"] == 45.0

    records2 = get_call_analytics(limit=1, db_path=temp_db)
    assert records2[0]["status"] == "completed"
    assert records2[0]["outcome"] == "failed"
    assert records2[0]["failure_category"] == "incomplete_session"


def test_call_metrics_and_summary_calculation(temp_db: Path):
    """Verify get_call_metrics and get_analytics_summary compute real numbers accurately."""
    # Insert 1 successful call & 1 failed call
    record_call_start("C1", channel="browser", db_path=temp_db)
    record_call_success("C1", exercise_id="ex1", db_path=temp_db)
    finalize_call_record("C1", duration_seconds=100, db_path=temp_db)

    record_call_start("C2", channel="sip", db_path=temp_db)
    record_call_failure("C2", failure_category="user_declined", db_path=temp_db)
    finalize_call_record("C2", duration_seconds=50, db_path=temp_db)

    metrics = get_call_metrics(db_path=temp_db)
    assert metrics["total_calls"] == 2
    assert metrics["successful_calls"] == 1
    assert metrics["failed_calls"] == 1
    assert metrics["success_rate"] == 50.0

    summary = get_analytics_summary(db_path=temp_db)
    assert summary["success"] is True
    assert summary["metrics"]["total_calls"] == 2
    assert summary["failure_categories"]["user_declined"] == 1
    assert len(summary["recent_calls"]) == 2


@pytest.mark.asyncio
async def test_learning_track_exercise_completion_flow(temp_db: Path, monkeypatch: pytest.MonkeyPatch):
    """Verify Day 5 learning tools (fetch_next_exercise + score_spoken_answer) trigger call success."""
    import db
    import agent

    monkeypatch.setattr(db, "DB_PATH", temp_db)

    # 1. Start call
    record_call_start("EDU-CALL-LEARN-01", user_id="rahul", channel="browser", db_path=temp_db)
    monkeypatch.setattr(agent, "LAST_ACTIVE_CALL_ID", "EDU-CALL-LEARN-01")

    # 2. Fetch exercise (must NOT mark call successful yet)
    ex_res = await fetch_next_exercise(level="Beginner", topic="vocabulary")
    ex_data = json.loads(ex_res)
    assert ex_data["status"] == "success"
    ex_id = ex_data["exercise"]["id"]

    rec_mid = get_call_analytics(limit=1, db_path=temp_db)
    assert rec_mid[0]["outcome"] is None  # Still pending!

    # 3. Score spoken answer with valid feedback
    score_res = await score_spoken_answer(
        exercise_id=ex_id,
        student_answer="happy",
        target_answer="happy",
    )
    score_data = json.loads(score_res)
    assert score_data["status"] == "success"

    # 4. Verify call outcome became success!
    rec_end = get_call_analytics(limit=1, db_path=temp_db)
    assert rec_end[0]["outcome"] == "success"
    assert rec_end[0]["exercise_completed"] == 1


def test_analytics_failure_resilience(monkeypatch: pytest.MonkeyPatch):
    """Verify analytics helper failures return safe defaults without throwing fatal exceptions."""
    def bad_connection(*args, **kwargs):
        raise RuntimeError("Database connection error simulated")

    import db
    monkeypatch.setattr(db, "get_connection", bad_connection)

    # Record functions handling exception safely
    res_start = record_call_start("BAD_CALL")
    assert res_start["status"] == "error"

    res_succ = record_call_success("BAD_CALL")
    assert res_succ["status"] == "error"

    metrics = get_call_metrics()
    assert metrics["total_calls"] == 0
    assert metrics["success_rate"] == 0.0


def test_sensitive_info_privacy(temp_db: Path):
    """Verify analytics summary output does NOT contain sensitive user passwords/OTPs/PINs/transcripts."""
    record_call_start("EDU-PRIVACY-01", user_id="sensitive_user", channel="browser", db_path=temp_db)
    record_call_success("EDU-PRIVACY-01", exercise_id="ex_01", db_path=temp_db)
    finalize_call_record("EDU-PRIVACY-01", duration_seconds=120, db_path=temp_db)

    summary = get_analytics_summary(db_path=temp_db)
    summary_str = json.dumps(summary)

    # Ensure sensitive words are absent
    assert "password" not in summary_str.lower()
    assert "otp" not in summary_str.lower()
    assert "pin" not in summary_str.lower()
    assert "transcript" not in summary_str.lower()
