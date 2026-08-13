import { NextResponse } from 'next/server';
import { execSync } from 'child_process';
import path from 'path';
import fs from 'fs';

export const revalidate = 0;

const BACKEND_DIR = path.resolve(process.cwd(), '../backend');
const DB_PATH = path.resolve(BACKEND_DIR, 'data/edubuddy.db');
const PYTHON_PATH = path.resolve(BACKEND_DIR, '.venv/Scripts/python.exe');

export async function GET() {
  try {
    let summary: any = null;

    // 1. Try querying SQLite database via Python backend helper (Primary & exact DB connector)
    if (fs.existsSync(PYTHON_PATH) && fs.existsSync(DB_PATH)) {
      try {
        const command = `"${PYTHON_PATH}" -c "import json, sys; sys.path.insert(0, r'${BACKEND_DIR.replace(/\\/g, '/').replace(/'/g, "\\'")}/src'); from db import get_analytics_summary; print(json.dumps(get_analytics_summary()))"`;
        const stdout = execSync(command, { cwd: BACKEND_DIR, encoding: 'utf-8', timeout: 5000 });
        if (stdout && stdout.trim()) {
          summary = JSON.parse(stdout.trim());
        }
      } catch (execErr) {
        console.warn('[Analytics API] Python execution fallback triggered:', execErr);
      }
    }

    // 2. Secondary fallback via direct sqlite3 Node module if python execution is unavailable
    if (!summary || !summary.success) {
      try {
        if (fs.existsSync(DB_PATH)) {
          const sqlite3 = require('sqlite3').verbose();
          const db = new sqlite3.Database(DB_PATH, sqlite3.OPEN_READONLY);
          const rows: any[] = await new Promise((resolve, reject) => {
            db.all("SELECT * FROM call_analytics ORDER BY id DESC LIMIT 20", [], (err: any, res: any[]) => {
              if (err) reject(err);
              else resolve(res || []);
            });
          });
          db.close();

          const total = rows.length;
          const successful = rows.filter((r) => r.outcome === 'success').length;
          const failed = rows.filter((r) => r.outcome === 'failed').length;
          const rate = total > 0 ? Number((successful / total * 100).toFixed(1)) : 0;

          const recent = rows.map((r) => ({
            id: r.id,
            call_id: r.call_id,
            timestamp: r.started_at ? r.started_at.slice(11, 16) : 'Recent',
            channel: (r.channel || 'browser').toUpperCase(),
            duration: r.duration_seconds ? `${Math.floor(r.duration_seconds / 60)}:${Math.floor(r.duration_seconds % 60).toString().padStart(2, '0')}` : '00:00',
            status: r.status || 'completed',
            outcome: (r.outcome || 'PENDING').toUpperCase(),
            failure_category: r.failure_category,
            exercise_completed: Boolean(r.exercise_completed),
          }));

          summary = {
            success: true,
            metrics: {
              total_calls: total,
              successful_calls: successful,
              failed_calls: failed,
              success_rate: rate,
            },
            failure_categories: {},
            recent_calls: recent,
          };
        }
      } catch {
        // Fallthrough to empty initial metrics
      }
    }

    // 3. Fallback structure if database is brand new with 0 records
    if (!summary || !summary.success) {
      summary = {
        success: true,
        metrics: {
          total_calls: 0,
          successful_calls: 0,
          failed_calls: 0,
          success_rate: 0.0,
        },
        failure_categories: {
          user_busy: 0,
          user_declined: 0,
          early_hangup: 0,
          incomplete_session: 0,
          tool_failure: 0,
          api_error: 0,
          no_response: 0,
        },
        recent_calls: [],
      };
    }

    return NextResponse.json(summary);
  } catch (error: unknown) {
    const errMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { success: false, error: errMessage },
      { status: 500 }
    );
  }
}
