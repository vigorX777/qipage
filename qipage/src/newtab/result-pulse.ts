import type { MultiSearchBatch } from '../types';

export const RESULT_PULSE_MAX_MS = 5 * 60 * 1000;
export const UNCONFIRMED_GEMINI_PULSE_MAX_MS = 10 * 60 * 1000;
// Keep a short wake-up window past the task deadline so an 800ms cadence or an
// in-flight worker timeout can still deliver the pulse that performs terminal cleanup.
export const RESULT_PULSE_DEADLINE_GRACE_MS = 5 * 1000;

const RESULT_PULSE_TERMINAL = new Set(['complete', 'failed', 'closed', 'need_login', 'need_permission']);

export function resultBatchNeedsPulse(
  batch: MultiSearchBatch | null,
  renewalExpiresAt = 0,
  now = Date.now()
): batch is MultiSearchBatch {
  if (!batch) return false;
  const geminiUnconfirmed = batch.items.gemini.status === 'submitted_unconfirmed';
  const automaticExpiresAt = batch.createdAt + (geminiUnconfirmed
    ? UNCONFIRMED_GEMINI_PULSE_MAX_MS + RESULT_PULSE_DEADLINE_GRACE_MS
    : RESULT_PULSE_MAX_MS);
  if (now > Math.max(automaticExpiresAt, renewalExpiresAt)) return false;
  return Object.values(batch.items).some(item =>
    item.tabId !== undefined && (!RESULT_PULSE_TERMINAL.has(item.status) ||
      (item.status === 'failed' && item.errorCode === 'send_failed'))
  );
}
