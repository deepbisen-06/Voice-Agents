import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const revalidate = 0;

// Path to backend SQLite edubuddy.db if accessible directly from Next.js server
const BACKEND_DB_PATH = path.resolve(process.cwd(), '../backend/data/edubuddy.db');

// Fallback initial in-memory mock escalations for frontend display
const mockEscalations = [
  {
    id: 1,
    escalation_id: 'EDU-4821',
    user_id: 'edubuddy_user_rahul',
    reason: 'needs_teacher',
    summary: 'Learner is struggling with vocabulary pronunciation after multiple practice attempts.',
    what_agent_checked: 'Provided two pronunciation explanations and repeated exercise 3 times.',
    topic: 'Vocabulary',
    severity: 'medium',
    language: 'English',
    preferred_followup: 'voice_call',
    status: 'open',
    created_at: new Date(Date.now() - 3600000 * 1).toISOString(),
  },
  {
    id: 2,
    escalation_id: 'EDU-3104',
    user_id: 'edubuddy_user_rahul',
    reason: 'learner_upset',
    summary: 'Learner expressed high frustration during math multiplication practice.',
    what_agent_checked: 'Offered step-by-step hints and encouragement.',
    topic: 'Math',
    severity: 'high',
    language: 'Hinglish',
    preferred_followup: 'voice_call',
    status: 'in_progress',
    created_at: new Date(Date.now() - 3600000 * 5).toISOString(),
  },
];

let liveMemoryEscalations = [...mockEscalations];

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('user_id');

    // Try reading from SQLite db if available via better-sqlite3 or sqlite3, otherwise use live memory list
    let escalations = liveMemoryEscalations;

    try {
      if (fs.existsSync(BACKEND_DB_PATH)) {
        // Attempt dynamically importing sqlite3 or reading DB via sqlite if available
        const sqlite3 = require('sqlite3').verbose();
        const db = new sqlite3.Database(BACKEND_DB_PATH, sqlite3.OPEN_READONLY);
        const rows: any[] = await new Promise((resolve, reject) => {
          db.all(
            "SELECT * FROM human_escalations ORDER BY id DESC LIMIT 50",
            [],
            (err: any, rows: any[]) => {
              if (err) reject(err);
              else resolve(rows);
            }
          );
        });
        db.close();
        if (rows && rows.length > 0) {
          escalations = rows;
        }
      }
    } catch {
      // Fallback to in-memory store
    }

    if (userId) {
      escalations = escalations.filter(
        (item) => item.user_id === userId || item.user_id.toLowerCase().includes(userId.toLowerCase())
      );
    }

    return NextResponse.json({
      success: true,
      escalations,
    });
  } catch (error: unknown) {
    const errMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { success: false, error: errMessage },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { escalation_id, status } = body;

    if (!escalation_id || !status) {
      return NextResponse.json(
        { success: false, error: 'Missing escalation_id or status' },
        { status: 400 }
      );
    }

    // Try updating SQLite db if accessible
    try {
      if (fs.existsSync(BACKEND_DB_PATH)) {
        const sqlite3 = require('sqlite3').verbose();
        const db = new sqlite3.Database(BACKEND_DB_PATH);
        await new Promise<void>((resolve, reject) => {
          db.run(
            "UPDATE human_escalations SET status = ? WHERE escalation_id = ?",
            [status.toLowerCase(), escalation_id],
            (err: any) => {
              if (err) reject(err);
              else resolve();
            }
          );
        });
        db.close();
      }
    } catch {
      // Fallback update in-memory
    }

    liveMemoryEscalations = liveMemoryEscalations.map((item) =>
      item.escalation_id === escalation_id ? { ...item, status: status.toLowerCase() } : item
    );

    return NextResponse.json({
      success: true,
      escalation_id,
      status: status.toLowerCase(),
    });
  } catch (error: unknown) {
    const errMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { success: false, error: errMessage },
      { status: 500 }
    );
  }
}
