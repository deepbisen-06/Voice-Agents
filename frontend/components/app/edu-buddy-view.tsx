'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useTheme } from 'next-themes';
import { ConnectionState } from 'livekit-client';
import {
  useAgent,
  useLocalParticipant,
  useSessionContext,
  useSessionMessages,
  useVoiceAssistant,
} from '@livekit/components-react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  RotateCcw,
  Sparkles,
  BookOpen,
  CheckCircle2,
  Globe2,
  MessageSquareText,
  Loader2,
  PhoneOff,
  Atom,
  Calculator,
  Compass,
  ShieldCheck,
  Clock,
  Lock,
  User,
  Bot,
  Play,
  Sun,
  Moon,
} from 'lucide-react';
import type { AppConfig } from '@/app-config';
import { AgentAudioVisualizerBar } from '@/components/agents-ui/agent-audio-visualizer-bar';
import { StartAudioButton } from '@/components/agents-ui/start-audio-button';
import { EduBuddyLogo } from '@/components/app/edu-buddy-logo';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/shadcn/utils';

interface EduBuddyViewProps {
  appConfig: AppConfig;
}

export function EduBuddyView({ appConfig }: EduBuddyViewProps) {
  const session = useSessionContext();
  const { isConnected, connectionState, start, end } = session;
  const agent = useAgent();
  const { state: agentState } = agent;
  const { state: vaState, audioTrack } = useVoiceAssistant();
  const { messages } = useSessionMessages(session);
  const { localParticipant } = useLocalParticipant();
  const { resolvedTheme, setTheme } = useTheme();

  const [mounted, setMounted] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [micError, setMicError] = useState(false);
  const [sessionTimer, setSessionTimer] = useState(0);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [activeMobileTab, setActiveMobileTab] = useState<'voice' | 'transcript'>('voice');

  const wasConnectedRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const transcriptSectionRef = useRef<HTMLDivElement>(null);

  // Prevent SSR hydration mismatch for theme toggle
  useEffect(() => {
    setMounted(true);
  }, []);

  // Active call duration timer (MM:SS) - starts when connected, resets on disconnect
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isConnected) {
      interval = setInterval(() => {
        setSessionTimer((prev) => prev + 1);
      }, 1000);
    } else {
      setSessionTimer(0);
    }
    return () => clearInterval(interval);
  }, [isConnected]);

  // Format seconds to MM:SS
  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Auto-scroll transcript when new messages arrive
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // Track state transitions to detect clean call termination
  useEffect(() => {
    if (isConnected) {
      wasConnectedRef.current = true;
      setHasEnded(false);
    } else if (wasConnectedRef.current && connectionState === ConnectionState.Disconnected) {
      setHasEnded(true);
    }
  }, [isConnected, connectionState]);

  // Handle microphone permission check and starting call
  const handleStart = useCallback(async () => {
    setMicError(false);
    setHasEnded(false);

    // Browser permission check fallback
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      try {
        const permissionStatus = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        if (permissionStatus.state === 'denied') {
          console.warn('[EduBuddy] Microphone permission denied in browser settings.');
          setMicError(true);
          return;
        }
      } catch {
        // Permissions query optional fallback
      }
    }

    try {
      await start();
    } catch (err: unknown) {
      console.error('[EduBuddy] Connection or microphone access failed:', err);
      setMicError(true);
    }
  }, [start]);

  // Handle ending call using existing handler
  const handleEnd = useCallback(async () => {
    try {
      setHasEnded(true);
      await end();
    } catch (err) {
      console.error('[EduBuddy] Error ending session:', err);
    }
  }, [end]);

  // Handle Try Again for mic error
  const handleTryAgainMic = useCallback(() => {
    setMicError(false);
    handleStart();
  }, [handleStart]);

  // Toggle local participant microphone using existing handler
  const isMicEnabled = localParticipant?.isMicrophoneEnabled ?? true;
  const handleToggleMic = useCallback(async () => {
    if (localParticipant) {
      try {
        await localParticipant.setMicrophoneEnabled(!isMicEnabled);
      } catch (err) {
        console.error('[EduBuddy] Toggle mic error:', err);
      }
    }
  }, [localParticipant, isMicEnabled]);

  // Scroll to transcript view on mobile
  const scrollToTranscript = () => {
    setActiveMobileTab('transcript');
    transcriptSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // Agent State Determination
  const effectiveAgentState = (agentState || vaState) as string | undefined;

  const isStateSpeaking =
    isConnected && (effectiveAgentState === 'speaking' || effectiveAgentState === 'thinking');

  const isStateListening =
    isConnected && !isStateSpeaking;

  const isStateConnecting =
    connectionState === ConnectionState.Connecting;

  const isStateCallEnded =
    hasEnded && !isConnected && connectionState === ConnectionState.Disconnected;

  const isStateReady =
    !isConnected && !isStateConnecting && !isStateCallEnded && !micError;

  // Agent Status Badge configuration
  let statusText = 'EDUBUDDY IS READY';
  let statusDotColor = 'bg-emerald-500';
  let statusPingColor = 'bg-emerald-400';
  let statusBadgeBg = 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20';

  if (micError) {
    statusText = 'MICROPHONE ACCESS BLOCKED';
    statusDotColor = 'bg-rose-500';
    statusPingColor = 'bg-rose-400';
    statusBadgeBg = 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20';
  } else if (isStateConnecting) {
    statusText = 'CONNECTING TO EDUBUDDY';
    statusDotColor = 'bg-amber-500';
    statusPingColor = 'bg-amber-400';
    statusBadgeBg = 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20';
  } else if (isStateSpeaking) {
    statusText = 'EDUBUDDY IS SPEAKING';
    statusDotColor = 'bg-indigo-500';
    statusPingColor = 'bg-indigo-400';
    statusBadgeBg = 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/20';
  } else if (isStateListening) {
    statusText = 'EDUBUDDY IS LISTENING';
    statusDotColor = 'bg-sky-500';
    statusPingColor = 'bg-sky-400';
    statusBadgeBg = 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20';
  } else if (isStateCallEnded) {
    statusText = 'SESSION ENDED';
    statusDotColor = 'bg-slate-400';
    statusPingColor = 'hidden';
    statusBadgeBg = 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20';
  }

  const isDark = mounted ? resolvedTheme === 'dark' : true;

  return (
    <div className="min-h-screen w-full bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans selection:bg-purple-500 selection:text-white transition-colors duration-200">
      
      {/* ================= 1. TOP HEADER ================= */}
      <header className="sticky top-0 z-50 w-full border-b border-slate-200/90 dark:border-zinc-800/90 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between shadow-xs">
        
        {/* LEFT: EduBuddy Logo + Active Online Indicator */}
        <div className="flex items-center gap-3">
          <EduBuddyLogo size="sm" showText showSubtitle={false} />
          
          <div className="hidden sm:flex flex-col border-l border-slate-200 dark:border-zinc-800 pl-3">
            <span className="text-xs font-bold tracking-tight text-slate-900 dark:text-white leading-none">
              AI VOICE LEARNING ASSISTANT
            </span>
            <div className="flex items-center gap-1.5 pt-1">
              <span className="relative flex size-2">
                <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
              </span>
              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 tracking-wide uppercase">
                ACTIVE WORKSPACE
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT: Real Session Timer, Language Status & Theme Toggle */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Active Call Session Timer */}
          <div
            title={isConnected ? 'Session in progress' : 'Session timer'}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-mono font-bold text-slate-700 dark:text-slate-300"
          >
            <Clock className={cn('size-3.5', isConnected ? 'text-indigo-500 animate-pulse' : 'text-slate-400')} />
            <span>{formatTimer(sessionTimer)}</span>
          </div>

          {/* Multilingual Active Indicator */}
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200/80 dark:border-indigo-800/60 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
            <Globe2 className="size-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Multilingual Active</span>
          </div>

          {/* COMPACT THEME TOGGLE BUTTON */}
          {mounted ? (
            <button
              type="button"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-800 text-xs font-semibold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
            >
              {isDark ? (
                <>
                  <Sun className="size-3.5 text-amber-500" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="size-3.5 text-indigo-500" />
                  <span>Dark</span>
                </>
              )}
            </button>
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <Moon className="size-3.5 text-indigo-500" />
              <span>Dark</span>
            </div>
          )}
        </div>
      </header>

      {/* ================= 2. LEARNING MODE BANNER ================= */}
      <div className="w-full bg-gradient-to-r from-indigo-900 via-purple-900 to-indigo-950 text-white px-4 sm:px-6 lg:px-8 py-2.5 shadow-inner">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm font-medium">
          <div className="flex items-center gap-2 overflow-hidden text-ellipsis whitespace-nowrap">
            <span className="inline-flex items-center justify-center size-5 rounded-full bg-amber-400/20 text-amber-300 shrink-0">
              💡
            </span>
            <span className="font-bold text-amber-300 uppercase tracking-wider text-[11px]">
              LEARNING MODE ACTIVE
            </span>
            <span className="text-slate-200 opacity-90 hidden md:inline">•</span>
            <span className="text-slate-100 opacity-95">
              EduBuddy helps you understand concepts step by step. Speak naturally in Hindi, English, or Hinglish.
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-3 text-xs font-semibold opacity-85 shrink-0">
            <span className="px-2 py-0.5 rounded bg-white/10">Real-time Speech</span>
            <span>•</span>
            <span className="px-2 py-0.5 rounded bg-white/10">Murf Falcon Voice</span>
          </div>
        </div>
      </div>

      {/* Mobile Workspace Tabs Selector */}
      <div className="lg:hidden flex border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-4 py-2 gap-2">
        <button
          onClick={() => setActiveMobileTab('voice')}
          className={cn(
            'flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-2',
            activeMobileTab === 'voice'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-slate-100 dark:bg-zinc-900 text-slate-600 dark:text-slate-400'
          )}
        >
          <Mic className="size-3.5" />
          Voice Workspace
        </button>
        <button
          onClick={() => setActiveMobileTab('transcript')}
          className={cn(
            'flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-2',
            activeMobileTab === 'transcript'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-slate-100 dark:bg-zinc-900 text-slate-600 dark:text-slate-400'
          )}
        >
          <MessageSquareText className="size-3.5" />
          Live Transcript ({messages.length})
        </button>
      </div>

      {/* ================= 3. MAIN WORKSPACE ================= */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* ================= LEFT COLUMN: LIVE LEARNING TRANSCRIPT (35%) ================= */}
        <div
          ref={transcriptSectionRef}
          className={cn(
            'lg:col-span-4 lg:flex flex-col gap-6 w-full',
            activeMobileTab === 'transcript' ? 'flex' : 'hidden lg:flex'
          )}
        >
          {/* Live Transcript Container Card */}
          <div className="w-full rounded-3xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 shadow-xl shadow-slate-200/50 dark:shadow-none p-5 flex flex-col h-[520px] sm:h-[580px] relative overflow-hidden transition-colors duration-200">
            
            {/* Transcript Panel Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-zinc-800 shrink-0">
              <div className="flex items-center gap-2">
                <div className="size-8 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <MessageSquareText className="size-4" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-bold text-sm text-slate-900 dark:text-white tracking-tight leading-none">
                      LIVE LEARNING TRANSCRIPT
                    </h2>
                    {isConnected && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[9px] font-bold uppercase tracking-wider">
                        <span className="size-1.5 rounded-full bg-rose-500 animate-pulse" />
                        LIVE
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground pt-0.5 font-medium">
                    Real-time speech dialogue
                  </p>
                </div>
              </div>

              {/* Status badge: Secure Session */}
              <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/60 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                <Lock className="size-3" />
                <span>Secure Session</span>
              </div>
            </div>

            {/* Transcript Messages Scrollable List */}
            <div
              ref={scrollRef}
              className="flex-1 overflow-y-auto py-4 space-y-4 pr-1 text-xs [scrollbar-width:thin]"
            >
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3 text-muted-foreground">
                  <div className="size-12 rounded-2xl bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-slate-400">
                    <MessageSquareText className="size-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-700 dark:text-slate-300">
                      No transcript messages yet
                    </p>
                    <p className="text-[11px] max-w-xs leading-relaxed">
                      Click "START LEARNING" and speak in Hindi, English, or Hinglish. Your live dialogue will appear here step-by-step.
                    </p>
                  </div>
                </div>
              ) : (
                messages.map((msg) => {
                  const isUser = msg.from?.isLocal;
                  const timeFormatted = new Date(msg.timestamp || Date.now()).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <div
                      key={msg.id}
                      className={cn(
                        'flex flex-col space-y-1.5 max-w-[92%] animate-in fade-in slide-in-from-bottom-2 duration-200',
                        isUser ? 'ml-auto items-end' : 'mr-auto items-start'
                      )}
                    >
                      {/* Sender label & timestamp */}
                      <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400 px-1">
                        {isUser ? (
                          <>
                            <span>YOU</span>
                            <User className="size-3 text-indigo-500" />
                          </>
                        ) : (
                          <>
                            <Bot className="size-3 text-purple-500" />
                            <span className="text-purple-600 dark:text-purple-400">EDUBUDDY</span>
                          </>
                        )}
                        <span className="text-[9px] opacity-70 font-normal">• {timeFormatted}</span>
                      </div>

                      {/* Speech Bubble */}
                      <div
                        className={cn(
                          'p-3.5 rounded-2xl text-xs leading-relaxed shadow-xs',
                          isUser
                            ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-tr-xs font-medium'
                            : 'bg-slate-100 dark:bg-zinc-800 text-slate-900 dark:text-slate-100 rounded-tl-xs border border-slate-200/80 dark:border-zinc-700/80'
                        )}
                      >
                        {msg.message}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Scroll bottom indicator when connected */}
            {isConnected && (
              <div className="pt-2 border-t border-slate-100 dark:border-zinc-800/80 flex items-center justify-between text-[11px] text-muted-foreground font-medium shrink-0">
                <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live Listening
                </span>
                <span>Auto-scrolling</span>
              </div>
            )}
          </div>

          {/* Suggested Learning Topics */}
          <div className="w-full rounded-3xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-5 shadow-sm space-y-3 transition-colors duration-200">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-indigo-500" />
                LEARNING WITH EDUBUDDY
              </span>
              <span className="text-[10px] text-muted-foreground font-semibold">Suggested</span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              <div className="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50 flex items-center gap-2 text-indigo-900 dark:text-indigo-200">
                <Calculator className="size-4 text-indigo-600 dark:text-indigo-400" />
                <span>Mathematics</span>
              </div>
              <div className="p-2.5 rounded-xl bg-purple-50/70 dark:bg-purple-950/40 border border-purple-100 dark:border-purple-900/50 flex items-center gap-2 text-purple-900 dark:text-purple-200">
                <Atom className="size-4 text-purple-600 dark:text-purple-400" />
                <span>Science</span>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/50 flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
                <BookOpen className="size-4 text-emerald-600 dark:text-emerald-400" />
                <span>English</span>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-100 dark:border-amber-900/50 flex items-center gap-2 text-amber-900 dark:text-amber-200">
                <Compass className="size-4 text-amber-600 dark:text-amber-400" />
                <span>General Knowledge</span>
              </div>
            </div>
          </div>

          {/* SAFE LEARNING CARD */}
          <div className="w-full rounded-3xl border border-emerald-200/80 dark:border-emerald-900/50 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/60 dark:from-emerald-950/30 dark:via-zinc-900 dark:to-teal-950/20 p-4 shadow-xs space-y-2.5 transition-colors duration-200">
            <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
              <ShieldCheck className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="font-bold text-xs uppercase tracking-wider">SAFE LEARNING GUARANTEE</span>
            </div>

            <div className="space-y-1.5 text-[11px] font-medium text-emerald-900/90 dark:text-emerald-300/90">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0" />
                <span>No judgement for wrong answers</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0" />
                <span>Step-by-step explanations</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0" />
                <span>Hindi, English & Hinglish support</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0" />
                <span>Does not diagnose learning disabilities</span>
              </div>
            </div>
          </div>
        </div>

        {/* ================= RIGHT COLUMN: LARGE VOICE EXPERIENCE PANEL (65%) ================= */}
        <div
          className={cn(
            'lg:col-span-8 w-full flex flex-col',
            activeMobileTab === 'voice' ? 'flex' : 'hidden lg:flex'
          )}
        >
          {/* Voice Interaction Card - Adapts smoothly between Light & Dark Theme */}
          <div className="w-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090d16] text-slate-900 dark:text-white p-6 sm:p-8 lg:p-10 shadow-2xl shadow-indigo-950/10 dark:shadow-indigo-950/40 min-h-[580px] flex flex-col justify-between relative overflow-hidden transition-colors duration-200">
            
            {/* Ambient Background Radial Glow */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 size-[450px] bg-gradient-to-tr from-indigo-500/10 via-purple-500/10 to-transparent rounded-full blur-3xl pointer-events-none" />

            {/* TOP HEADER INSIDE VOICE PANEL: Agent State Badge */}
            <div className="w-full flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-5 z-10">
              <div className="flex items-center gap-3">
                <EduBuddyLogo size="sm" showText showSubtitle={false} />
                <div className="hidden sm:flex items-center gap-2 border-l border-slate-200 dark:border-slate-800 pl-3">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    AI Learning Companion
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                    Online
                  </span>
                </div>
              </div>

              {/* REAL AGENT STATE BADGE */}
              <div
                aria-live="polite"
                role="status"
                className={cn(
                  'flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold tracking-wider border shadow-xs transition-all duration-300',
                  statusBadgeBg
                )}
              >
                <span className="relative flex size-2.5">
                  <span
                    className={cn(
                      'absolute inline-flex h-full w-full rounded-full opacity-75 animate-ping',
                      statusPingColor
                    )}
                  />
                  <span className={cn('relative inline-flex size-2.5 rounded-full', statusDotColor)} />
                </span>
                <span>{statusText}</span>
              </div>
            </div>

            {/* CENTRAL VOICE VISUALIZATION & INTERACTION BODY */}
            <div className="my-auto py-6 flex flex-col items-center justify-center text-center z-10 space-y-6">
              
              {/* MICROPHONE ERROR STATE */}
              {micError && (
                <div className="flex flex-col items-center space-y-5 max-w-md animate-in zoom-in-95 duration-200">
                  <div className="size-20 rounded-full bg-rose-100 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-600 dark:text-rose-400 shadow-xl shadow-rose-900/10">
                    <MicOff className="size-10" />
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-extrabold text-xl text-rose-600 dark:text-rose-400">
                      Microphone access is blocked
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      EduBuddy needs microphone access to hear you.
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                      Please allow microphone access in your browser settings and try again.
                    </p>
                  </div>
                  <Button
                    size="lg"
                    onClick={handleTryAgainMic}
                    className="mt-2 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm px-8 py-3 shadow-lg shadow-rose-600/30 transition-all hover:scale-105 active:scale-95 cursor-pointer"
                  >
                    <RotateCcw className="mr-2 size-4" />
                    TRY AGAIN
                  </Button>
                </div>
              )}

              {/* STATE 1: READY */}
              {!micError && isStateReady && (
                <div className="flex flex-col items-center space-y-6 animate-in fade-in duration-300">
                  {/* Central Idle Orb */}
                  <div
                    onClick={handleStart}
                    className="relative group cursor-pointer"
                  >
                    <div className="absolute -inset-6 rounded-full bg-gradient-to-r from-indigo-500/30 via-purple-500/30 to-pink-500/30 blur-2xl animate-pulse group-hover:scale-110 transition-transform duration-500" />
                    <div className="relative size-40 sm:size-48 rounded-full bg-gradient-to-tr from-indigo-600 via-purple-600 to-indigo-700 flex flex-col items-center justify-center text-white shadow-2xl shadow-purple-500/30 ring-4 ring-indigo-500/30 transition-all duration-300 group-hover:scale-105">
                      <Mic className="size-16 stroke-[1.75] transition-transform duration-300 group-hover:scale-110" />
                      <span className="text-[10px] font-bold tracking-widest uppercase opacity-80 pt-2">
                        Tap to Start
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5 max-w-sm">
                    <h3 className="font-extrabold text-2xl text-slate-900 dark:text-white tracking-tight">
                      Ready to learn?
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      Start a voice conversation with EduBuddy.
                    </p>
                  </div>

                  {/* START LEARNING BUTTON */}
                  <Button
                    size="lg"
                    onClick={handleStart}
                    className="rounded-full bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 hover:from-indigo-700 hover:to-purple-700 text-white font-bold text-base px-10 py-4 shadow-xl shadow-purple-500/30 transition-all hover:scale-105 active:scale-95 cursor-pointer"
                  >
                    <Play className="mr-2.5 size-5 fill-current" />
                    START LEARNING
                  </Button>
                </div>
              )}

              {/* STATE 2: CONNECTING */}
              {!micError && isStateConnecting && (
                <div className="flex flex-col items-center space-y-6 animate-in fade-in duration-300">
                  <div className="relative">
                    <div className="absolute -inset-6 rounded-full bg-amber-500/20 blur-2xl animate-pulse" />
                    <div className="relative size-40 sm:size-48 rounded-full bg-gradient-to-tr from-indigo-600 to-amber-500 flex flex-col items-center justify-center text-white shadow-2xl ring-4 ring-amber-500/30">
                      <Loader2 className="size-16 animate-spin stroke-[1.75]" />
                      <span className="text-[10px] font-bold tracking-widest uppercase opacity-80 pt-2">
                        Joining Room
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="font-extrabold text-2xl text-amber-600 dark:text-amber-400 tracking-tight flex items-center justify-center gap-2">
                      <span className="size-3 rounded-full bg-amber-400 animate-ping inline-block" />
                      ● CONNECTING TO EDUBUDDY
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      Please wait while the learning session starts.
                    </p>
                  </div>

                  <Button
                    disabled
                    size="lg"
                    className="rounded-full bg-amber-500/80 text-white font-bold text-base px-10 py-4 cursor-not-allowed opacity-90"
                  >
                    <Loader2 className="mr-2.5 size-5 animate-spin" />
                    Connecting...
                  </Button>
                </div>
              )}

              {/* STATE 3: LISTENING */}
              {!micError && isStateListening && (
                <div className="flex flex-col items-center space-y-6 animate-in fade-in duration-300">
                  <div className="relative">
                    <div className="absolute -inset-8 rounded-full bg-sky-500/25 blur-3xl animate-ping opacity-40" />
                    <div className="absolute -inset-4 rounded-full bg-gradient-to-r from-sky-400/30 to-indigo-500/30 animate-pulse" />
                    
                    <div className="relative size-40 sm:size-48 rounded-full bg-gradient-to-tr from-sky-600 via-indigo-600 to-purple-600 flex flex-col items-center justify-center text-white shadow-2xl ring-4 ring-sky-400/40">
                      <Mic className="size-14 stroke-[1.75] animate-bounce" />
                      <span className="text-[10px] font-bold tracking-widest uppercase opacity-90 pt-2">
                        Listening Now
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="font-extrabold text-2xl text-sky-600 dark:text-sky-400 tracking-tight flex items-center justify-center gap-2">
                      <span className="size-3 rounded-full bg-sky-400 animate-pulse inline-block" />
                      ● EDUBUDDY IS LISTENING
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      Go ahead, I'm listening.
                    </p>
                  </div>
                </div>
              )}

              {/* STATE 4: SPEAKING */}
              {!micError && isStateSpeaking && (
                <div className="flex flex-col items-center space-y-6 animate-in fade-in duration-300">
                  <div className="relative flex items-center justify-center">
                    <div className="absolute -inset-8 rounded-full bg-purple-500/25 blur-3xl animate-pulse" />
                    
                    {/* Live Equalizer Wave Visualizer using real audio track */}
                    <div className="relative size-44 sm:size-52 rounded-full bg-gradient-to-tr from-purple-700 via-indigo-600 to-indigo-500 flex flex-col items-center justify-center text-white shadow-2xl ring-4 ring-purple-500/40 overflow-hidden p-4">
                      <AgentAudioVisualizerBar
                        size="md"
                        state="speaking"
                        audioTrack={audioTrack}
                        barCount={7}
                        className="h-20 gap-2 text-white"
                      />
                      <span className="text-[10px] font-bold tracking-widest uppercase opacity-90 pt-2">
                        Speaking Voice
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="font-extrabold text-2xl text-indigo-600 dark:text-indigo-400 tracking-tight flex items-center justify-center gap-2">
                      <Volume2 className="size-6 animate-pulse" />
                      ● EDUBUDDY IS SPEAKING
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      Listen to the explanation.
                    </p>
                  </div>
                </div>
              )}

              {/* STATE 5: CALL ENDED */}
              {!micError && isStateCallEnded && (
                <div className="flex flex-col items-center space-y-6 animate-in fade-in duration-300">
                  <div className="relative">
                    <div className="relative size-40 sm:size-48 rounded-full bg-gradient-to-tr from-slate-600 to-zinc-700 flex flex-col items-center justify-center text-white shadow-xl ring-4 ring-slate-600">
                      <RotateCcw className="size-16 stroke-[1.5] opacity-80" />
                      <span className="text-[10px] font-bold tracking-widest uppercase opacity-80 pt-2">
                        Session Complete
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="font-extrabold text-2xl text-slate-800 dark:text-slate-200 tracking-tight">
                      SESSION COMPLETE
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      Ready for another learning session?
                    </p>
                  </div>

                  <Button
                    size="lg"
                    onClick={handleStart}
                    className="rounded-full bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 hover:from-indigo-700 hover:to-purple-700 text-white font-bold text-base px-10 py-4 shadow-xl shadow-purple-500/30 transition-all hover:scale-105 active:scale-95 cursor-pointer"
                  >
                    <RotateCcw className="mr-2.5 size-5" />
                    START AGAIN
                  </Button>
                </div>
              )}

              {/* LEARNING WITH EDUBUDDY COMPACT AREA BELOW VISUALIZATION */}
              {!micError && (
                <div className="pt-2 flex flex-col items-center space-y-2 max-w-md">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    LEARNING WITH EDUBUDDY
                  </span>
                  <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                    "Ask questions, practise concepts, and learn at your own pace."
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                      Mathematics
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                      Science
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                      English
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                      General Knowledge
                    </span>
                  </div>
                </div>
              )}

            </div>

            {/* ================= 4. PROFESSIONAL FLOATING PILL VOICE CONTROL BAR ================= */}
            <div className="w-full pt-4 flex justify-center z-20">
              <div className="w-full max-w-lg rounded-full bg-slate-900/95 dark:bg-zinc-900/95 text-white border border-slate-700/80 dark:border-zinc-800 px-3.5 py-2 shadow-2xl shadow-slate-900/30 flex items-center justify-between gap-2 sm:gap-3 backdrop-blur-md transition-all">
                
                {/* Left Controls: Mic & Audio Buttons */}
                <div className="flex items-center gap-2">
                  {/* Microphone Toggle Button */}
                  <button
                    onClick={handleToggleMic}
                    disabled={!isConnected}
                    aria-label={isMicEnabled ? 'Mute microphone' : 'Unmute microphone'}
                    title={isMicEnabled ? 'Mute microphone' : 'Unmute microphone'}
                    className={cn(
                      'size-10 rounded-full flex items-center justify-center transition-all cursor-pointer border',
                      !isConnected && 'opacity-50 cursor-not-allowed',
                      isMicEnabled
                        ? 'bg-slate-800 text-white border-slate-700 hover:bg-slate-700'
                        : 'bg-rose-500/25 text-rose-400 border-rose-500/40 hover:bg-rose-500/35'
                    )}
                  >
                    {isMicEnabled ? <Mic className="size-4.5" /> : <MicOff className="size-4.5" />}
                  </button>

                  {/* Speaker Audio Mute Toggle Button */}
                  <button
                    onClick={() => setIsAudioMuted(!isAudioMuted)}
                    aria-label={isAudioMuted ? 'Unmute speaker controls' : 'Mute speaker controls'}
                    title={isAudioMuted ? 'Unmute speaker controls' : 'Mute speaker controls'}
                    className={cn(
                      'size-10 rounded-full flex items-center justify-center transition-all cursor-pointer border',
                      !isAudioMuted
                        ? 'bg-slate-800 text-white border-slate-700 hover:bg-slate-700'
                        : 'bg-amber-500/25 text-amber-400 border-amber-500/40 hover:bg-amber-500/35'
                    )}
                  >
                    {!isAudioMuted ? <Volume2 className="size-4.5" /> : <VolumeX className="size-4.5" />}
                  </button>
                </div>

                {/* Center Control: Transcript Focus Button */}
                <button
                  onClick={scrollToTranscript}
                  aria-label="Show transcript"
                  title="Show transcript"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <MessageSquareText className="size-4 text-indigo-400" />
                  <span className="hidden sm:inline">Transcript</span>
                </button>

                {/* Vertical Separator */}
                <div className="h-6 w-px bg-slate-700/80" />

                {/* Rightmost Action: Visually Distinct END CALL Button */}
                {isConnected ? (
                  <Button
                    variant="destructive"
                    onClick={handleEnd}
                    aria-label="End call"
                    title="End conversation"
                    className="rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs sm:text-sm px-5 py-2 shadow-md shadow-rose-600/30 transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center gap-2"
                  >
                    <PhoneOff className="size-4" />
                    <span>END CALL</span>
                  </Button>
                ) : (
                  <Button
                    onClick={handleStart}
                    aria-label="Start call"
                    title="Start conversation"
                    className="rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm px-5 py-2 shadow-md shadow-indigo-600/30 transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center gap-1.5"
                  >
                    <Play className="size-3.5 fill-current" />
                    <span>START</span>
                  </Button>
                )}

              </div>
            </div>

          </div>
        </div>

      </main>

      {/* Hidden StartAudioButton for browser autoplay policy requirement */}
      <StartAudioButton label="Enable Audio Playback" className="sr-only" />
    </div>
  );
}
