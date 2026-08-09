import json
import pytest
from pathlib import Path

from db import get_caller, init_db, save_caller
from agent import lookup_user_memory, save_user_memory, lookup_caller, save_learned_info


@pytest.fixture
def temp_db(tmp_path: Path) -> Path:
    db_file = tmp_path / "test_caller.sqlite"
    init_db(db_file)
    return db_file


def test_init_db(temp_db: Path) -> None:
    assert temp_db.exists()


def test_save_and_get_caller(temp_db: Path) -> None:
    saved = save_caller(
        user_id="user_123",
        name="Rahul",
        language_preference="Hinglish",
        current_level="Beginner",
        topics_covered="Python basics",
        struggling_topics="loops",
        db_path=temp_db,
    )

    assert saved["user_id"] == "user_123"
    assert saved["name"] == "Rahul"
    assert saved["language_preference"] == "Hinglish"
    assert saved["current_level"] == "Beginner"
    assert saved["topics_covered"] == "Python basics"
    assert saved["struggling_topics"] == "loops"

    # Test lookup by user_id
    fetched_by_id = get_caller("user_123", db_path=temp_db)
    assert fetched_by_id is not None
    assert fetched_by_id["name"] == "Rahul"
    assert fetched_by_id["topics_covered"] == "Python basics"

    # Test lookup by name (case insensitive)
    fetched_by_name = get_caller("rahul", db_path=temp_db)
    assert fetched_by_name is not None
    assert fetched_by_name["user_id"] == "user_123"


def test_get_nonexistent_caller(temp_db: Path) -> None:
    res = get_caller("unknown_id", db_path=temp_db)
    assert res is None


@pytest.mark.asyncio
async def test_agent_tools_lookup_and_save(temp_db: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import db
    monkeypatch.setattr(db, "DB_PATH", temp_db)

    # 1. Test lookup before user exists
    not_found_raw = await lookup_user_memory("edubuddy_user_rahul_99")
    not_found = json.loads(not_found_raw)
    assert not_found.get("status") == "not_found"

    # 2. Test saving user memory after consent
    save_result_raw = await save_user_memory(
        user_id="edubuddy_user_rahul_99",
        name="Rahul",
        language_preference="Hinglish",
        current_level="Beginner",
        topics_covered="Python basics",
        struggling_topics="loops",
    )
    save_res = json.loads(save_result_raw)
    assert save_res["status"] == "success"
    assert save_res["saved_memory"]["name"] == "Rahul"

    # 3. Test lookup returning caller memory
    found_raw = await lookup_user_memory("edubuddy_user_rahul_99")
    found = json.loads(found_raw)
    assert found["status"] == "found"
    assert found["memory"]["user_id"] == "edubuddy_user_rahul_99"
    assert found["memory"]["name"] == "Rahul"
    assert found["memory"]["topics_covered"] == "Python basics"
    assert found["memory"]["struggling_topics"] == "loops"


def test_update_existing_caller_facts(temp_db: Path) -> None:
    # Save initial caller record
    save_caller(
        user_id="u_001",
        name="Sunita",
        language_preference="Hindi",
        current_level="Level 1",
        topics_covered="Addition",
        struggling_topics="",
        db_path=temp_db,
    )

    # Update caller record with new topics and mistakes
    updated = save_caller(
        user_id="u_001",
        name="Sunita",
        language_preference="Hindi",
        current_level="Level 1",
        topics_covered="Addition, Subtraction",
        struggling_topics="Carrying digits",
        db_path=temp_db,
    )

    assert updated["current_level"] == "Level 1"
    assert updated["topics_covered"] == "Addition, Subtraction"
    assert updated["struggling_topics"] == "Carrying digits"
