import { NextResponse } from 'next/server';
import { SipClient, AgentDispatchClient } from 'livekit-server-sdk';

const LIVEKIT_URL = process.env.LIVEKIT_URL;
const API_KEY = process.env.LIVEKIT_API_KEY;
const API_SECRET = process.env.LIVEKIT_API_SECRET;
const SIP_TRUNK_ID = process.env.SIP_TRUNK_ID;
const SIP_ADDRESS = process.env.SIP_ADDRESS || 'sip:deepbisen@sip.linphone.org';
const AGENT_NAME = process.env.AGENT_NAME || 'my-agent';

export const revalidate = 0;

function sanitizeSipDestination(dest: string): string {
  if (!dest) return 'deepbisen';
  let d = dest.trim();
  if (d.toLowerCase().startsWith('sip:')) {
    d = d.slice(4);
  }
  if (d.includes('@')) {
    d = d.split('@')[0];
  }
  return d;
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const userId = body?.user_id || body?.userId || `edubuddy_learner_${Math.floor(Math.random() * 10000)}`;
    const rawDestination = body?.phone_number || body?.phoneNumber || SIP_ADDRESS;
    const cleanDestination = sanitizeSipDestination(rawDestination);
    const trunkId = body?.sip_trunk_id || SIP_TRUNK_ID;

    if (!LIVEKIT_URL || !API_KEY || !API_SECRET) {
      console.warn('[Outbound Call API] Missing LiveKit credentials in environment variables.');
      return NextResponse.json(
        {
          success: false,
          error: 'LiveKit server credentials (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET) are missing.',
        },
        { status: 400 }
      );
    }

    if (!trunkId) {
      console.warn('[Outbound Call API] Missing SIP_TRUNK_ID in environment variables.');
      return NextResponse.json(
        {
          success: false,
          error: 'SIP Trunk ID is not configured. Please define SIP_TRUNK_ID in .env.local',
        },
        { status: 400 }
      );
    }

    const roomName = `edubuddy_outbound_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const callId = `call_${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    console.log(`[OUTBOUND API] Initiating call to '${cleanDestination}' (raw: '${rawDestination}') via trunk '${trunkId}' in room '${roomName}'...`);

    const sipClient = new SipClient(LIVEKIT_URL, API_KEY, API_SECRET);

    // 1. Create SIP Participant call
    const participantInfo = await sipClient.createSipParticipant(
      trunkId,
      cleanDestination,
      roomName,
      {
        participantIdentity: userId,
        participantName: `Learner_${userId}`,
        participantMetadata: JSON.stringify({
          is_outbound: true,
          user_id: userId,
          call_id: callId,
          initiated_at: new Date().toISOString(),
        }),
        playRingtone: true,
        waitUntilAnswered: false,
      }
    );

    // 2. Dispatch EduBuddy agent explicitly to the same room
    try {
      const agentClient = new AgentDispatchClient(LIVEKIT_URL, API_KEY, API_SECRET);
      await agentClient.createDispatch(roomName, AGENT_NAME, {
        metadata: JSON.stringify({
          is_outbound: true,
          user_id: userId,
          call_id: participantInfo.sipCallId || callId,
        }),
      });
      console.log(`[OUTBOUND API] EduBuddy agent '${AGENT_NAME}' dispatched to room '${roomName}'`);
    } catch (dispatchErr) {
      console.warn(`[OUTBOUND API] Explicit agent dispatch warning:`, dispatchErr);
    }

    return NextResponse.json({
      success: true,
      call_id: participantInfo.sipCallId || callId,
      participant_id: participantInfo.sid,
      status: 'initiated',
      room_name: roomName,
      destination: cleanDestination,
      started_at: new Date().toISOString(),
    });
  } catch (error: unknown) {
    console.error('[Outbound Call API Error]:', error);
    const errMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        success: false,
        error: `Outbound call dispatch failed: ${errMessage}`,
      },
      { status: 500 }
    );
  }
}
