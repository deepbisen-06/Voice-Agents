'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart3,
  CheckCircle2,
  XCircle,
  TrendingUp,
  RefreshCw,
  Phone,
  Globe,
  Clock,
  AlertCircle,
  HelpCircle,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/shadcn/utils';

export interface CallMetricData {
  total_calls: number;
  successful_calls: number;
  failed_calls: number;
  success_rate: number;
}

export interface RecentCallItem {
  id?: number;
  call_id: string;
  timestamp: string;
  channel: 'BROWSER' | 'SIP' | string;
  duration: string;
  status: string;
  outcome: 'SUCCESS' | 'FAILED' | 'PENDING' | string;
  failure_category?: string;
  exercise_completed?: boolean;
}

export interface FailureCategoryData {
  user_busy?: number;
  user_declined?: number;
  early_hangup?: number;
  incomplete_session?: number;
  tool_failure?: number;
  api_error?: number;
  no_response?: number;
  [key: string]: number | undefined;
}

interface CallAnalyticsCardProps {
  className?: string;
}

export function CallAnalyticsDashboardCard({ className }: CallAnalyticsCardProps) {
  const [metrics, setMetrics] = useState<CallMetricData>({
    total_calls: 0,
    successful_calls: 0,
    failed_calls: 0,
    success_rate: 0.0,
  });
  const [failureCategories, setFailureCategories] = useState<FailureCategoryData>({});
  const [recentCalls, setRecentCalls] = useState<RecentCallItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const fetchAnalytics = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/analytics');
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          if (data.metrics) setMetrics(data.metrics);
          if (data.failure_categories) setFailureCategories(data.failure_categories);
          if (Array.isArray(data.recent_calls)) setRecentCalls(data.recent_calls);
        }
      }
    } catch (err) {
      console.error('Failed to fetch call analytics:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(fetchAnalytics, 5000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchAnalytics]);

  const getFailureLabel = (category?: string) => {
    if (!category) return 'Incomplete';
    switch (category.toLowerCase()) {
      case 'user_busy':
        return 'User Busy';
      case 'user_declined':
        return 'User Declined';
      case 'early_hangup':
        return 'Early Hangup';
      case 'incomplete_session':
        return 'Incomplete Exercise';
      case 'tool_failure':
        return 'Tool Error';
      case 'api_error':
        return 'API Delay';
      default:
        return category.replace('_', ' ');
    }
  };

  return (
    <div
      className={cn(
        'w-full rounded-3xl border border-slate-200/90 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900/90 p-6 shadow-sm space-y-6 transition-colors duration-200',
        className
      )}
    >
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-zinc-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200/80 dark:border-indigo-800/80 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
            <BarChart3 className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                Call Analytics Dashboard
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-extrabold uppercase">
                DAY 8 LIVE
              </span>
            </div>
            <p className="text-xs text-muted-foreground font-medium">
              Real-time learning interaction metrics & session outcomes
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={cn(
              'px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex items-center gap-1.5',
              autoRefresh
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-100 dark:bg-zinc-800 border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-slate-400'
            )}
          >
            <span className={cn('size-2 rounded-full', autoRefresh ? 'bg-emerald-500 animate-ping' : 'bg-slate-400')} />
            <span>{autoRefresh ? 'Auto 5s' : 'Paused'}</span>
          </button>

          <Button
            variant="outline"
            size="sm"
            onClick={fetchAnalytics}
            disabled={isLoading}
            className="rounded-xl border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <RefreshCw className={cn('size-3.5', isLoading && 'animate-spin')} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* 1. Total Calls Card */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-700/80 space-y-1">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold">
            <span>Total Calls</span>
            <Phone className="size-4 text-indigo-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {metrics.total_calls}
          </div>
          <p className="text-[10px] text-muted-foreground font-medium">Recorded call sessions</p>
        </div>

        {/* 2. Successful Calls Card */}
        <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 space-y-1">
          <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 text-xs font-bold">
            <span>Successful Calls</span>
            <CheckCircle2 className="size-4 text-emerald-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-emerald-700 dark:text-emerald-300">
            {metrics.successful_calls}
          </div>
          <p className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80 font-medium">
            Exercises completed
          </p>
        </div>

        {/* 3. Failed Calls Card */}
        <div className="p-4 rounded-2xl bg-rose-50/60 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/60 space-y-1">
          <div className="flex items-center justify-between text-rose-700 dark:text-rose-400 text-xs font-bold">
            <span>Failed Calls</span>
            <XCircle className="size-4 text-rose-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-rose-700 dark:text-rose-300">
            {metrics.failed_calls}
          </div>
          <p className="text-[10px] text-rose-600/80 dark:text-rose-400/80 font-medium">
            Incomplete sessions
          </p>
        </div>

        {/* 4. Success Rate Card */}
        <div className="p-4 rounded-2xl bg-purple-50/60 dark:bg-purple-950/40 border border-purple-200/80 dark:border-purple-800/60 space-y-1">
          <div className="flex items-center justify-between text-purple-700 dark:text-purple-400 text-xs font-bold">
            <span>Success Rate</span>
            <TrendingUp className="size-4 text-purple-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-purple-700 dark:text-purple-300">
            {metrics.success_rate}%
          </div>
          <p className="text-[10px] text-purple-600/80 dark:text-purple-400/80 font-medium">
            Completion ratio
          </p>
        </div>
      </div>

      {/* Failure Breakdown Pills */}
      {metrics.failed_calls > 0 && (
        <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-zinc-800/40 border border-slate-200/80 dark:border-zinc-700/80 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
            <AlertCircle className="size-4 text-amber-500" />
            <span>Failure Reason Breakdown</span>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(failureCategories).map(([cat, count]) => {
              if (!count || count <= 0) return null;
              return (
                <div
                  key={cat}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300 shadow-2xs"
                >
                  <span className="text-[11px]">{getFailureLabel(cat)}</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[10px] font-extrabold">
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent Calls Table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
            <Clock className="size-4 text-indigo-500" />
            Recent Call Records ({recentCalls.length})
          </h3>
          <span className="text-[10px] text-muted-foreground font-medium flex items-center gap-1">
            <ShieldCheck className="size-3.5 text-emerald-500" />
            Privacy-Protected (Masked Details)
          </span>
        </div>

        {recentCalls.length === 0 ? (
          <div className="p-8 text-center rounded-2xl bg-slate-50 dark:bg-zinc-800/40 border border-dashed border-slate-200 dark:border-zinc-700 space-y-2">
            <BarChart3 className="size-8 text-slate-400 mx-auto" />
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              No calls recorded yet
            </p>
            <p className="text-[11px] text-muted-foreground">
              Start a live voice call or practice session to populate analytics!
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-zinc-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-zinc-800/80 text-slate-700 dark:text-slate-300 font-extrabold border-b border-slate-200 dark:border-zinc-800">
                <tr>
                  <th className="py-2.5 px-3.5">Time</th>
                  <th className="py-2.5 px-3.5">Channel</th>
                  <th className="py-2.5 px-3.5">Duration</th>
                  <th className="py-2.5 px-3.5">Outcome</th>
                  <th className="py-2.5 px-3.5">Category / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/60 font-medium">
                {recentCalls.map((item) => {
                  const isSuccess = item.outcome === 'SUCCESS';
                  const isSip = item.channel === 'SIP';
                  return (
                    <tr
                      key={item.call_id || item.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/50 transition-colors"
                    >
                      <td className="py-2.5 px-3.5 text-slate-900 dark:text-slate-100 font-semibold whitespace-nowrap">
                        {item.timestamp}
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase',
                            isSip
                              ? 'bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                              : 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                          )}
                        >
                          {isSip ? <Phone className="size-3" /> : <Globe className="size-3" />}
                          {item.channel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {item.duration}
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase',
                            isSuccess
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                          )}
                        >
                          {isSuccess ? <CheckCircle2 className="size-3" /> : <XCircle className="size-3" />}
                          {item.outcome}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {isSuccess ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold text-[11px]">
                            Exercise Completed
                          </span>
                        ) : (
                          <span className="text-rose-600/90 dark:text-rose-400/90 font-medium text-[11px]">
                            {getFailureLabel(item.failure_category)}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
