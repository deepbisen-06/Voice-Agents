'use client';

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useTheme } from 'next-themes';
import { ConnectionState } from 'livekit-client';
import {
  useAgent,
  useChat,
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
  Globe2,
  MessageSquareText,
  Loader2,
  PhoneOff,
  ShieldCheck,
  Clock,
  Lock,
  User,
  Bot,
  Play,
  Sun,
  Moon,
  Zap,
  Brain,
  ArrowRight,
  Info,
  CheckCircle2,
  Sparkle,
  Send,
  Check,
} from 'lucide-react';
import type { AppConfig } from '@/app-config';
import { AgentAudioVisualizerBar } from '@/components/agents-ui/agent-audio-visualizer-bar';
import { StartAudioButton } from '@/components/agents-ui/start-audio-button';
import { EduBuddyLogo } from '@/components/app/edu-buddy-logo';
import { OutboundCallCard } from '@/components/app/outbound-call-card';
import { HumanHelpDashboardCard } from '@/components/app/human-help-card';
import { CallAnalyticsDashboardCard } from '@/components/app/call-analytics-card';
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
  const { send: sendChatMessage, isSending: isSendingChat } = useChat();
  const { localParticipant } = useLocalParticipant();
  const { resolvedTheme, setTheme } = useTheme();

  const [mounted, setMounted] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [micError, setMicError] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [sessionTimer, setSessionTimer] = useState(0);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [activeLanguage, setActiveLanguage] = useState<'English' | 'हिन्दी' | 'Hinglish'>('Hinglish');
  const [activeMobileTab, setActiveMobileTab] = useState<'voice' | 'transcript'>('voice');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [chatInputText, setChatInputText] = useState('');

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
      setIsStarting(false);
    } else if (wasConnectedRef.current && connectionState === ConnectionState.Disconnected) {
      setHasEnded(true);
      setIsStarting(false);
    }
  }, [isConnected, connectionState]);

  // Check if returning learner is detected from conversation messages
  const isReturningLearner = useMemo(() => {
    return messages.some((m) => {
      const text = (m.message || '').toLowerCase();
      return (
        text.includes('welcome back') ||
        text.includes('returning') ||
        text.includes('last time we') ||
        text.includes('we spoke about') ||
        text.includes('pehle humne')
      );
    });
  }, [messages]);

  // Handle microphone permission check and starting call
  const handleStart = useCallback(async () => {
    setMicError(false);
    setHasEnded(false);
    setIsStarting(true);

    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      try {
        const permissionStatus = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        if (permissionStatus.state === 'denied') {
          console.warn('[EduBuddy] Microphone permission denied in browser settings.');
          setMicError(true);
          setIsStarting(false);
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
      setIsStarting(false);
    }
  }, [start]);

  // Handle ending call using existing handler
  const handleEnd = useCallback(async () => {
    try {
      setHasEnded(true);
      setIsStarting(false);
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

  // Toast notification helper for suggested questions
  const showToast = (text: string) => {
    setToastMessage(text);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Handle sending text chat message via LiveKit useChat hook
  const handleSendChatMessage = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const text = chatInputText.trim();
      if (!text || !isConnected) return;

      setChatInputText('');
      try {
        if (sendChatMessage) {
          await sendChatMessage(text);
        }
      } catch (err) {
        console.error('[EduBuddy] Failed to send chat message:', err);
      }
    },
    [chatInputText, isConnected, sendChatMessage]
  );

  // Agent State Determination
  const effectiveAgentState = (agentState || vaState) as string | undefined;

  const isStateSpeaking =
    isConnected && effectiveAgentState === 'speaking';

  const isStateToolCalling =
    isConnected && (effectiveAgentState === 'thinking' || effectiveAgentState === 'tool_calling');

  const isStateListening =
    isConnected && !isStateSpeaking && !isStateToolCalling;

  const isStateConnecting =
    connectionState === ConnectionState.Connecting || isStarting;

  const isStateCallEnded =
    hasEnded && !isConnected && connectionState === ConnectionState.Disconnected;

  const isStateReady =
    !isConnected && !isStateConnecting && !isStateCallEnded && !micError;

  const isDark = mounted ? resolvedTheme === 'dark' : true;

  const tryAskingPrompts = [
    'Explain photosynthesis simply',
    'मुझे fractions समझाओ',
    'What is Machine Learning?',
    'Explain this in Hinglish',
  ];

  return (
    <div className="min-h-screen w-full bg-[#FAFAFF] dark:bg-[#050510] text-slate-900 dark:text-slate-100 flex flex-col font-sans selection:bg-purple-500 selection:text-white transition-colors duration-300">
      
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold shadow-2xl animate-in fade-in slide-in-from-top-4 duration-200 flex items-center gap-2 border border-slate-800 dark:border-slate-200">
          <Info className="size-4 text-indigo-400 dark:text-indigo-600 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ================= 2. PREMIUM TOP NAVBAR ================= */}
      <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 dark:border-zinc-800/80 bg-white/90 dark:bg-[#050510]/90 backdrop-blur-md px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between shadow-xs">
        
        {/* LEFT: EduBuddy Logo + Subtitle + Status Pill */}
        <div className="flex items-center gap-3">
          <EduBuddyLogo size="sm" showText showSubtitle={false} />
          
          <div className="hidden md:flex flex-col border-l border-slate-200 dark:border-zinc-800 pl-3">
            <span className="text-xs font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
              AI Voice Learning Companion
            </span>
            <div className="flex items-center gap-1.5 pt-1">
              {isConnected ? (
                <>
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                    <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                  </span>
                  <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 tracking-wider uppercase">
                    ● CONNECTED
                  </span>
                </>
              ) : isStateConnecting ? (
                <>
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75 animate-ping" />
                    <span className="relative inline-flex size-2 rounded-full bg-amber-500" />
                  </span>
                  <span className="text-[10px] font-extrabold text-amber-600 dark:text-amber-400 tracking-wider uppercase">
                    ● CONNECTING
                  </span>
                </>
              ) : isStateCallEnded ? (
                <>
                  <span className="relative inline-flex size-2 rounded-full bg-slate-400" />
                  <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 tracking-wider uppercase">
                    ● SESSION COMPLETE
                  </span>
                </>
              ) : (
                <>
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                    <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                  </span>
                  <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 tracking-wider uppercase">
                    ● READY TO CONNECT
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT: Feature Indicators, Language Selector & Theme Toggle */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* 🔒 Secure Session Pill */}
          <div
            title="Encrypted live session"
            className="hidden xl:flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-zinc-900/90 border border-slate-200/90 dark:border-zinc-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300"
          >
            <Lock className="size-3.5 text-emerald-500" />
            <span>🔒 Secure Session</span>
          </div>

          {/* ⚡ Low Latency Pill */}
          <div
            title="Murf Falcon Low Latency TTS"
            className="hidden lg:flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-zinc-900/90 border border-slate-200/90 dark:border-zinc-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300"
          >
            <Zap className="size-3.5 text-amber-500" />
            <span>⚡ Low Latency</span>
          </div>

          {/* 🧠 Memory Enabled Pill */}
          <div
            title="Day 4 SQLite memory active"
            className="hidden md:flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200/80 dark:border-indigo-800/60 text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
          >
            <Brain className="size-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>🧠 Memory Enabled</span>
          </div>

          {/* Language Preference Selector */}
          <div className="flex items-center bg-slate-100 dark:bg-zinc-900/90 border border-slate-200 dark:border-zinc-800 rounded-full p-0.5 text-xs font-semibold">
            {(['English', 'हिन्दी', 'Hinglish'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => {
                  setActiveLanguage(lang);
                  showToast(`Language set to ${lang} (Voice auto-detection active)`);
                }}
                className={cn(
                  'px-2.5 py-1 rounded-full text-[11px] transition-all cursor-pointer',
                  activeLanguage === lang
                    ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-xs font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                {lang}
              </button>
            ))}
          </div>

          {/* Session Duration Timer (Active during call) */}
          {isConnected && (
            <div
              title="Session duration"
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-mono font-bold text-slate-700 dark:text-slate-300 animate-in fade-in"
            >
              <Clock className="size-3.5 text-indigo-500 animate-pulse" />
              <span>{formatTimer(sessionTimer)}</span>
            </div>
          )}

          {/* Theme Toggle Button */}
          {mounted ? (
            <button
              type="button"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="size-8.5 rounded-full bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-800 flex items-center justify-center text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="size-4 text-amber-500" /> : <Moon className="size-4 text-indigo-500" />}
            </button>
          ) : (
            <div className="size-8.5 rounded-full bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex items-center justify-center text-slate-700 dark:text-slate-300">
              <Moon className="size-4 text-indigo-500" />
            </div>
          )}
        </div>
      </header>

      {/* Mobile Workspace Tabs Selector (Only visible during active session) */}
      {isConnected && (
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
      )}

      {/* ========================================================================= */}
      {/* 1. HERO EXPERIENCE — ANIMATED AI VOICE-LEARNING LANDING SCREEN            */}
      {/* ========================================================================= */}
      {isStateReady && (
        <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 lg:p-8 flex flex-col items-center justify-center my-auto animate-in fade-in duration-500 space-y-10">
          
          {/* Main Hero Card Container */}
          <div className="w-full rounded-3xl border border-slate-200/90 dark:border-purple-900/40 bg-white/95 dark:bg-[#08081a]/95 text-slate-900 dark:text-white p-8 sm:p-12 shadow-2xl shadow-indigo-500/10 dark:shadow-purple-950/40 flex flex-col items-center text-center relative overflow-hidden space-y-8 backdrop-blur-xl">
            
            {/* Soft Ambient Radial Glow Behind Avatar */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 size-[520px] bg-gradient-to-tr from-indigo-500/20 via-purple-500/20 to-pink-500/15 rounded-full blur-3xl pointer-events-none animate-pulse-glow" />

            {/* Top Pill Badges */}
            <div className="flex flex-wrap items-center justify-center gap-2 z-10">
              <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-xs font-extrabold tracking-wider uppercase shadow-2xs">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                  <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                </span>
                <span>● READY TO CONNECT</span>
              </span>

              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-300 border border-purple-500/20 text-xs font-extrabold tracking-wider uppercase">
                <Sparkle className="size-3.5 text-purple-500" />
                <span>✦ YOUR AI LEARNING COMPANION</span>
              </span>

              {isReturningLearner && (
                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20 text-xs font-extrabold tracking-wider uppercase">
                  <Sparkles className="size-3.5 text-indigo-500" />
                  <span>WELCOME BACK</span>
                </span>
              )}
            </div>

            {/* 3. MAIN AI AVATAR ORB (240px VISUAL CENTERPIECE WITH ANIMATIONS) */}
            <div
              onClick={handleStart}
              className="relative group cursor-pointer z-10 my-2"
              title="Click to start learning session"
            >
              {/* Outer Slow Rotating Gradient Ring */}
              <div className="absolute -inset-6 rounded-full border-2 border-dashed border-purple-500/40 dark:border-purple-400/40 animate-spin-slow" />
              
              {/* Expanding Soft Glow */}
              <div className="absolute -inset-8 rounded-full bg-gradient-to-r from-indigo-600/30 via-purple-600/30 to-pink-600/30 blur-2xl animate-pulse-glow" />

              {/* Core Gradient Orb with floating animation */}
              <div className="relative size-48 sm:size-56 rounded-full bg-gradient-to-tr from-indigo-600 via-purple-600 to-indigo-700 flex flex-col items-center justify-center text-white shadow-2xl shadow-purple-500/30 ring-4 ring-purple-500/30 transition-all duration-500 group-hover:scale-105 animate-orb-float">
                
                {/* Robot Logo Icon */}
                <EduBuddyLogo size="lg" showText={false} />

                {/* Small "EDUBUDDY AI" Label Inside Orb */}
                <span className="text-[10px] font-extrabold tracking-widest uppercase opacity-95 pt-3 text-purple-200">
                  EDUBUDDY AI
                </span>
              </div>
            </div>

            {/* 4. HERO COPY */}
            <div className="space-y-3 max-w-xl z-10">
              <div className="space-y-1">
                <h1 className="font-extrabold text-3xl sm:text-4xl lg:text-5xl tracking-tight leading-tight">
                  Meet{' '}
                  <span className="bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-500 dark:from-indigo-400 dark:via-purple-300 dark:to-pink-400 bg-clip-text text-transparent">
                    EduBuddy
                  </span>
                </h1>
                <p className="text-base sm:text-lg font-bold text-slate-700 dark:text-purple-200">
                  Learn by talking. Understand by doing.
                </p>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-medium">
                Ask questions, explore concepts, and learn at your own pace — naturally through your voice.
              </p>

              <div className="pt-1 flex items-center justify-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                <Globe2 className="size-4 text-indigo-500 shrink-0" />
                <span>🌐 Hindi • English • Hinglish</span>
              </div>
            </div>

            {/* 5. PRIMARY CTA BUTTON WITH METRICS & DECORATIONS */}
            <div className="z-10 pt-2 flex flex-col items-center space-y-3">
              <div className="relative group">
                {/* Button Shine & Glow Effect */}
                <div className="absolute -inset-1 rounded-full bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 blur-lg opacity-70 group-hover:opacity-100 transition-opacity duration-300 animate-pulse-glow" />
                
                <Button
                  size="lg"
                  onClick={handleStart}
                  disabled={isStarting}
                  className="relative rounded-full bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 hover:from-indigo-700 hover:to-purple-700 text-white font-extrabold text-lg px-12 py-5 shadow-2xl transition-all duration-300 hover:scale-105 active:scale-95 cursor-pointer flex items-center gap-3 overflow-hidden"
                >
                  {/* Subtle shine sweep effect */}
                  <span className="absolute inset-0 w-1/2 bg-white/20 -skew-x-12 animate-shine pointer-events-none" />

                  {isStarting ? (
                    <>
                      <Loader2 className="size-5 animate-spin" />
                      <span>CONNECTING...</span>
                    </>
                  ) : (
                    <>
                      <Mic className="size-5" />
                      <span>▶ START LEARNING</span>
                    </>
                  )}
                </Button>
              </div>

              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                No typing required • Just speak naturally
              </span>

              {/* 8. LIVE VOICE EQUALIZER WAVEFORM DECORATION */}
              <div className="pt-2 flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <div className="flex items-center gap-1 h-4">
                  <span className="w-1 bg-indigo-500 rounded-full animate-bounce [animation-delay:-0.4s] h-3" />
                  <span className="w-1 bg-purple-500 rounded-full animate-bounce [animation-delay:-0.2s] h-4" />
                  <span className="w-1 bg-pink-500 rounded-full animate-bounce [animation-delay:0s] h-2" />
                  <span className="w-1 bg-indigo-500 rounded-full animate-bounce [animation-delay:-0.3s] h-4" />
                  <span className="w-1 bg-purple-500 rounded-full animate-bounce [animation-delay:-0.1s] h-2.5" />
                </div>
                <span className="text-[11px] font-bold tracking-wide uppercase text-indigo-600 dark:text-indigo-400">
                  Real-time voice conversation
                </span>
              </div>
            </div>

          </div>

          {/* ================= Day 6: Outbound Daily Practice Call Controller ================= */}
          <div className="w-full">
            <OutboundCallCard
              currentUserId="edubuddy_user_rahul"
              currentStudentName="Rahul"
              onSessionStarted={() => handleStart()}
            />
          </div>

          {/* ================= Day 7: Human Help & Support Escalation Dashboard ================= */}
          <div className="w-full">
            <HumanHelpDashboardCard currentUserId="edubuddy_user_rahul" />
          </div>

          {/* ================= Day 8: Call Analytics Dashboard ================= */}
          <div className="w-full">
            <CallAnalyticsDashboardCard />
          </div>

          {/* ================= 6. "WHAT CAN EDUBUDDY DO?" (3 FEATURE CARDS) ================= */}
          <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Card 1 */}
            <div className="p-6 rounded-3xl bg-white/90 dark:bg-zinc-900/90 border border-slate-200/90 dark:border-purple-900/30 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300 flex flex-col space-y-3 group">
              <div className="size-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-xl font-bold group-hover:scale-110 transition-transform">
                🎙️
              </div>
              <h3 className="font-extrabold text-xs uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                VOICE FIRST
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
                Just speak your question. EduBuddy listens and responds naturally.
              </p>
            </div>

            {/* Card 2 */}
            <div className="p-6 rounded-3xl bg-white/90 dark:bg-zinc-900/90 border border-slate-200/90 dark:border-purple-900/30 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300 flex flex-col space-y-3 group">
              <div className="size-12 rounded-2xl bg-purple-50 dark:bg-purple-950/70 text-purple-600 dark:text-purple-400 flex items-center justify-center text-xl font-bold group-hover:scale-110 transition-transform">
                🧠
              </div>
              <h3 className="font-extrabold text-xs uppercase tracking-wider text-purple-600 dark:text-purple-400">
                PERSONALIZED
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
                EduBuddy remembers your learning journey and adapts to your progress.
              </p>
            </div>

            {/* Card 3 */}
            <div className="p-6 rounded-3xl bg-white/90 dark:bg-zinc-900/90 border border-slate-200/90 dark:border-purple-900/30 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300 flex flex-col space-y-3 group">
              <div className="size-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-xl font-bold group-hover:scale-110 transition-transform">
                🌐
              </div>
              <h3 className="font-extrabold text-xs uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                MULTILINGUAL
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
                Learn naturally in Hindi, English, or Hinglish.
              </p>
            </div>
          </div>

          {/* ================= 7. INTERACTIVE "TRY ASKING" SECTION ================= */}
          <div className="w-full rounded-3xl border border-slate-200/90 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900/90 p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div>
                <h3 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-indigo-500" />
                  Not sure what to ask?
                </h3>
                <p className="text-[11px] text-muted-foreground font-medium">
                  Try one of these with EduBuddy
                </p>
              </div>
              <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                Click any suggestion chip
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-semibold">
              {tryAskingPrompts.map((promptText, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => showToast(`" ${promptText} " — Click START LEARNING and ask this question!`)}
                  className="p-3.5 rounded-2xl bg-slate-50 hover:bg-indigo-50/80 dark:bg-zinc-800/80 dark:hover:bg-indigo-950/50 border border-slate-200/80 dark:border-zinc-700/80 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all text-left flex items-center justify-between group cursor-pointer"
                >
                  <span className="text-slate-800 dark:text-slate-200 font-medium group-hover:text-indigo-900 dark:group-hover:text-white">
                    "{promptText}"
                  </span>
                  <ArrowRight className="size-4 text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                </button>
              ))}
            </div>
          </div>

          {/* ================= 9. TRUST & SAFETY PRODUCT FEEL ================= */}
          <div className="w-full rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-slate-100/60 dark:bg-zinc-900/60 p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-1.5 text-slate-900 dark:text-white font-extrabold uppercase tracking-wide text-[11px]">
              <ShieldCheck className="size-4 text-emerald-500" />
              <span>Built for curious learners</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1">
                <CheckCircle2 className="size-3 text-emerald-500" />
                Safe learning environment
              </span>
              <span className="flex items-center gap-1">
                <CheckCircle2 className="size-3 text-emerald-500" />
                No judgment for wrong answers
              </span>
              <span className="flex items-center gap-1">
                <CheckCircle2 className="size-3 text-emerald-500" />
                Real-time voice interaction
              </span>
              <span className="flex items-center gap-1">
                <CheckCircle2 className="size-3 text-emerald-500" />
                Hindi + English + Hinglish
              </span>
              <span className="flex items-center gap-1">
                <CheckCircle2 className="size-3 text-emerald-500" />
                Powered by Murf Falcon
              </span>
            </div>
          </div>

        </main>
      )}

      {/* MICROPHONE PERMISSION ERROR DISPLAY */}
      {micError && !isConnected && (
        <main className="flex-1 max-w-xl w-full mx-auto p-6 flex flex-col items-center justify-center my-auto">
          <div className="w-full rounded-3xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-zinc-900 p-8 text-center space-y-5 shadow-xl">
            <div className="size-20 rounded-full bg-rose-100 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-600 dark:text-rose-400 mx-auto">
              <MicOff className="size-10" />
            </div>
            <div className="space-y-2">
              <h2 className="font-extrabold text-2xl text-rose-600 dark:text-rose-400">
                Microphone access is required for voice learning.
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-medium">
                Please allow microphone access in your browser settings and try again.
              </p>
            </div>
            <Button
              size="lg"
              onClick={handleTryAgainMic}
              className="rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm px-8 py-3 shadow-lg shadow-rose-600/30 transition-all cursor-pointer"
            >
              <RotateCcw className="mr-2 size-4" />
              TRY AGAIN
            </Button>
          </div>
        </main>
      )}

      {/* ========================================================================= */}
      {/* STATE 2: ACTIVE VOICE WORKSPACE (WHEN CONNECTED OR CONNECTING)            */}
      {/* ========================================================================= */}
      {(isConnected || isStateConnecting) && (
        <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pb-28 animate-in fade-in duration-300">
          
          {/* LEFT PANEL: VOICE AGENT AVATAR & ACTIVE STATES (7 COLS) */}
          <div
            className={cn(
              'lg:col-span-7 w-full flex flex-col gap-5',
              activeMobileTab === 'voice' ? 'flex' : 'hidden lg:flex'
            )}
          >
            <div className="w-full rounded-3xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 text-slate-900 dark:text-white p-6 sm:p-8 shadow-xl shadow-slate-200/50 dark:shadow-none min-h-[560px] flex flex-col justify-between relative overflow-hidden transition-colors duration-200">
              
              {/* Background Glow */}
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 size-[420px] bg-gradient-to-tr from-indigo-500/10 via-purple-500/10 to-transparent rounded-full blur-3xl pointer-events-none" />

              {/* Header inside Voice Panel */}
              <div className="w-full flex items-center justify-between border-b border-slate-100 dark:border-zinc-800 pb-4 z-10">
                <div className="flex items-center gap-3">
                  <EduBuddyLogo size="sm" showText showSubtitle={false} />
                  <div className="flex items-center gap-2 border-l border-slate-200 dark:border-zinc-800 pl-3">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      AI Learning Companion
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-xs font-extrabold tracking-wider uppercase">
                    <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                    CONNECTED
                  </span>
                </div>
              </div>

              {/* Central Voice Visualization Body */}
              <div className="my-auto py-6 flex flex-col items-center justify-center text-center z-10 space-y-6">
                
                {/* 1. CONNECTING STATE */}
                {isStateConnecting && (
                  <div className="flex flex-col items-center space-y-5 animate-in fade-in duration-300">
                    <div className="relative">
                      <div className="absolute -inset-6 rounded-full bg-amber-500/20 blur-2xl animate-pulse" />
                      <div className="relative size-40 sm:size-44 rounded-full bg-gradient-to-tr from-indigo-600 to-amber-500 flex flex-col items-center justify-center text-white shadow-2xl ring-4 ring-amber-500/30">
                        <Loader2 className="size-16 animate-spin stroke-[1.75]" />
                        <span className="text-[10px] font-bold tracking-widest uppercase opacity-80 pt-2">
                          Connecting...
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <h3 className="font-extrabold text-2xl text-amber-600 dark:text-amber-400 tracking-tight">
                        Connecting to EduBuddy...
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium">
                        Preparing your learning session
                      </p>
                    </div>
                  </div>
                )}

                {/* 2. LISTENING STATE */}
                {isStateListening && (
                  <div className="flex flex-col items-center space-y-5 animate-in fade-in duration-300">
                    <div className="relative">
                      <div className="absolute -inset-8 rounded-full bg-sky-500/25 blur-3xl animate-ping opacity-40" />
                      <div className="absolute -inset-4 rounded-full bg-gradient-to-r from-sky-400/40 via-indigo-500/40 to-purple-500/40 animate-pulse" />
                      
                      <div className="relative size-40 sm:size-44 rounded-full bg-gradient-to-tr from-sky-600 via-indigo-600 to-purple-600 flex flex-col items-center justify-center text-white shadow-2xl ring-4 ring-sky-400/40">
                        <Mic className="size-14 stroke-[1.75] animate-bounce" />
                        <span className="text-[10px] font-bold tracking-widest uppercase opacity-90 pt-2">
                          Listening Now
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <h3 className="font-extrabold text-2xl text-sky-600 dark:text-sky-400 tracking-tight">
                        EduBuddy is listening...
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium">
                        Go ahead, I'm listening.
                      </p>
                    </div>
                  </div>
                )}

                {/* 3. SPEAKING STATE */}
                {isStateSpeaking && (
                  <div className="flex flex-col items-center space-y-5 animate-in fade-in duration-300">
                    <div className="relative flex items-center justify-center">
                      <div className="absolute -inset-8 rounded-full bg-purple-500/25 blur-3xl animate-pulse" />
                      
                      {/* Equalizer Visualizer */}
                      <div className="relative size-40 sm:size-44 rounded-full bg-gradient-to-tr from-purple-700 via-indigo-600 to-indigo-500 flex flex-col items-center justify-center text-white shadow-2xl ring-4 ring-purple-500/40 overflow-hidden p-4">
                        <AgentAudioVisualizerBar
                          size="md"
                          state="speaking"
                          audioTrack={audioTrack}
                          barCount={7}
                          className="h-16 gap-1.5 text-white"
                        />
                        <span className="text-[10px] font-bold tracking-widest uppercase opacity-90 pt-2">
                          Speaking Voice
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <h3 className="font-extrabold text-2xl text-indigo-600 dark:text-indigo-400 tracking-tight flex items-center justify-center gap-2">
                        <Volume2 className="size-6 animate-pulse" />
                        EduBuddy is speaking...
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium">
                        Listen to the explanation.
                      </p>
                    </div>
                  </div>
                )}

                {/* 4. TOOL CALLING STATE */}
                {isStateToolCalling && (
                  <div className="flex flex-col items-center space-y-5 animate-in fade-in duration-300">
                    <div className="relative flex items-center justify-center">
                      <div className="absolute -inset-8 rounded-full bg-amber-500/25 blur-3xl animate-pulse" />
                      <div className="relative size-40 sm:size-44 rounded-full bg-gradient-to-tr from-purple-700 via-indigo-600 to-amber-500 flex flex-col items-center justify-center text-white shadow-2xl ring-4 ring-amber-500/40 p-4">
                        <Zap className="size-14 stroke-[1.75] animate-bounce text-amber-300" />
                        <span className="text-[10px] font-bold tracking-widest uppercase opacity-90 pt-2">
                          Executing Tool
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <h3 className="font-extrabold text-2xl text-purple-600 dark:text-purple-400 tracking-tight flex items-center justify-center gap-2">
                        <Zap className="size-6 text-amber-500 animate-pulse" />
                        EduBuddy is checking that for you...
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium">
                        ⚡ Finding exercise or evaluating your answer...
                      </p>
                    </div>
                  </div>
                )}

              </div>

              {/* Panel Footer */}
              <div className="w-full flex items-center justify-between border-t border-slate-100 dark:border-zinc-800 pt-3 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="size-3.5 text-emerald-500" />
                  <span>Safe Learning Session</span>
                </span>
                <span className="font-bold text-indigo-600 dark:text-indigo-400">
                  {activeLanguage} Mode
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT PANEL: LIVE TRANSCRIPT (5 COLS) */}
          <div
            ref={transcriptSectionRef}
            className={cn(
              'lg:col-span-5 lg:flex flex-col gap-6 w-full',
              activeMobileTab === 'transcript' ? 'flex' : 'hidden lg:flex'
            )}
          >
            <div className="w-full rounded-3xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 shadow-xl shadow-slate-200/50 dark:shadow-none p-5 flex flex-col h-[560px] relative overflow-hidden transition-colors duration-200">
              
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-zinc-800 shrink-0">
                <div className="flex items-center gap-2">
                  <div className="size-8 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                    <MessageSquareText className="size-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h2 className="font-extrabold text-sm text-slate-900 dark:text-white tracking-tight leading-none">
                        LIVE TRANSCRIPT
                      </h2>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[9px] font-extrabold uppercase tracking-wider">
                        <span className="size-1.5 rounded-full bg-rose-500 animate-pulse" />
                        LIVE
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground pt-0.5 font-medium">
                      Your conversation with EduBuddy
                    </p>
                  </div>
                </div>
              </div>

              {/* Messages list */}
              <div
                ref={scrollRef}
                className="flex-1 overflow-y-auto py-3 space-y-3.5 pr-1 text-xs [scrollbar-width:thin]"
              >
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3 text-muted-foreground">
                    <div className="size-12 rounded-2xl bg-indigo-50 dark:bg-zinc-800 flex items-center justify-center text-indigo-500">
                      <MessageSquareText className="size-6" />
                    </div>
                    <div className="space-y-1 max-w-xs">
                      <p className="font-extrabold text-sm text-slate-800 dark:text-slate-200">
                        Your conversation will appear here
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed font-medium">
                        Speak or type your question below to begin learning.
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

                    const rawText = msg.message || '';
                    const isToolOutput = !isUser && (
                      rawText.includes('ex_') ||
                      rawText.includes('fetch_next_exercise') ||
                      rawText.includes('score_spoken_answer') ||
                      rawText.includes('score_percentage') ||
                      rawText.includes('dataset_version')
                    );
                    const isError = !isUser && (
                      rawText.includes('Traceback') ||
                      rawText.includes('SQLite error') ||
                      rawText.includes('DatabaseError') ||
                      rawText.includes('exception')
                    );

                    return (
                      <div
                        key={msg.id}
                        className={cn(
                          'flex flex-col space-y-1 max-w-[92%] animate-in fade-in slide-in-from-bottom-2 duration-200',
                          isUser ? 'ml-auto items-end' : 'mr-auto items-start'
                        )}
                      >
                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400 px-1">
                          {isUser ? (
                            <>
                              <span>YOU</span>
                              <User className="size-3 text-indigo-500" />
                            </>
                          ) : (
                            <>
                              <Bot className="size-3 text-purple-500" />
                              <span className="text-purple-600 dark:text-purple-400 font-extrabold">EDUBUDDY</span>
                            </>
                          )}
                          <span className="text-[9px] opacity-70 font-normal">• {timeFormatted}</span>
                        </div>

                        {/* Inline Tool Execution Indicator Badge */}
                        {isToolOutput && (
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                            <Zap className="size-3 text-amber-500 animate-pulse" />
                            <span>✓ Exercise tool active</span>
                          </div>
                        )}

                        {/* Message Content Bubble */}
                        <div
                          className={cn(
                            'p-3.5 rounded-2xl text-xs leading-relaxed shadow-xs',
                            isUser
                              ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-tr-xs font-medium'
                              : isError
                              ? 'bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 rounded-tl-xs'
                              : 'bg-slate-100 dark:bg-zinc-800 text-slate-900 dark:text-slate-100 rounded-tl-xs border border-slate-200/80 dark:border-zinc-700/80'
                          )}
                        >
                          {isError ? (
                            <div className="flex items-center gap-2 font-medium">
                              <Info className="size-4 shrink-0 text-rose-500" />
                              <span>EduBuddy is having trouble reaching the learning database right now. Let's try another exercise.</span>
                            </div>
                          ) : (
                            msg.message
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Text Message Input at Bottom of Live Transcript Panel */}
              <form
                onSubmit={handleSendChatMessage}
                className="pt-3 border-t border-slate-100 dark:border-zinc-800 flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  value={chatInputText}
                  onChange={(e) => setChatInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendChatMessage();
                    }
                  }}
                  placeholder={isConnected ? 'Ask EduBuddy anything...' : 'Connect to send text...'}
                  disabled={!isConnected || isSendingChat}
                  className="flex-1 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700/80 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 disabled:opacity-50 font-medium transition-all"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={!isConnected || !chatInputText.trim() || isSendingChat}
                  className="rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-bold text-xs px-3.5 py-2 shadow-xs transition-all shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isSendingChat ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
                </Button>
              </form>

              <div className="pt-2 flex items-center justify-between text-[10px] text-muted-foreground font-medium shrink-0">
                <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold">
                  <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Voice + Text Active
                </span>
                <span>Press Enter to send</span>
              </div>
            </div>
          </div>

        </main>
      )}

      {/* ========================================================================= */}
      {/* STATE 3: SESSION ENDED (WHEN CALL DISCONNECTED)                            */}
      {/* ========================================================================= */}
      {isStateCallEnded && (
        <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 lg:p-8 flex flex-col items-center justify-center my-auto animate-in fade-in duration-300 space-y-6">
          {/* Ended Summary Card */}
          <div className="w-full rounded-3xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-8 sm:p-10 text-center space-y-6 shadow-xl relative overflow-hidden">
            <div className="size-20 rounded-full bg-gradient-to-tr from-indigo-600 to-purple-600 flex items-center justify-center text-white mx-auto shadow-lg shadow-purple-500/20">
              <RotateCcw className="size-10 stroke-[1.5]" />
            </div>

            <div className="space-y-2">
              <h2 className="font-extrabold text-3xl text-slate-900 dark:text-white tracking-tight">
                SESSION COMPLETE
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 font-medium">
                Ready for another learning session?
              </p>
            </div>

            {/* Restart Button: ↻ START AGAIN */}
            <Button
              size="lg"
              onClick={handleStart}
              className="rounded-full bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 hover:from-indigo-700 hover:to-purple-700 text-white font-bold text-base px-10 py-4 shadow-xl shadow-purple-500/30 transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center gap-2.5 mx-auto"
            >
              <RotateCcw className="size-5" />
              <span>START AGAIN</span>
            </Button>
          </div>

          {/* Preserved Session Transcript Review */}
          {messages.length > 0 && (
            <div className="w-full rounded-3xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-6 space-y-4 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-zinc-800 pb-3">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <MessageSquareText className="size-4 text-indigo-500" />
                  SESSION TRANSCRIPT REVIEW ({messages.length} MESSAGES)
                </span>
                <span className="text-[10px] text-muted-foreground">Preserved dialogue</span>
              </div>

              <div className="max-h-60 overflow-y-auto space-y-3 text-xs pr-1">
                {messages.map((msg) => {
                  const isUser = msg.from?.isLocal;
                  return (
                    <div
                      key={msg.id}
                      className={cn(
                        'p-3 rounded-2xl max-w-[85%]',
                        isUser
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-950 dark:text-indigo-100 ml-auto'
                          : 'bg-slate-100 dark:bg-zinc-800 text-slate-900 dark:text-slate-100 mr-auto'
                      )}
                    >
                      <div className="font-extrabold text-[10px] opacity-70 mb-0.5">
                        {isUser ? 'YOU' : 'EDUBUDDY'}
                      </div>
                      <div>{msg.message}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </main>
      )}

      {/* ========================================================================= */}
      {/* FLOATING VOICE CONTROL BAR (ONLY SHOWN DURING ACTIVE SESSION: STATE 2)     */}
      {/* ========================================================================= */}
      {isConnected && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-full max-w-md px-4 animate-in slide-in-from-bottom-4 duration-300">
          <div className="w-full rounded-full bg-slate-950/95 dark:bg-zinc-900/95 text-white border border-slate-800 dark:border-zinc-700 px-4 py-2.5 shadow-2xl shadow-slate-950/40 flex items-center justify-between gap-3 backdrop-blur-md transition-all">
            
            {/* 1. Microphone Toggle */}
            <button
              type="button"
              onClick={handleToggleMic}
              aria-label={isMicEnabled ? 'Mute microphone' : 'Unmute microphone'}
              title={isMicEnabled ? 'Mute microphone' : 'Unmute microphone'}
              className={cn(
                'flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold transition-all cursor-pointer border',
                isMicEnabled
                  ? 'bg-slate-800 text-white border-slate-700 hover:bg-slate-700'
                  : 'bg-rose-500/25 text-rose-400 border-rose-500/40 hover:bg-rose-500/35'
              )}
            >
              {isMicEnabled ? <Mic className="size-4" /> : <MicOff className="size-4" />}
              <span className="hidden sm:inline">{isMicEnabled ? 'Mic' : 'Muted'}</span>
            </button>

            {/* 2. Speaker Audio Control */}
            <button
              type="button"
              onClick={() => setIsAudioMuted(!isAudioMuted)}
              aria-label={isAudioMuted ? 'Unmute speaker controls' : 'Mute speaker controls'}
              title={isAudioMuted ? 'Unmute speaker controls' : 'Mute speaker controls'}
              className={cn(
                'flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold transition-all cursor-pointer border',
                !isAudioMuted
                  ? 'bg-slate-800 text-white border-slate-700 hover:bg-slate-700'
                  : 'bg-amber-500/25 text-amber-400 border-amber-500/40 hover:bg-amber-500/35'
              )}
            >
              {!isAudioMuted ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
              <span className="hidden sm:inline">{!isAudioMuted ? 'Audio' : 'Muted'}</span>
            </button>

            {/* 3. Transcript Focus */}
            <button
              type="button"
              onClick={scrollToTranscript}
              aria-label="Show transcript"
              title="Show transcript"
              className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              <MessageSquareText className="size-4 text-indigo-400" />
              <span className="hidden sm:inline">Transcript</span>
            </button>

            {/* Vertical Separator */}
            <div className="h-6 w-px bg-slate-800" />

            {/* 4. End Call Button */}
            <Button
              variant="destructive"
              onClick={handleEnd}
              aria-label="End call"
              title="End call"
              className="rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-4 py-2 shadow-md shadow-rose-600/30 transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center gap-1.5"
            >
              <PhoneOff className="size-3.5" />
              <span>END CALL</span>
            </Button>

          </div>
        </div>
      )}

      {/* Hidden StartAudioButton for browser autoplay policy requirement */}
      <StartAudioButton label="Enable Audio Playback" className="sr-only" />
    </div>
  );
}
