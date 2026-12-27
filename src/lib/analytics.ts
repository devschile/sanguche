import posthog from 'posthog-js';
import type { OptimizationMode, SupportedYear } from '@/types';

export interface AnalyticsEventMap {
  plan_mode_changed: { year: SupportedYear; mode: OptimizationMode };
  sandwich_applied: {
    year: SupportedYear;
    action: 'apply' | 'remove';
    sandwich_id: string;
    pto_cost: number;
    total_days_off: number;
  };
  day_toggled: {
    year: SupportedYear;
    date: string;
    next_state: 'on' | 'off';
  };
  plan_shared: { year: SupportedYear; pto_used: number };
  ics_downloaded: { year: SupportedYear; breaks_count: number };
  pto_request_copied: { year: SupportedYear; pto_used: number };
  plan_reset: { year: SupportedYear };
  year_changed: { from_year: SupportedYear; to_year: SupportedYear };
}

export type AnalyticsEventName = keyof AnalyticsEventMap;

let initialized = false;

function isAnalyticsEnabled(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  if (process.env.NODE_ENV !== 'production') {
    return false;
  }
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  return Boolean(key);
}

export function initAnalytics(): void {
  if (initialized || !isAnalyticsEnabled()) {
    return;
  }
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!key) {
    return;
  }
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || 'https://us.i.posthog.com';
  try {
    posthog.init(key, {
      api_host: host,
      persistence: 'memory',
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      disable_session_recording: true,
    });
    initialized = true;
  } catch {
    // Graceful no-op when analytics fails to initialize
  }
}

export function trackEvent<K extends AnalyticsEventName>(
  event: K,
  properties: AnalyticsEventMap[K],
): void {
  if (!isAnalyticsEnabled()) {
    return;
  }
  if (!initialized) {
    initAnalytics();
  }
  if (!initialized) {
    return;
  }
  try {
    posthog.capture(event, properties);
  } catch {
    // Graceful no-op when capture fails
  }
}
