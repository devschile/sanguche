import * as Sentry from '@sentry/browser';

let initialized = false;

function isMonitoringEnabled(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  if (process.env.NODE_ENV !== 'production') {
    return false;
  }
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
  return Boolean(dsn);
}

export function initMonitoring(): void {
  if (initialized || !isMonitoringEnabled()) {
    return;
  }
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
  if (!dsn) {
    return;
  }
  try {
    Sentry.init({
      dsn,
      tracesSampleRate: 0,
    });
    initialized = true;
  } catch {
    // Graceful no-op when monitoring fails to initialize
  }
}

export function captureError(
  error: unknown,
  context?: Record<string, string | number | boolean>,
): void {
  if (!isMonitoringEnabled()) {
    return;
  }
  if (!initialized) {
    initMonitoring();
  }
  if (!initialized) {
    return;
  }
  try {
    if (context) {
      Sentry.withScope((scope) => {
        for (const [key, value] of Object.entries(context)) {
          scope.setExtra(key, value);
        }
        Sentry.captureException(error);
      });
    } else {
      Sentry.captureException(error);
    }
  } catch {
    // Graceful no-op
  }
}
