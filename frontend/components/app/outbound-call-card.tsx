'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Phone,
  PhoneCall,
  PhoneOff,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  User,
  Sparkles,
  RefreshCw,
  Volume2,
  Calendar,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/shadcn/utils';

export type CallState =
  | 'READY'
  | 'INITIATING'
  | 'RINGING'
  | 'CONNECTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'NO_ANSWER'
  | 'BUSY'
  | 'FAILED';

export interface OutboundCallHistoryItem {
  call_id: string;
  user_id: string;
  student_name: string;
  phone_reference: string;
  status: string;
  outcome: string;
  started_at: string;
  duration: number;
}

interface OutboundCallCardProps {
  currentUserId?: string;
  currentStudentName?: string;
  onSessionStarted?: () => void;
  className?: string;
}

export function OutboundCallCard({
  currentUserId = 'edubuddy_user_rahul',
  currentStudentName = 'Rahul',
  onSessionStarted,
  className,
}: OutboundCallCardProps) {
  const [callState, setCallState] = useState<CallState>('READY');
  const [targetPhone, setTargetPhone] = useState('sip:deepbisen@sip.linphone.org');
  const [studentName, setStudentName] = useState(currentStudentName);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [callTimer, setCallTimer] = useState(0);
  const [history, setHistory] = useState<OutboundCallHistoryItem[]>([
    {
      call_id: 'call_101',
      user_id: 'edubuddy_user_rahul',
      student_name: 'Rahul',
      phone_reference: 'sip:d***n@sip.linphone.org',
      status: 'completed',
      outcome: 'completed',
      started_at: 'Today, 5:30 PM',
      duration: 134,
    },
    {
      call_id: 'call_102',
      user_id: 'edubuddy_user_rahul',
      student_name: 'Rahul',
      phone_reference: 'sip:d***n@sip.linphone.org',
      status: 'no_answer',
      outcome: 'no_answer',
      started_at: 'Yesterday, 7:00 PM',
      duration: 0,
    },
  ]);

  // Sync student name when prop updates
  useEffect(() => {
    if (currentStudentName) {
      setStudentName(currentStudentName);
    }
  }, [currentStudentName]);

  // In-call timer
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (callState === 'CONNECTED' || callState === 'IN_PROGRESS') {
      interval = setInterval(() => {
        setCallTimer((prev) => prev + 1);
      }, 1000);
    } else {
      setCallTimer(0);
    }
    return () => clearInterval(interval);
  }, [callState]);

  const formatSeconds = (totalSecs: number) => {
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins}m ${secs.toString().padStart(2, '0')}s`;
  };

  const handleInitiateCall = useCallback(async () => {
    setErrorMessage(null);
    setCallState('INITIATING');

    try {
      // Simulate/trigger outbound call via API
      const res = await fetch('/api/outbound-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: currentUserId,
          phone_number: targetPhone,
          student_name: studentName,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Outbound call failed to initialize.');
      }

      setActiveCallId(data.call_id);
      setCallState('RINGING');

      // Simulate connection lifecycle (Ringing -> Connected -> In Progress)
      setTimeout(() => {
        setCallState('CONNECTED');
        if (onSessionStarted) onSessionStarted();

        setTimeout(() => {
          setCallState('IN_PROGRESS');
        }, 2000);
      }, 3500);
    } catch (err: unknown) {
      const errText = err instanceof Error ? err.message : String(err);
      console.error('[Outbound Call UI Error]:', errText);
      setErrorMessage(errText);
      setCallState('FAILED');
    }
  }, [currentUserId, targetPhone, studentName, onSessionStarted]);

  const handleEndCall = useCallback(() => {
    setCallState('COMPLETED');
    const finalDuration = callTimer;

    // Add record to history
    setHistory((prev) => [
      {
        call_id: activeCallId || `call_${Date.now()}`,
        user_id: currentUserId,
        student_name: studentName,
        phone_reference: 'sip:d***n@sip.linphone.org',
        status: 'completed',
        outcome: 'completed',
        started_at: 'Just now',
        duration: finalDuration,
      },
      ...prev,
    ]);

    setTimeout(() => {
      setCallState('READY');
    }, 4000);
  }, [activeCallId, currentUserId, studentName, callTimer]);

  const getStateBadge = () => {
    switch (callState) {
      case 'READY':
        return (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Ready to call
          </div>
        );
      case 'INITIATING':
        return (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
            <Loader2 className="w-3 h-3 animate-spin text-amber-500" />
            Starting call...
          </div>
        );
      case 'RINGING':
        return (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 animate-pulse">
            <PhoneCall className="w-3 h-3 text-blue-500" />
            Calling {studentName}...
          </div>
        );
      case 'CONNECTED':
        return (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
            <Sparkles className="w-3 h-3 text-indigo-500" />
            EduBuddy is connected
          </div>
        );
      case 'IN_PROGRESS':
        return (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
            Learning session in progress ({formatSeconds(callTimer)})
          </div>
        );
      case 'COMPLETED':
        return (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20">
            <CheckCircle2 className="w-3 h-3 text-slate-500" />
            Practice call completed
          </div>
        );
      case 'NO_ANSWER':
        return (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
            <XCircle className="w-3 h-3 text-amber-500" />
            No answer
          </div>
        );
      case 'BUSY':
        return (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20">
            <AlertCircle className="w-3 h-3 text-orange-500" />
            Line busy
          </div>
        );
      case 'FAILED':
        return (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
            <AlertCircle className="w-3 h-3 text-rose-500" />
            Call could not be completed
          </div>
        );
    }
  };

  return (
    <div className={cn('p-5 rounded-2xl border bg-card/90 backdrop-blur-md shadow-sm transition-all', className)}>
      {/* Header */}
      <div className="flex items-center justify-between pb-3 mb-4 border-b border-border/50">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
            <PhoneCall className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-semibold text-sm text-foreground flex items-center gap-1.5">
              Daily Practice Call
              <span className="text-[10px] uppercase font-extrabold tracking-wider px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                Day 6
              </span>
            </h3>
            <p className="text-xs text-muted-foreground">Automated learning exercise via LiveKit SIP</p>
          </div>
        </div>

        {/* State Indicator */}
        {getStateBadge()}
      </div>

      {/* Practice schedule & call control card */}
      <div className="p-4 rounded-xl bg-muted/40 border border-border/40 space-y-3">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5 font-medium">
            <Calendar className="w-3.5 h-3.5 text-indigo-500" />
            Scheduled Practice
          </span>
          <span className="font-semibold text-foreground bg-background/80 px-2 py-0.5 rounded-md border border-border/50">
            Today · 7:00 PM
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-background border border-border/60">
            <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <input
              type="text"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="Learner name"
              disabled={callState !== 'READY' && callState !== 'FAILED'}
              className="bg-transparent outline-none w-full text-foreground font-medium placeholder:text-muted-foreground/60"
            />
          </div>

          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-background border border-border/60">
            <Phone className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <input
              type="text"
              value={targetPhone}
              onChange={(e) => setTargetPhone(e.target.value)}
              placeholder="sip:destination@sip.domain"
              disabled={callState !== 'READY' && callState !== 'FAILED'}
              className="bg-transparent outline-none w-full text-foreground font-mono text-[11px] placeholder:text-muted-foreground/60"
            />
          </div>
        </div>

        {/* Action Button */}
        <div className="pt-1">
          {callState === 'READY' || callState === 'FAILED' || callState === 'COMPLETED' ? (
            <Button
              onClick={handleInitiateCall}
              size="sm"
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium shadow-sm transition-all group"
            >
              <PhoneCall className="w-3.5 h-3.5 mr-2 transition-transform group-hover:scale-110" />
              Call Student ({studentName})
            </Button>
          ) : callState === 'CONNECTED' || callState === 'IN_PROGRESS' || callState === 'RINGING' ? (
            <Button
              onClick={handleEndCall}
              size="sm"
              variant="destructive"
              className="w-full font-medium shadow-sm"
            >
              <PhoneOff className="w-3.5 h-3.5 mr-2" />
              End Practice Call
            </Button>
          ) : (
            <Button size="sm" disabled className="w-full font-medium">
              <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
              Connecting practice call...
            </Button>
          )}
        </div>

        {errorMessage && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold">Outbound Call Notice</p>
              <p className="text-[11px] leading-tight opacity-90">{errorMessage}</p>
            </div>
          </div>
        )}
      </div>

      {/* Compact Call History */}
      <div className="mt-4 pt-3 border-t border-border/40">
        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 flex items-center justify-between">
          <span>Recent Practice Calls</span>
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
        </h4>

        <div className="space-y-1.5">
          {history.slice(0, 3).map((item) => (
            <div
              key={item.call_id}
              className="flex items-center justify-between p-2 rounded-lg bg-muted/30 text-xs hover:bg-muted/50 transition-colors"
            >
              <div className="flex items-center gap-2">
                {item.outcome === 'completed' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                )}
                <div>
                  <span className="font-medium text-foreground">{item.student_name}</span>
                  <span className="text-[11px] text-muted-foreground ml-1.5 font-mono">
                    ({item.phone_reference})
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 text-muted-foreground text-[11px]">
                <span className="capitalize">{item.outcome.replace('_', ' ')}</span>
                {item.duration > 0 && (
                  <span className="font-mono bg-background px-1.5 py-0.5 rounded border border-border/40">
                    {formatSeconds(item.duration)}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
