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
            # Table for Day 6 outbound call history
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS outbound_calls (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    call_id TEXT UNIQUE NOT NULL,
                    user_id TEXT NOT NULL,
                    phone_reference TEXT NOT NULL,
                    status TEXT NOT NULL,
                    started_at TEXT NOT NULL,
                    ended_at TEXT,
                    duration INTEGER DEFAULT 0,
                    outcome TEXT,
                    retry_count INTEGER DEFAULT 0,
                    reason TEXT
                );
                """
            )
            # Table for Day 6 learner opt-out preferences
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS user_preferences (
                    user_id TEXT PRIMARY KEY,
                    opted_out INTEGER DEFAULT 0,
                    updated_at TEXT NOT NULL
                );
                """
            )
            # Table for Day 7 human help escalations
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS human_escalations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    escalation_id TEXT UNIQUE NOT NULL,
                    user_id TEXT NOT NULL,
                    reason TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    what_agent_checked TEXT,
                    topic TEXT,
                    severity TEXT NOT NULL,
                    language TEXT,
                    preferred_followup TEXT,
                    status TEXT NOT NULL DEFAULT 'open',
                    created_at TEXT NOT NULL
                );
                """
            )
            # Table for Day 8 call analytics
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS call_analytics (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    call_id TEXT UNIQUE NOT NULL,
                    user_id TEXT,
                    channel TEXT NOT NULL,
                    status TEXT NOT NULL,
                    outcome TEXT,
                    failure_category TEXT,
                    exercise_completed INTEGER DEFAULT 0,
                    started_at TEXT NOT NULL,
                    ended_at TEXT,
                    duration_seconds REAL DEFAULT 0,
                    success_reason TEXT,
                    created_at TEXT NOT NULL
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


def mask_phone_number(phone_str: str) -> str:
    """Mask sensitive phone numbers / SIP URIs for logging and safe DB references."""
    if not phone_str:
        return "unknown"
    s = phone_str.strip()
    prefix = ""
    if s.lower().startswith("sip:"):
        prefix = "sip:"
        s = s[4:]
    if "@" in s:
        user_part, domain_part = s.split("@", 1)
        if len(user_part) <= 4:
            masked_user = user_part[0] + "***" if len(user_part) > 1 else "***"
        else:
            masked_user = user_part[:2] + "***" + user_part[-1]
        return f"{prefix}{masked_user}@{domain_part}"
    elif len(s) > 6:
        return f"{prefix}{s[:3]}****{s[-2:]}"
    return f"{prefix}{s[:2]}***"


def save_outbound_call(
    call_id: str,
    user_id: str,
    phone_number: str,
    status: str = "initiated",
    outcome: Optional[str] = None,
    duration: int = 0,
    reason: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> dict[str, Any]:
    """Record a new outbound call initiation in SQLite database."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        now_iso = datetime.now(timezone.utc).isoformat()
        phone_ref = mask_phone_number(phone_number)
        call_id_clean = call_id.strip() if call_id else f"call_{int(datetime.now().timestamp())}"
        user_id_clean = user_id.strip() if user_id else "unknown_user"

        logger.info(f"[OUTBOUND DB] Recording call {call_id_clean} for user '{user_id_clean}' (status: {status})")

        with get_connection(path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                INSERT INTO outbound_calls (call_id, user_id, phone_reference, status, started_at, duration, outcome, reason)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(call_id) DO UPDATE SET
                    status=excluded.status,
                    duration=excluded.duration,
                    outcome=excluded.outcome,
                    reason=excluded.reason
                """,
                (call_id_clean, user_id_clean, phone_ref, status, now_iso, duration, outcome or status, reason),
            )
            conn.commit()

        return {
            "call_id": call_id_clean,
            "user_id": user_id_clean,
            "phone_reference": phone_ref,
            "status": status,
            "started_at": now_iso,
            "outcome": outcome or status,
        }
    except Exception as err:
        logger.error(f"[OUTBOUND DB ERROR] save_outbound_call failed: {err}\n{traceback.format_exc()}")
        return {"call_id": call_id, "status": "error", "error": str(err)}


def update_outbound_call(
    call_id: str,
    status: str,
    outcome: Optional[str] = None,
    duration: int = 0,
    reason: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> dict[str, Any]:
    """Update status, duration, and outcome of an outbound call record."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        now_iso = datetime.now(timezone.utc).isoformat()
        logger.info(f"[OUTBOUND DB] Updating call {call_id} -> status: {status}, outcome: {outcome}")

        with get_connection(path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                UPDATE outbound_calls
                SET status = ?, outcome = ?, duration = ?, ended_at = ?, reason = ?
                WHERE call_id = ?
                """,
                (status, outcome or status, duration, now_iso, reason, call_id),
            )
            conn.commit()
        return {"call_id": call_id, "status": status, "outcome": outcome or status, "updated_at": now_iso}
    except Exception as err:
        logger.error(f"[OUTBOUND DB ERROR] update_outbound_call failed: {err}\n{traceback.format_exc()}")
        return {"call_id": call_id, "status": "error", "error": str(err)}


def get_outbound_calls(user_id: Optional[str] = None, limit: int = 10, db_path: Optional[Path] = None) -> list[dict[str, Any]]:
    """Retrieve recent outbound call records from SQLite."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        with get_connection(path) as conn:
            cursor = conn.cursor()
            if user_id:
                cursor.execute(
                    """
                    SELECT call_id, user_id, phone_reference, status, started_at, ended_at, duration, outcome, retry_count, reason
                    FROM outbound_calls
                    WHERE user_id = ?
                    ORDER BY id DESC
                    LIMIT ?
                    """,
                    (user_id.strip(), limit),
                )
            else:
                cursor.execute(
                    """
                    SELECT call_id, user_id, phone_reference, status, started_at, ended_at, duration, outcome, retry_count, reason
                    FROM outbound_calls
                    ORDER BY id DESC
                    LIMIT ?
                    """,
                    (limit,),
                )
            rows = cursor.fetchall()
            return [dict(row) for row in rows]
    except Exception as err:
        logger.error(f"[OUTBOUND DB ERROR] get_outbound_calls failed: {err}\n{traceback.format_exc()}")
        return []


def set_user_opt_out(user_id: str, opted_out: bool = True, db_path: Optional[Path] = None) -> bool:
    """Set user preference to opt-in or opt-out of daily practice calls."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        now_iso = datetime.now(timezone.utc).isoformat()
        with get_connection(path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                INSERT INTO user_preferences (user_id, opted_out, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    opted_out = excluded.opted_out,
                    updated_at = excluded.updated_at
                """,
                (user_id.strip(), 1 if opted_out else 0, now_iso),
            )
            conn.commit()
        logger.info(f"[PREFERENCES] User '{user_id}' opted_out set to {opted_out}")
        return True
    except Exception as err:
        logger.error(f"[PREFERENCES ERROR] set_user_opt_out failed: {err}\n{traceback.format_exc()}")
        return False


def get_user_opt_out(user_id: str, db_path: Optional[Path] = None) -> bool:
    """Check if user has opted out of daily practice calls."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        with get_connection(path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT opted_out FROM user_preferences WHERE user_id = ?",
                (user_id.strip(),),
            )
            row = cursor.fetchone()
            if row:
                return bool(row["opted_out"])
        return False
    except Exception as err:
        logger.error(f"[PREFERENCES ERROR] get_user_opt_out failed: {err}\n{traceback.format_exc()}")
        return False


# ---------------------------------------------------------
# Day 7 Human Escalation DB Helpers
# ---------------------------------------------------------
import random

def save_human_escalation(
    user_id: str,
    reason: str,
    summary: str,
    what_agent_checked: str = "",
    topic: str = "",
    severity: str = "medium",
    language: str = "English",
    preferred_followup: str = "voice_call",
    escalation_id: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> dict[str, Any]:
    """Save a human escalation request in SQLite database with a unique EDU-XXXX reference ID."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        user_id_clean = user_id.strip() if user_id else "unknown_user"
        reason_clean = reason.strip() if reason else "needs_teacher"
        summary_clean = summary.strip() if summary else "Student requested teacher assistance."
        severity_clean = severity.strip().lower() if severity else "medium"

        if not escalation_id:
            rand_num = random.randint(1000, 9999)
            escalation_id = f"EDU-{rand_num}"

        now_iso = datetime.now(timezone.utc).isoformat()

        with get_connection(path) as conn:
            cursor = conn.cursor()
            # Ensure uniqueness loop if collision occurs
            attempts = 0
            while attempts < 5:
                cursor.execute("SELECT id FROM human_escalations WHERE escalation_id = ?", (escalation_id,))
                if not cursor.fetchone():
                    break
                rand_num = random.randint(1000, 9999)
                escalation_id = f"EDU-{rand_num}"
                attempts += 1

            cursor.execute(
                """
                INSERT INTO human_escalations (
                    escalation_id, user_id, reason, summary, what_agent_checked,
                    topic, severity, language, preferred_followup, status, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
                """,
                (
                    escalation_id,
                    user_id_clean,
                    reason_clean,
                    summary_clean,
                    what_agent_checked.strip(),
                    topic.strip(),
                    severity_clean,
                    language.strip() if language else "English",
                    preferred_followup.strip() if preferred_followup else "voice_call",
                    now_iso,
                ),
            )
            conn.commit()

        logger.info(f"[ESCALATION DB] Saved escalation '{escalation_id}' for user '{user_id_clean}'")

        return {
            "escalation_id": escalation_id,
            "user_id": user_id_clean,
            "reason": reason_clean,
            "summary": summary_clean,
            "what_agent_checked": what_agent_checked,
            "topic": topic,
            "severity": severity_clean,
            "language": language,
            "preferred_followup": preferred_followup,
            "status": "open",
            "created_at": now_iso,
        }
    except Exception as err:
        logger.error(f"[ESCALATION DB ERROR] save_human_escalation failed: {err}\n{traceback.format_exc()}")
        raise err


def get_human_escalations(
    user_id: Optional[str] = None,
    status: Optional[str] = None,
    limit: int = 50,
    db_path: Optional[Path] = None,
) -> list[dict[str, Any]]:
    """Retrieve human escalation requests from SQLite, filtered by user_id or status."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        with get_connection(path) as conn:
            cursor = conn.cursor()
            query = "SELECT * FROM human_escalations"
            params: list[Any] = []
            conditions: list[str] = []

            if user_id:
                conditions.append("user_id = ?")
                params.append(user_id.strip())

            if status:
                conditions.append("LOWER(status) = LOWER(?)")
                params.append(status.strip())

            if conditions:
                query += " WHERE " + " AND ".join(conditions)

            query += " ORDER BY id DESC LIMIT ?"
            params.append(limit)

            cursor.execute(query, params)
            rows = cursor.fetchall()
            return [dict(row) for row in rows]
    except Exception as err:
        logger.error(f"[ESCALATION DB ERROR] get_human_escalations failed: {err}\n{traceback.format_exc()}")
        return []


def get_escalation_by_id(escalation_id: str, db_path: Optional[Path] = None) -> Optional[dict[str, Any]]:
    """Get single escalation record by escalation_id (e.g. EDU-4821)."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        with get_connection(path) as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM human_escalations WHERE escalation_id = ?", (escalation_id.strip(),))
            row = cursor.fetchone()
            return dict(row) if row else None
    except Exception as err:
        logger.error(f"[ESCALATION DB ERROR] get_escalation_by_id failed: {err}\n{traceback.format_exc()}")
        return None


def update_escalation_status(
    escalation_id: str,
    status: str,
    db_path: Optional[Path] = None,
) -> bool:
    """Update status of an escalation ('open', 'in_progress', 'resolved')."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        valid_statuses = ["open", "in_progress", "resolved"]
        clean_status = status.strip().lower()
        if clean_status not in valid_statuses:
            logger.warning(f"[ESCALATION DB] Invalid status '{status}' provided. Must be one of {valid_statuses}")
            return False

        with get_connection(path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                "UPDATE human_escalations SET status = ? WHERE escalation_id = ?",
                (clean_status, escalation_id.strip()),
            )
            conn.commit()
            return cursor.rowcount > 0
    except Exception as err:
        logger.error(f"[ESCALATION DB ERROR] update_escalation_status failed: {err}\n{traceback.format_exc()}")
        return False


def check_duplicate_escalation(
    user_id: str,
    reason: str,
    topic: str = "",
    db_path: Optional[Path] = None,
) -> Optional[dict[str, Any]]:
    """Check if an OPEN escalation already exists for the same user, reason, and topic."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        with get_connection(path) as conn:
            cursor = conn.cursor()
            if topic.strip():
                cursor.execute(
                    """
                    SELECT * FROM human_escalations
                    WHERE user_id = ? AND reason = ? AND LOWER(topic) = LOWER(?) AND LOWER(status) = 'open'
                    ORDER BY id DESC LIMIT 1
                    """,
                    (user_id.strip(), reason.strip(), topic.strip()),
                )
            else:
                cursor.execute(
                    """
                    SELECT * FROM human_escalations
                    WHERE user_id = ? AND reason = ? AND LOWER(status) = 'open'
                    ORDER BY id DESC LIMIT 1
                    """,
                    (user_id.strip(), reason.strip()),
                )
            row = cursor.fetchone()
            return dict(row) if row else None
    except Exception as err:
        logger.error(f"[ESCALATION DB ERROR] check_duplicate_escalation failed: {err}\n{traceback.format_exc()}")
        return None


# ---------------------------------------------------------
# Day 8 Call Analytics DB Helpers
# ---------------------------------------------------------
def record_call_start(
    call_id: str,
    user_id: Optional[str] = None,
    channel: str = "browser",
    db_path: Optional[Path] = None,
) -> dict[str, Any]:
    """Record a new call session start in call_analytics table with status='in_progress' and outcome=NULL."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        now_iso = datetime.now(timezone.utc).isoformat()
        call_id_clean = call_id.strip() if call_id else f"EDU-CALL-{datetime.now().strftime('%Y%m%d')}-{random.randint(1000, 9999)}"
        user_id_clean = user_id.strip() if user_id else "unknown_user"
        channel_clean = channel.strip().lower() if channel else "browser"

        logger.info(f"[ANALYTICS DB] Recording call start: {call_id_clean} (channel: {channel_clean}, user: {user_id_clean})")

        with get_connection(path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                INSERT INTO call_analytics (call_id, user_id, channel, status, outcome, failure_category, exercise_completed, started_at, created_at)
                VALUES (?, ?, ?, 'in_progress', NULL, NULL, 0, ?, ?)
                ON CONFLICT(call_id) DO UPDATE SET
                    status='in_progress',
                    user_id=excluded.user_id,
                    channel=excluded.channel
                """,
                (call_id_clean, user_id_clean, channel_clean, now_iso, now_iso),
            )
            conn.commit()

        return {
            "call_id": call_id_clean,
            "user_id": user_id_clean,
            "channel": channel_clean,
            "status": "in_progress",
            "outcome": None,
            "started_at": now_iso,
        }
    except Exception as err:
        logger.error(f"[ANALYTICS DB ERROR] record_call_start failed: {err}\n{traceback.format_exc()}")
        return {"call_id": call_id, "status": "error", "error": str(err)}


def record_call_success(
    call_id: str,
    exercise_id: Optional[str] = None,
    success_reason: str = "learning_exercise_completed",
    db_path: Optional[Path] = None,
) -> dict[str, Any]:
    """Mark an active call session as successful after valid exercise completion."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        logger.info(f"[ANALYTICS DB] Recording call success for {call_id} (exercise_id: {exercise_id})")

        with get_connection(path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                UPDATE call_analytics
                SET outcome = 'success', exercise_completed = 1, success_reason = ?, failure_category = NULL
                WHERE call_id = ?
                """,
                (success_reason, call_id.strip()),
            )
            conn.commit()
        return {"call_id": call_id, "outcome": "success", "success_reason": success_reason}
    except Exception as err:
        logger.error(f"[ANALYTICS DB ERROR] record_call_success failed: {err}\n{traceback.format_exc()}")
        return {"call_id": call_id, "status": "error", "error": str(err)}


def record_call_failure(
    call_id: str,
    failure_category: str = "incomplete_session",
    db_path: Optional[Path] = None,
) -> dict[str, Any]:
    """Mark an active call session as failed with specific failure category (only if outcome is not already success)."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        logger.info(f"[ANALYTICS DB] Recording call failure for {call_id} (category: {failure_category})")

        with get_connection(path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                UPDATE call_analytics
                SET outcome = 'failed', failure_category = ?
                WHERE call_id = ? AND (outcome IS NULL OR outcome != 'success')
                """,
                (failure_category.strip(), call_id.strip()),
            )
            conn.commit()
        return {"call_id": call_id, "outcome": "failed", "failure_category": failure_category}
    except Exception as err:
        logger.error(f"[ANALYTICS DB ERROR] record_call_failure failed: {err}\n{traceback.format_exc()}")
        return {"call_id": call_id, "status": "error", "error": str(err)}


def finalize_call_record(
    call_id: str,
    ended_at: Optional[str] = None,
    duration_seconds: float = 0,
    status: str = "completed",
    db_path: Optional[Path] = None,
) -> dict[str, Any]:
    """Finalize call record when session ends: set status='completed', calculate duration, and resolve default failure if outcome is NULL."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        end_iso = ended_at or datetime.now(timezone.utc).isoformat()

        logger.info(f"[ANALYTICS DB] Finalizing call {call_id} (duration: {duration_seconds}s, status: {status})")

        with get_connection(path) as conn:
            cursor = conn.cursor()

            # Retrieve existing row to compute duration if 0 passed
            cursor.execute("SELECT started_at, outcome FROM call_analytics WHERE call_id = ?", (call_id.strip(),))
            row = cursor.fetchone()

            calculated_duration = duration_seconds
            if row and ("started_at" in row) and (duration_seconds <= 0 or duration_seconds is None):
                try:
                    start_dt = datetime.fromisoformat(row["started_at"])
                    end_dt = datetime.fromisoformat(end_iso)
                    calculated_duration = max(round((end_dt - start_dt).total_seconds(), 1), 0.0)
                except Exception:
                    calculated_duration = duration_seconds or 0.0

            current_outcome = row["outcome"] if row else None

            # If outcome is still NULL when finalizing, set outcome = 'failed' and failure_category = 'incomplete_session'
            if current_outcome is None:
                cursor.execute(
                    """
                    UPDATE call_analytics
                    SET status = ?, ended_at = ?, duration_seconds = ?, outcome = 'failed', failure_category = 'incomplete_session'
                    WHERE call_id = ?
                    """,
                    (status, end_iso, calculated_duration, call_id.strip()),
                )
            else:
                cursor.execute(
                    """
                    UPDATE call_analytics
                    SET status = ?, ended_at = ?, duration_seconds = ?
                    WHERE call_id = ?
                    """,
                    (status, end_iso, calculated_duration, call_id.strip()),
                )
            conn.commit()

        return {
            "call_id": call_id,
            "status": status,
            "ended_at": end_iso,
            "duration_seconds": calculated_duration,
        }
    except Exception as err:
        logger.error(f"[ANALYTICS DB ERROR] finalize_call_record failed: {err}\n{traceback.format_exc()}")
        return {"call_id": call_id, "status": "error", "error": str(err)}


def get_call_metrics(db_path: Optional[Path] = None) -> dict[str, Any]:
    """Return aggregated metric counts from call_analytics SQLite table."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        with get_connection(path) as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT COUNT(*) AS total FROM call_analytics")
            total_calls = cursor.fetchone()["total"]

            cursor.execute("SELECT COUNT(*) AS successful FROM call_analytics WHERE outcome = 'success'")
            successful_calls = cursor.fetchone()["successful"]

            cursor.execute("SELECT COUNT(*) AS failed FROM call_analytics WHERE outcome = 'failed'")
            failed_calls = cursor.fetchone()["failed"]

            success_rate = round((successful_calls / total_calls * 100.0), 1) if total_calls > 0 else 0.0

            return {
                "total_calls": total_calls,
                "successful_calls": successful_calls,
                "failed_calls": failed_calls,
                "success_rate": success_rate,
            }
    except Exception as err:
        logger.error(f"[ANALYTICS DB ERROR] get_call_metrics failed: {err}\n{traceback.format_exc()}")
        return {
            "total_calls": 0,
            "successful_calls": 0,
            "failed_calls": 0,
            "success_rate": 0.0,
        }


def get_call_analytics(limit: int = 50, user_id: Optional[str] = None, db_path: Optional[Path] = None) -> list[dict[str, Any]]:
    """Retrieve recent call records from SQLite with safe identifier formatting."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        with get_connection(path) as conn:
            cursor = conn.cursor()
            if user_id:
                cursor.execute(
                    """
                    SELECT id, call_id, user_id, channel, status, outcome, failure_category, exercise_completed, started_at, ended_at, duration_seconds, success_reason, created_at
                    FROM call_analytics
                    WHERE user_id = ?
                    ORDER BY id DESC LIMIT ?
                    """,
                    (user_id.strip(), limit),
                )
            else:
                cursor.execute(
                    """
                    SELECT id, call_id, user_id, channel, status, outcome, failure_category, exercise_completed, started_at, ended_at, duration_seconds, success_reason, created_at
                    FROM call_analytics
                    ORDER BY id DESC LIMIT ?
                    """,
                    (limit,),
                )
            rows = cursor.fetchall()
            return [dict(row) for row in rows]
    except Exception as err:
        logger.error(f"[ANALYTICS DB ERROR] get_call_analytics failed: {err}\n{traceback.format_exc()}")
        return []


def get_analytics_summary(db_path: Optional[Path] = None) -> dict[str, Any]:
    """Retrieve complete analytics summary including KPI metrics, failure breakdown, and recent calls."""
    path = db_path if db_path is not None else DB_PATH
    try:
        init_db(path)
        metrics = get_call_metrics(path)
        recent_records = get_call_analytics(limit=20, db_path=path)

        failure_counts = {
            "user_busy": 0,
            "user_declined": 0,
            "early_hangup": 0,
            "incomplete_session": 0,
            "tool_failure": 0,
            "api_error": 0,
            "no_response": 0,
        }

        with get_connection(path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT failure_category, COUNT(*) as count
                FROM call_analytics
                WHERE outcome = 'failed' AND failure_category IS NOT NULL
                GROUP BY failure_category
                """
            )
            for row in cursor.fetchall():
                cat = row["failure_category"]
                if cat in failure_counts:
                    failure_counts[cat] = row["count"]

        # Transform recent records into privacy-safe objects
        formatted_recent = []
        for rec in recent_records:
            st_time = rec.get("started_at", "")
            time_display = "Recent"
            if st_time:
                try:
                    dt = datetime.fromisoformat(st_time)
                    time_display = dt.strftime("%I:%M %p")
                except Exception:
                    time_display = st_time[:16]

            dur_sec = rec.get("duration_seconds") or 0.0
            mins = int(dur_sec // 60)
            secs = int(dur_sec % 60)
            dur_display = f"{mins:02d}:{secs:02d}"

            ch = (rec.get("channel") or "browser").upper()

            formatted_recent.append({
                "id": rec.get("id"),
                "call_id": rec.get("call_id"),
                "timestamp": time_display,
                "channel": ch,
                "duration": dur_display,
                "status": rec.get("status", "completed"),
                "outcome": (rec.get("outcome") or "PENDING").upper(),
                "failure_category": rec.get("failure_category"),
                "exercise_completed": bool(rec.get("exercise_completed")),
            })

        return {
            "success": True,
            "metrics": metrics,
            "failure_categories": failure_counts,
            "recent_calls": formatted_recent,
        }
    except Exception as err:
        logger.error(f"[ANALYTICS DB ERROR] get_analytics_summary failed: {err}\n{traceback.format_exc()}")
        return {
            "success": False,
            "metrics": {"total_calls": 0, "successful_calls": 0, "failed_calls": 0, "success_rate": 0.0},
            "failure_categories": {},
            "recent_calls": [],
            "error": str(err),
        }


# Compatibility aliases
create_call_record = record_call_start
finish_call_record = finalize_call_record


