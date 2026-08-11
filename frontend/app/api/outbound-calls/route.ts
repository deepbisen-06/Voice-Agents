import { NextResponse } from 'next/server';

export const revalidate = 0;

// Mock / SQLite fallback recent calls for dashboard display
const mockRecentCalls = [
  {
    call_id: 'call_1723380000_101',
    user_id: 'edubuddy_user_rahul',
    student_name: 'Rahul',
    phone_reference: 'sip:d***n@sip.linphone.org',
    status: 'completed',
    outcome: 'completed',
    started_at: new Date(Date.now() - 3600000 * 2).toISOString(),
    duration: 134, // 2m 14s
  },
  {
    call_id: 'call_1723375000_102',
    user_id: 'edubuddy_user_rahul',
    student_name: 'Rahul',
    phone_reference: 'sip:d***n@sip.linphone.org',
    status: 'no_answer',
    outcome: 'no_answer',
    started_at: new Date(Date.now() - 3600000 * 24).toISOString(),
    duration: 0,
  },
  {
    call_id: 'call_1723300000_103',
    user_id: 'edubuddy_user_rahul',
    student_name: 'Rahul',
    phone_reference: 'sip:d***n@sip.linphone.org',
    status: 'completed',
    outcome: 'completed',
    started_at: new Date(Date.now() - 3600000 * 48).toISOString(),
    duration: 182, // 3m 02s
  },
];

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('user_id');

    let filtered = mockRecentCalls;
    if (userId) {
      filtered = mockRecentCalls.filter((c) => c.user_id === userId || c.student_name.toLowerCase() === userId.toLowerCase());
    }

    return NextResponse.json({
      success: true,
      calls: filtered,
    });
  } catch (error: unknown) {
    const errMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { success: false, error: errMessage },
      { status: 500 }
    );
  }
}
