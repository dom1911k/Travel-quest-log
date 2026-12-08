import { Guard } from './guard';

/** A short stack: the first few lines are what helps. */
export const shortStack = (s: string | undefined, lines = 8) => (s ?? '').split('\n').slice(0, lines).join('\n');

let lastKey = '';
let lastAt = 0;

/** Writes an app error to the diagnostics log (the same error at most once every 5 seconds). */
export function logError(kind: 'render' | 'error' | 'rejection', err: unknown, screen = '') {
  const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : JSON.stringify(err) ?? String(err));
  const key = `${kind}/${e.message}`;
  if (key === lastKey && Date.now() - lastAt < 5000) return;
  lastKey = key;
  lastAt = Date.now();
  console.error(`[${kind}]`, e);
  void Guard.logError({ kind, message: e.message || e.name, stack: shortStack(e.stack), screen }).catch(() => undefined);
}

/** Uncaught errors and unhandled promise rejections anywhere in the app. */
export function installErrorLogging() {
  window.addEventListener('error', (ev) => logError('error', ev.error ?? ev.message));
  window.addEventListener('unhandledrejection', (ev) => logError('rejection', ev.reason));
}
