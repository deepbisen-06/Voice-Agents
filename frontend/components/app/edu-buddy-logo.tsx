'use client';

import React from 'react';
import { cn } from '@/lib/shadcn/utils';

interface EduBuddyLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  showSubtitle?: boolean;
}

export function EduBuddyLogo({
  className,
  size = 'md',
  showText = true,
  showSubtitle = true,
}: EduBuddyLogoProps) {
  const iconSizes = {
    sm: 'size-8',
    md: 'size-10',
    lg: 'size-14',
  };

  const titleSizes = {
    sm: 'text-base',
    md: 'text-xl',
    lg: 'text-3xl',
  };

  return (
    <div className={cn('flex items-center gap-3 select-none', className)}>
      {/* Friendly AI Robot + Book Logo Icon */}
      <div
        className={cn(
          'relative rounded-2xl bg-gradient-to-br from-indigo-600 via-purple-600 to-indigo-700 flex items-center justify-center text-white shadow-lg shadow-purple-500/25 ring-2 ring-white/60 dark:ring-zinc-800 shrink-0',
          iconSizes[size]
        )}
      >
        <svg
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="size-3/4 text-white"
        >
          {/* Antenna with Sparkle */}
          <circle cx="24" cy="8" r="2.5" fill="currentColor" />
          <path
            d="M24 10.5V14"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* Robot Head Base */}
          <rect
            x="10"
            y="14"
            width="28"
            height="20"
            rx="6"
            fill="white"
            fillOpacity="0.15"
            stroke="currentColor"
            strokeWidth="2.5"
          />

          {/* Glowing Eyes */}
          <circle cx="18" cy="22" r="2.5" fill="currentColor" />
          <circle cx="30" cy="22" r="2.5" fill="currentColor" />

          {/* Friendly Smile */}
          <path
            d="M20 27.5C21.5 29 26.5 29 28 27.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* Open Book Wings at bottom */}
          <path
            d="M12 37C16 35.5 20 36.5 24 38.5C28 36.5 32 35.5 36 37V41C32 39.5 28 40.5 24 42.5C20 40.5 16 39.5 12 41V37Z"
            fill="currentColor"
            fillOpacity="0.9"
          />
        </svg>
      </div>

      {showText && (
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5 leading-none">
            <span
              className={cn(
                'font-extrabold tracking-tight bg-gradient-to-r from-indigo-900 via-purple-800 to-indigo-950 dark:from-white dark:via-purple-200 dark:to-indigo-300 bg-clip-text text-transparent',
                titleSizes[size]
              )}
            >
              EduBuddy
            </span>
          </div>
          {showSubtitle && (
            <span className="text-[11px] font-medium text-muted-foreground tracking-normal pt-0.5">
              AI Voice Learning Companion
            </span>
          )}
        </div>
      )}
    </div>
  );
}
