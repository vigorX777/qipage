import { describe, expect, it } from 'vitest';
import {
  RESULT_PULSE_DEADLINE_GRACE_MS,
  RESULT_PULSE_MAX_MS,
  UNCONFIRMED_GEMINI_PULSE_MAX_MS,
  resultBatchNeedsPulse
} from '../src/newtab/result-pulse';
import type { MultiSearchBatch, ResultStatus, SearchEngine } from '../src/types';

function batch(createdAt: number, geminiStatus: ResultStatus, activeEngine: SearchEngine = 'gemini'): MultiSearchBatch {
  const item = (engine: SearchEngine, status: ResultStatus) => ({
    engine,
    status,
    tabId: engine === activeEngine ? 42 : undefined,
    content: '',
    links: [],
    updatedAt: createdAt
  });
  return {
    batchId: 'batch_pulse_window',
    query: 'bounded fixture',
    createdAt,
    updatedAt: createdAt,
    items: {
      google: item('google', 'complete'),
      chatgpt: item('chatgpt', activeEngine === 'chatgpt' ? 'waiting' : 'complete'),
      grok: item('grok', 'complete'),
      gemini: item('gemini', geminiStatus),
      deepseek: item('deepseek', 'complete')
    }
  };
}

describe('result pulse lifetime', () => {
  it('keeps the existing five-minute limit for ordinary active results', () => {
    const createdAt = 10_000;
    expect(resultBatchNeedsPulse(batch(createdAt, 'complete', 'chatgpt'), 0, createdAt + RESULT_PULSE_MAX_MS)).toBe(true);
    expect(resultBatchNeedsPulse(batch(createdAt, 'complete', 'chatgpt'), 0, createdAt + RESULT_PULSE_MAX_MS + 1)).toBe(false);
  });

  it('continues pulsing an unconfirmed Gemini after five minutes', () => {
    const createdAt = 20_000;
    expect(resultBatchNeedsPulse(batch(createdAt, 'submitted_unconfirmed'), 0, createdAt + RESULT_PULSE_MAX_MS + 1)).toBe(true);
  });

  it('allows a deadline pulse just after ten minutes, then stops after the cleanup grace', () => {
    const createdAt = 30_000;
    const value = batch(createdAt, 'submitted_unconfirmed');
    expect(resultBatchNeedsPulse(value, 0, createdAt + UNCONFIRMED_GEMINI_PULSE_MAX_MS + 1)).toBe(true);
    expect(resultBatchNeedsPulse(
      value,
      0,
      createdAt + UNCONFIRMED_GEMINI_PULSE_MAX_MS + RESULT_PULSE_DEADLINE_GRACE_MS + 1
    )).toBe(false);
  });

  it('does not extend a non-Gemini unconfirmed item', () => {
    const createdAt = 40_000;
    expect(resultBatchNeedsPulse(
      batch(createdAt, 'complete', 'chatgpt'),
      0,
      createdAt + RESULT_PULSE_MAX_MS + 1
    )).toBe(false);
  });
});
