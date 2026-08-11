import argparse
import asyncio
import json
import logging
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from dotenv import load_dotenv

import livekit.api as api

# Ensure backend/src is on python path
sys.path.insert(0, str(Path(__file__).parent))

try:
    from db import save_outbound_call, init_db
except ImportError:
    from .db import save_outbound_call, init_db

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("outbound_call")

# Load environment variables
load_dotenv(".env.local")
load_dotenv()


def sanitize_sip_destination(dest: str) -> str:
    """Extract username or phone number from full SIP URI if needed by LiveKit SipCallTo."""
    if not dest:
        return "deepbisen"
    d = dest.strip()
    if d.lower().startswith("sip:"):
        d = d[4:]
    if "@" in d:
        d = d.split("@", 1)[0]
    return d


async def initiate_outbound_call(
    user_id: str = "edubuddy_user_rahul",
    phone_number: str | None = None,
    trunk_id: str | None = None,
    room_name: str | None = None,
) -> dict:
    """Initiate an outbound SIP call and dispatch EduBuddy agent worker to the room."""
    livekit_url = os.getenv("LIVEKIT_URL")
    api_key = os.getenv("LIVEKIT_API_KEY")
    api_secret = os.getenv("LIVEKIT_API_SECRET")

    sip_trunk = trunk_id or os.getenv("SIP_TRUNK_ID")
    raw_dest = phone_number or os.getenv("SIP_ADDRESS", "sip:deepbisen@sip.linphone.org")
    clean_dest = sanitize_sip_destination(raw_dest)

    if not livekit_url or not api_key or not api_secret:
        logger.error("[ERROR] Missing LIVEKIT_URL, LIVEKIT_API_KEY, or LIVEKIT_API_SECRET in environment.")
        return {"success": False, "error": "Missing LiveKit API credentials"}

    if not sip_trunk:
        logger.error("[ERROR] Missing SIP_TRUNK_ID in environment variables.")
        return {"success": False, "error": "Missing SIP_TRUNK_ID"}

    target_room = room_name or f"edubuddy_outbound_{int(datetime.now().timestamp())}"
    call_id = f"call_{int(datetime.now().timestamp())}"

    logger.info(f"[OUTBOUND] Room created: {target_room}")
    logger.info(f"[OUTBOUND] SIP participant requested for '{clean_dest}' (raw: '{raw_dest}') via trunk '{sip_trunk}'...")

    lk_api = api.LiveKitAPI(url=livekit_url, api_key=api_key, api_secret=api_secret)

    try:
        init_db()

        # Save initial call record in SQLite
        save_outbound_call(
            call_id=call_id,
            user_id=user_id,
            phone_number=raw_dest,
            status="initiated",
        )

        # 1. Request SIP participant call
        sip_req = api.CreateSIPParticipantRequest(
            sip_trunk_id=sip_trunk,
            sip_call_to=clean_dest,
            room_name=target_room,
            participant_identity=user_id,
            participant_name=f"Learner_{user_id}",
            participant_metadata=json.dumps({
                "is_outbound": True,
                "user_id": user_id,
                "call_id": call_id,
                "initiated_at": datetime.now(timezone.utc).isoformat(),
            }),
            play_ringtone=True,
        )

        participant_info = await lk_api.sip.create_sip_participant(sip_req)
        returned_call_id = getattr(participant_info, "sip_call_id", call_id) or call_id
        participant_sid = getattr(participant_info, "sid", "unknown_sid")

        # 2. Dispatch EduBuddy agent worker explicitly to the same room
        logger.info(f"[OUTBOUND] Dispatching EduBuddy agent to room: {target_room}")
        try:
            agent_dispatch_req = api.CreateAgentDispatchRequest(
                agent_name="my-agent",
                room=target_room,
                metadata=json.dumps({
                    "is_outbound": True,
                    "user_id": user_id,
                    "call_id": returned_call_id,
                }),
            )
            await lk_api.agent_dispatch.create_dispatch(agent_dispatch_req)
            logger.info(f"[OUTBOUND] Agent dispatch requested successfully for room '{target_room}'")
        except Exception as dispatch_err:
            logger.warning(f"[OUTBOUND] Agent dispatch warning (auto-dispatch may pick up job): {dispatch_err}")

        logger.info(f"[OUTBOUND] SIP participant call requested successfully! Call ID: {returned_call_id}")

        return {
            "success": True,
            "call_id": returned_call_id,
            "participant_sid": participant_sid,
            "status": "initiated",
            "room_name": target_room,
            "destination": clean_dest,
        }
    except Exception as err:
        logger.error(f"[OUTBOUND CALL FAILED] Error: {err}")
        return {"success": False, "error": str(err)}
    finally:
        # Proper resource cleanup to avoid unclosed client session / connector warnings
        await lk_api.aclose()


def main():
    parser = argparse.ArgumentParser(description="Initiate an EduBuddy Outbound Practice Call")
    parser.add_argument("--user-id", default="edubuddy_user_rahul", help="Learner User ID")
    parser.add_argument("--phone", default=None, help="SIP Address or Username/Phone Number")
    parser.add_argument("--trunk-id", default=None, help="SIP Trunk ID")
    parser.add_argument("--room", default=None, help="LiveKit Room Name")

    args = parser.parse_args()

    result = asyncio.run(initiate_outbound_call(
        user_id=args.user_id,
        phone_number=args.phone,
        trunk_id=args.trunk_id,
        room_name=args.room,
    ))

    print("\n--- Outbound Call Result ---")
    print(json.dumps(result, indent=2))

    if not result.get("success"):
        sys.exit(1)


if __name__ == "__main__":
    main()
