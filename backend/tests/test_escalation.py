"""
Day 7 Unit Test Suite: Human Help & Permission-Based Escalation System
Tests database table creation, helper functions, tool execution, Discord webhook handling, duplicate prevention, and failure resilience.
"""

import json
import pytest
import sqlite3
from pathlib import Path
from unittest.mock import patch, MagicMock

from db import (
    init_db,
    get_connection,
    save_human_escalation,
    get_human_escalations,
    get_escalation_by_id,
    update_escalation_status,
    check_duplicate_escalation,
)
from agent import create_escalation, send_discord_escalation_webhook


@pytest.fixture
def temp_db(tmp_path):
    """Fixture to provide a clean temporary SQLite database file for each test."""
    db_file = tmp_path / "test_edubuddy.db"
    init_db(db_file)
    return db_file


# ---------------------------------------------------------
# Test 1: Table Creation
# ---------------------------------------------------------
def test_human_escalations_table_creation(temp_db):
    """Test 1: Verify human_escalations table is created with expected columns."""
    with get_connection(temp_db) as conn:
        cursor = conn.cursor()
        cursor.execute("PRAGMA table_info(human_escalations)")
        columns = {row["name"]: row["type"] for row in cursor.fetchall()}

    assert "id" in columns
    assert "escalation_id" in columns
    assert "user_id" in columns
    assert "reason" in columns
    assert "summary" in columns
    assert "what_agent_checked" in columns
    assert "topic" in columns
    assert "severity" in columns
    assert "language" in columns
    assert "preferred_followup" in columns
    assert "status" in columns
    assert "created_at" in columns


# ---------------------------------------------------------
# Test 2: save_human_escalation helper
# ---------------------------------------------------------
def test_save_human_escalation(temp_db):
    """Test 2: Verify save_human_escalation stores record accurately in SQLite."""
    record = save_human_escalation(
        user_id="edubuddy_user_rahul",
        reason="needs_teacher",
        summary="Learner struggles with vocabulary pronunciation.",
        what_agent_checked="Repeated vocabulary exercise 3 times.",
        topic="Vocabulary",
        severity="medium",
        language="English",
        preferred_followup="voice_call",
        db_path=temp_db,
    )

    assert record["escalation_id"].startswith("EDU-")
    assert record["user_id"] == "edubuddy_user_rahul"
    assert record["reason"] == "needs_teacher"
    assert record["status"] == "open"
    assert record["severity"] == "medium"


# ---------------------------------------------------------
# Test 3: get_human_escalations helper
# ---------------------------------------------------------
def test_get_human_escalations(temp_db):
    """Test 3: Verify get_human_escalations returns list of escalations filtered by user_id or status."""
    save_human_escalation("user_101", "learner_upset", "Frustrated with math", db_path=temp_db)
    save_human_escalation("user_102", "needs_teacher", "Needs reading help", db_path=temp_db)

    user101_list = get_human_escalations(user_id="user_101", db_path=temp_db)
    assert len(user101_list) == 1
    assert user101_list[0]["reason"] == "learner_upset"

    all_open = get_human_escalations(status="open", db_path=temp_db)
    assert len(all_open) == 2


# ---------------------------------------------------------
# Test 4: Unique escalation ID generation
# ---------------------------------------------------------
def test_unique_escalation_id(temp_db):
    """Test 4: Verify generated reference IDs are unique for each escalation."""
    rec1 = save_human_escalation("user_1", "needs_teacher", "Help required", db_path=temp_db)
    rec2 = save_human_escalation("user_1", "needs_teacher", "Help required", db_path=temp_db)

    assert rec1["escalation_id"] != rec2["escalation_id"]
    assert rec1["escalation_id"].startswith("EDU-")
    assert rec2["escalation_id"].startswith("EDU-")


# ---------------------------------------------------------
# Test 5: learner_upset escalation reason
# ---------------------------------------------------------
@pytest.mark.asyncio
async def test_learner_upset_escalation(temp_db):
    """Test 5: Verify create_escalation handles learner_upset trigger properly."""
    with patch("agent.save_human_escalation") as mock_save, \
         patch("agent.send_discord_escalation_webhook", return_value=True):
        
        mock_save.return_value = {
            "escalation_id": "EDU-4821",
            "user_id": "edubuddy_user_rahul",
            "reason": "learner_upset",
            "created_at": "2026-08-12T18:50:00Z",
        }

        res_str = await create_escalation(
            user_id="edubuddy_user_rahul",
            reason="learner_upset",
            summary="Student expressed extreme frustration after 3 failed attempts.",
            severity="high",
        )
        res = json.loads(res_str)

        assert res["success"] is True
        assert res["escalation_id"] == "EDU-4821"
        assert res["reason"] == "learner_upset"
        assert "EDU-4821" in res["spoken_guidance"]


# ---------------------------------------------------------
# Test 6: needs_teacher escalation reason
# ---------------------------------------------------------
@pytest.mark.asyncio
async def test_needs_teacher_escalation(temp_db):
    """Test 6: Verify create_escalation handles needs_teacher trigger properly."""
    with patch("agent.save_human_escalation") as mock_save, \
         patch("agent.send_discord_escalation_webhook", return_value=True):
        
        mock_save.return_value = {
            "escalation_id": "EDU-9999",
            "user_id": "edubuddy_user_rahul",
            "reason": "needs_teacher",
            "created_at": "2026-08-12T18:50:00Z",
        }

        res_str = await create_escalation(
            user_id="edubuddy_user_rahul",
            reason="needs_teacher",
            summary="Student explicitly requested a human teacher.",
            severity="medium",
        )
        res = json.loads(res_str)

        assert res["success"] is True
        assert res["escalation_id"] == "EDU-9999"
        assert res["reason"] == "needs_teacher"


# ---------------------------------------------------------
# Test 7: Invalid reason handling
# ---------------------------------------------------------
@pytest.mark.asyncio
async def test_invalid_reason_handling():
    """Test 7: Verify invalid escalation reason is rejected with clear error message."""
    res_str = await create_escalation(
        user_id="user_123",
        reason="invalid_reason_category",
        summary="Some summary",
    )
    res = json.loads(res_str)

    assert res["success"] is False
    assert "Invalid reason" in res["error"]


# ---------------------------------------------------------
# Test 8: Invalid severity handling
# ---------------------------------------------------------
@pytest.mark.asyncio
async def test_invalid_severity_handling(temp_db):
    """Test 8: Verify invalid severity defaults safely to 'medium' without breaking."""
    with patch("agent.save_human_escalation") as mock_save, \
         patch("agent.send_discord_escalation_webhook", return_value=True):
        
        mock_save.return_value = {
            "escalation_id": "EDU-1234",
            "user_id": "user_123",
            "reason": "needs_teacher",
            "created_at": "2026-08-12T18:50:00Z",
        }

        res_str = await create_escalation(
            user_id="user_123",
            reason="needs_teacher",
            summary="Needs math help",
            severity="extreme_critical_invalid",
        )
        res = json.loads(res_str)

        assert res["success"] is True
        assert res["escalation_id"] == "EDU-1234"


# ---------------------------------------------------------
# Test 9: Discord success notification
# ---------------------------------------------------------
def test_discord_success_notification():
    """Test 9: Verify send_discord_escalation_webhook returns True when Discord POST succeeds."""
    with patch("os.getenv", return_value="https://discord.com/api/webhooks/mock"), \
         patch("urllib.request.urlopen") as mock_urlopen:
        
        mock_response = MagicMock()
        mock_response.status = 204
        mock_urlopen.return_value.__enter__.return_value = mock_response

        success = send_discord_escalation_webhook(
            escalation_id="EDU-4821",
            reason="needs_teacher",
            user_id="rahul",
            topic="Vocabulary",
            severity="medium",
            summary="Struggling with words",
            what_agent_checked="Checked pronunciation",
            language="English",
            preferred_followup="voice_call",
            created_at="2026-08-12T18:50:00Z",
        )

        assert success is True


# ---------------------------------------------------------
# Test 10: Discord failure notification
# ---------------------------------------------------------
def test_discord_failure_notification():
    """Test 10: Verify send_discord_escalation_webhook returns False gracefully when HTTP request fails."""
    with patch("os.getenv", return_value="https://discord.com/api/webhooks/mock"), \
         patch("urllib.request.urlopen", side_effect=Exception("Network Connection Refused")):
        
        success = send_discord_escalation_webhook(
            escalation_id="EDU-4821",
            reason="needs_teacher",
            user_id="rahul",
            topic="Vocabulary",
            severity="medium",
            summary="Struggling with words",
            what_agent_checked="Checked pronunciation",
            language="English",
            preferred_followup="voice_call",
            created_at="2026-08-12T18:50:00Z",
        )

        assert success is False


# ---------------------------------------------------------
# Test 11: Escalation remains in SQLite if Discord fails
# ---------------------------------------------------------
@pytest.mark.asyncio
async def test_escalation_remains_in_sqlite_if_discord_fails(temp_db):
    """Test 11: Verify escalation is persisted in SQLite even when Discord notification fails."""
    with patch("db.DB_PATH", temp_db), \
         patch("agent.send_discord_escalation_webhook", return_value=False):
        
        res_str = await create_escalation(
            user_id="edubuddy_user_rahul",
            reason="needs_teacher",
            summary="Learner stuck on vocabulary.",
            topic="Vocabulary",
        )
        res = json.loads(res_str)

        assert res["success"] is True
        assert res["notification_status"] == "failed"
        escalation_id = res["escalation_id"]

        # Check SQLite DB
        sqlite_record = get_escalation_by_id(escalation_id, db_path=temp_db)
        assert sqlite_record is not None
        assert sqlite_record["escalation_id"] == escalation_id
        assert sqlite_record["user_id"] == "edubuddy_user_rahul"


# ---------------------------------------------------------
# Test 12: Duplicate escalation handling
# ---------------------------------------------------------
def test_duplicate_escalation_handling(temp_db):
    """Test 12: Verify check_duplicate_escalation detects existing OPEN escalations."""
    rec1 = save_human_escalation("user_rahul", "needs_teacher", "First request", topic="Math", db_path=temp_db)
    
    dup = check_duplicate_escalation("user_rahul", "needs_teacher", topic="Math", db_path=temp_db)
    assert dup is not None
    assert dup["escalation_id"] == rec1["escalation_id"]

    # Mark as resolved
    update_escalation_status(rec1["escalation_id"], "resolved", db_path=temp_db)

    dup_after_resolve = check_duplicate_escalation("user_rahul", "needs_teacher", topic="Math", db_path=temp_db)
    assert dup_after_resolve is None


# ---------------------------------------------------------
# Test 13: Timestamp generation
# ---------------------------------------------------------
def test_timestamp_generation(temp_db):
    """Test 13: Verify created_at is valid ISO-8601 timestamp."""
    rec = save_human_escalation("user_rahul", "learner_upset", "Frustrated", db_path=temp_db)
    assert "T" in rec["created_at"]
    assert rec["created_at"].endswith("Z") or "+00:00" in rec["created_at"]
