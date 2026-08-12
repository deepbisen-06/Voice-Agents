'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  LifeBuoy,
  AlertTriangle,
  UserCheck,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
  MessageSquare,
  ChevronRight,
  Filter,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/shadcn/utils';

export interface HumanEscalationItem {
  id?: number;
  escalation_id: string;
  user_id: string;
  reason: string;
  summary: string;
  what_agent_checked?: string;
  topic?: string;
  severity: string;
  language?: string;
  preferred_followup?: string;
  status: 'open' | 'in_progress' | 'resolved' | string;
  created_at: string;
}

interface HumanHelpCardProps {
  currentUserId?: string;
  className?: string;
}

export function HumanHelpDashboardCard({
  currentUserId = 'edubuddy_user_rahul',
  className,
}: HumanHelpCardProps) {
  const [escalations, setEscalations] = useState<HumanEscalationItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');

  const fetchEscalations = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/escalations?user_id=${encodeURIComponent(currentUserId)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.escalations)) {
          setEscalations(data.escalations);
        }
      }
    } catch (err) {
      console.error('Failed to fetch human escalations:', err);
    } finally {
      setIsLoading(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    fetchEscalations();
    const interval = setInterval(fetchEscalations, 10000);
    return () => clearInterval(interval);
  }, [fetchEscalations]);

  const handleUpdateStatus = async (escalation_id: string, newStatus: string) => {
    try {
      const res = await fetch('/api/escalations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ escalation_id, status: newStatus }),
      });
      if (res.ok) {
        setEscalations((prev) =>
          prev.map((item) =>
            item.escalation_id === escalation_id ? { ...item, status: newStatus } : item
          )
        );
      }
    } catch (err) {
      console.error('Failed to update escalation status:', err);
    }
  };

  const filteredEscalations = escalations.filter((item) => {
    if (filterStatus === 'ALL') return true;
    return item.status.toUpperCase() === filterStatus;
  });

  return (
    <div
      className={cn(
        'w-full rounded-3xl border border-slate-200/90 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900/90 p-6 shadow-sm space-y-5 transition-colors duration-200',
        className
      )}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-2xl bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 flex items-center justify-center shadow-sm">
            <LifeBuoy className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-extrabold text-base text-slate-900 dark:text-white tracking-tight">
                HUMAN HELP REQUESTS
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] font-bold uppercase tracking-wider">
                DAY 7 ESCALATION
              </span>
            </div>
            <p className="text-xs text-muted-foreground font-medium pt-0.5">
              Auditable support queue for teacher and emotional assistance
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Status Filter */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-zinc-800 p-1 rounded-xl text-xs font-semibold">
            {['ALL', 'OPEN', 'IN_PROGRESS', 'RESOLVED'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer',
                  filterStatus === st
                    ? 'bg-white dark:bg-zinc-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                )}
              >
                {st.replace('_', ' ')}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={fetchEscalations}
            disabled={isLoading}
            className="rounded-xl text-xs font-bold gap-1.5 h-8 cursor-pointer"
          >
            <RefreshCw className={cn('size-3.5', isLoading && 'animate-spin')} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>
      </div>

      {/* Escalations List */}
      <div className="space-y-3">
        {filteredEscalations.length === 0 ? (
          <div className="p-8 text-center space-y-2 rounded-2xl bg-slate-50 dark:bg-zinc-800/40 border border-dashed border-slate-200 dark:border-zinc-700/60">
            <CheckCircle2 className="size-8 text-emerald-500 mx-auto" />
            <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
              No human help requests in queue
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
              Requests created during voice conversations with learner permission appear here.
            </p>
          </div>
        ) : (
          filteredEscalations.map((item) => {
            const isUpset = item.reason === 'learner_upset';
            const isHigh = item.severity === 'high';
            const isResolved = item.status === 'resolved';
            const isInProgress = item.status === 'in_progress';

            return (
              <div
                key={item.escalation_id}
                className={cn(
                  'p-4 rounded-2xl border transition-all duration-200 space-y-3',
                  isUpset
                    ? 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-200/80 dark:border-rose-900/40'
                    : 'bg-slate-50/80 dark:bg-zinc-800/60 border-slate-200 dark:border-zinc-700/80'
                )}
              >
                {/* Item Top Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-xs tracking-mono px-2 py-0.5 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                      {item.escalation_id}
                    </span>

                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide flex items-center gap-1',
                        isUpset
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                      )}
                    >
                      {isUpset ? <AlertTriangle className="size-3" /> : <UserCheck className="size-3" />}
                      {isUpset ? 'Learner Upset' : 'Needs Teacher'}
                    </span>

                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider',
                        isHigh
                          ? 'bg-red-500/20 text-red-600 dark:text-red-400'
                          : 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                      )}
                    >
                      {item.severity} severity
                    </span>
                  </div>

                  {/* Status Badge & Actions */}
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider',
                        isResolved
                          ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                          : isInProgress
                          ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                          : 'bg-blue-500/20 text-blue-600 dark:text-blue-400'
                      )}
                    >
                      ● {item.status.replace('_', ' ')}
                    </span>

                    {/* Status Toggle Action */}
                    <div className="flex items-center gap-1">
                      {!isResolved && (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateStatus(
                              item.escalation_id,
                              isInProgress ? 'resolved' : 'in_progress'
                            )
                          }
                          className="px-2 py-1 rounded-lg bg-white dark:bg-zinc-700 border border-slate-200 dark:border-zinc-600 text-[10px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-600 transition-colors cursor-pointer"
                        >
                          {isInProgress ? 'Mark Resolved' : 'Take Request'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Details Summary */}
                <div className="space-y-1.5 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 leading-relaxed">
                    {item.summary}
                  </p>

                  {item.what_agent_checked && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 font-medium">
                      <strong className="text-slate-700 dark:text-slate-300">What EduBuddy tried:</strong>{' '}
                      {item.what_agent_checked}
                    </p>
                  )}
                </div>

                {/* Footer Metadata */}
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400 font-medium border-t border-slate-200/50 dark:border-zinc-700/50">
                  <div className="flex items-center gap-3">
                    <span>Student: <strong>{item.user_id}</strong></span>
                    <span>Topic: <strong>{item.topic || 'General'}</strong></span>
                    <span>Language: <strong>{item.language || 'English'}</strong></span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Clock className="size-3 text-slate-400" />
                    <span>{new Date(item.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
