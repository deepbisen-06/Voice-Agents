import json
import logging
import sqlite3
import traceback
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

logger = logging.getLogger("agent.db")

# Stable DB Path: backend/data/edubuddy.db
DATA_DIR = Path(__file__).parent.parent / "data"
DB_PATH = DATA_DIR / "edubuddy.db"


def get_connection(db_path: Optional[Path] = None) -> sqlite3.Connection:
    path = db_path if db_path is not None else DB_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: Optional[Path] = None) -> None:
    """Initialize SQLite database schema for users_memory in backend/data/edubuddy.db."""
    path = db_path if db_path is not None else DB_PATH
    try:
        with get_connection(path) as conn:
            cursor = conn.cursor()
            # Primary table: users_memory
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS users_memory (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT UNIQUE NOT NULL,
                    name TEXT NOT NULL,
                    language_preference TEXT,
                    current_level TEXT,
                    topics_covered TEXT,
                    struggling_topics TEXT,
                    last_interaction TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )
            # Legacy compatibility table: callers
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS callers (
                    user_id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    language_preference TEXT,
                    current_level TEXT,
                    topics_covered TEXT,
                    struggling_topics TEXT,
                    facts TEXT NOT NULL,
                    last_interaction TEXT NOT NULL
                );
                """
            )
            conn.commit()
    except Exception as err:
        logger.error(f"[MEMORY ERROR] SQLite init_db failed: {err}\n{traceback.format_exc()}")


def lookup_user_memory(user_id_or_name: str, db_path: Optional[Path] = None) -> Optional[dict[str, Any]]:
    """
    Query SQLite database using user_id or name.
    Logs explicit trace information:
    [USER] user_id = ...
    [MEMORY] Looking up ...
    [MEMORY] User found: Rahul
    """
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        query_str = user_id_or_name.strip() if user_id_or_name else ""
        if not query_str:
            return None

        logger.info(f"[USER] user_id = {query_str}")
        logger.info(f"[MEMORY] Looking up {query_str}")

        with get_connection(path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT user_id, name, language_preference, current_level, topics_covered, struggling_topics, last_interaction, created_at, updated_at
                FROM users_memory
                WHERE user_id = ? OR LOWER(name) = LOWER(?)
                LIMIT 1
                """,
                (query_str, query_str),
            )
            row = cursor.fetchone()
            if not row:
                cursor.execute(
                    """
                    SELECT user_id, name, language_preference, current_level, topics_covered, struggling_topics, last_interaction, created_at, updated_at
                    FROM users_memory
                    WHERE LOWER(name) LIKE LOWER(?)
                    LIMIT 1
                    """,
                    (f"%{query_str}%",),
                )
                row = cursor.fetchone()

            # Fallback check on legacy callers table if empty
            if not row:
                cursor.execute(
                    """
                    SELECT user_id, name, language_preference, current_level, topics_covered, struggling_topics, facts, last_interaction
                    FROM callers
                    WHERE user_id = ? OR LOWER(name) = LOWER(?)
                    LIMIT 1
                    """,
                    (query_str, query_str),
                )
                row = cursor.fetchone()

            if not row:
                logger.info(f"[MEMORY] No existing user found for user_id = {query_str}")
                return None

            name = row["name"]
            logger.info(f"[MEMORY] User found: {name}")

            return {
                "user_id": row["user_id"],
                "name": name,
                "language_preference": row["language_preference"] or "Hinglish",
                "current_level": row["current_level"] or "Beginner",
                "topics_covered": row["topics_covered"] or "",
                "struggling_topics": row["struggling_topics"] or "",
                "last_interaction": row["last_interaction"],
            }
    except Exception as err:
        logger.error(f"[MEMORY ERROR] Lookup failed: {err}\n{traceback.format_exc()}")
        return None


def save_user_memory(
    user_id: str,
    name: str,
    language_preference: str = "Hinglish",
    current_level: str = "Beginner",
    topics_covered: str = "",
    struggling_topics: str = "",
    facts: Optional[dict[str, Any]] = None,
    db_path: Optional[Path] = None,
) -> dict[str, Any]:
    """
    Save or update user memory in SQLite using UPSERT on unique user_id.
    Logs explicit trace information:
    [MEMORY] Saving memory for ...
    [MEMORY] Memory saved successfully
    """
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        user_id_clean = user_id.strip() if user_id else "unknown_user"
        name_clean = name.strip() if name else "Student"
        lang_clean = language_preference.strip() if language_preference else "Hinglish"
        level_clean = current_level.strip() if current_level else "Beginner"
        topics_clean = topics_covered.strip() if topics_covered else ""
        struggling_clean = struggling_topics.strip() if struggling_topics else ""
        now_iso = datetime.now(timezone.utc).isoformat()

        logger.info(f"[MEMORY] Saving memory for {user_id_clean}")

        # Retrieve existing record if present to update last_interaction & merge topics
        existing = lookup_user_memory(user_id_clean, db_path=path)
        created_at = existing["created_at"] if (existing and "created_at" in existing) else now_iso

        with get_connection(path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                INSERT INTO users_memory (user_id, name, language_preference, current_level, topics_covered, struggling_topics, last_interaction, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    name=excluded.name,
                    language_preference=excluded.language_preference,
                    current_level=excluded.current_level,
                    topics_covered=excluded.topics_covered,
                    struggling_topics=excluded.struggling_topics,
                    last_interaction=excluded.last_interaction,
                    updated_at=excluded.updated_at
                """,
                (user_id_clean, name_clean, lang_clean, level_clean, topics_clean, struggling_clean, now_iso, created_at, now_iso),
            )
            # Sync to callers legacy table for compatibility
            cursor.execute(
                """
                INSERT INTO callers (user_id, name, language_preference, current_level, topics_covered, struggling_topics, facts, last_interaction)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    name=excluded.name,
                    language_preference=excluded.language_preference,
                    current_level=excluded.current_level,
                    topics_covered=excluded.topics_covered,
                    struggling_topics=excluded.struggling_topics,
                    last_interaction=excluded.last_interaction
                """,
                (user_id_clean, name_clean, lang_clean, level_clean, topics_clean, struggling_clean, json.dumps({"current_level": level_clean, "topics_covered": topics_clean, "struggling_topics": struggling_clean}), now_iso),
            )
            conn.commit()

        logger.info(f"[MEMORY] Memory saved successfully for {user_id_clean}")

        return {
            "user_id": user_id_clean,
            "name": name_clean,
            "language_preference": lang_clean,
            "current_level": level_clean,
            "topics_covered": topics_clean,
            "struggling_topics": struggling_clean,
            "last_interaction": now_iso,
        }
    except Exception as err:
        logger.error(f"[MEMORY ERROR] Save memory failed: {err}\n{traceback.format_exc()}")
        return {
            "user_id": user_id,
            "name": name,
            "status": "error",
            "error": str(err),
        }


# Aliases for compatibility
get_caller = lookup_user_memory
save_caller = save_user_memory
