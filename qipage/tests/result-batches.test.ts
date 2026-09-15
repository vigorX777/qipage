import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createResultBatch,
  deleteResultBatch,
  findLatestResultBatch,
  findResultBatchByTab,
  getResultBatch,
  updateResultItem
} from '../src/storage/result-batches';

const store: Record<string, unknown> = {};

globalThis.chrome = {
  storage: {
    session: {
      get: vi.fn(async (key: string | null) => key === null
        ? structuredClone(store)
        : { [key]: structuredClone(store[key]) }),
      set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(store, structuredClone(items)); }),
      remove: vi.fn(async (keys: string | string[]) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key];
      })
    }
  }
} as typeof chrome;

describe('multi-engine result batch storage', () => {
  beforeEach(() => {
    for (const key of Object.keys(store)) delete store[key];
    vi.restoreAllMocks();
  });

  it('creates all five result slots in the fixed display order', async () => {
    const batch = await createResultBatch('如何设计一个状态机？', 77);
    expect(Object.keys(batch.items)).toEqual(['google', 'chatgpt', 'grok', 'gemini', 'deepseek']);
    expect(batch.sourceTabId).toBe(77);
    expect(Object.values(batch.items).every(item => item.status === 'opening')).toBe(true);
  });

  it('updates one engine without replacing content from the others', async () => {
    const batch = await createResultBatch('query', 88);
    await updateResultItem(batch.batchId, 'chatgpt', {
      status: 'streaming', tabId: 501, content: '第一段'
    });
    await updateResultItem(batch.batchId, 'google', {
      status: 'complete', tabId: 500, links: [{ title: '结果', url: 'https://example.com/' }]
    });

    const updated = await getResultBatch(batch.batchId);
    expect(updated?.items.chatgpt.content).toBe('第一段');
    expect(updated?.items.google.links).toHaveLength(1);
    expect(updated?.items.gemini.status).toBe('opening');
    expect((await findResultBatchByTab(501))?.batchId).toBe(batch.batchId);
  });

  it('retains errors for diagnostics-only updates and clears them only when requested', async () => {
    const batch = await createResultBatch('query', 88);
    await updateResultItem(batch.batchId, 'gemini', {
      status: 'submitted_unconfirmed', error: '尚未确认发送', errorCode: 'submission_unconfirmed'
    });
    await updateResultItem(batch.batchId, 'gemini', {
      diagnostics: [{ stage: 'background_ack', ms: 500, atMs: 500 }]
    });
    let item = (await getResultBatch(batch.batchId))!.items.gemini;
    expect(item.errorCode).toBe('submission_unconfirmed');

    await updateResultItem(batch.batchId, 'gemini', { error: undefined, errorCode: undefined });
    item = (await getResultBatch(batch.batchId))!.items.gemini;
    expect(item.error).toBeUndefined();
    expect(item.errorCode).toBeUndefined();
  });

  it('serializes simultaneous engine updates so no result is overwritten', async () => {
    const batch = await createResultBatch('parallel query', 88);
    await Promise.all([
      updateResultItem(batch.batchId, 'grok', { status: 'streaming', content: 'Grok 内容' }),
      updateResultItem(batch.batchId, 'gemini', { status: 'complete', content: 'Gemini 内容' }),
      updateResultItem(batch.batchId, 'deepseek', { status: 'streaming', content: 'DeepSeek 内容' })
    ]);

    const updated = await getResultBatch(batch.batchId);
    expect(updated?.items.grok.content).toBe('Grok 内容');
    expect(updated?.items.gemini.content).toBe('Gemini 内容');
    expect(updated?.items.deepseek.content).toBe('DeepSeek 内容');
  });

  it('merges adapter and collector timings without storing payload text', async () => {
    const batch = await createResultBatch('diagnostic query', 88);
    await updateResultItem(batch.batchId, 'grok', {
      diagnostics: [
        { stage: 'waiting_input', ms: 4200 },
        { stage: 'input_filled', ms: 3 },
        { stage: 'submission_dispatched', ms: 10 },
        { stage: 'submitted', ms: 980 }
      ],
      submissionEvidence: 'new_answer'
    });
    await updateResultItem(batch.batchId, 'grok', {
      diagnostics: [
        { stage: 'injected', ms: 0 },
        { stage: 'waiting_answer', ms: 1200 },
        { stage: 'generating', ms: 2400 }
      ]
    });

    const diagnostics = (await getResultBatch(batch.batchId))!.items.grok.diagnostics;
    expect(diagnostics).toEqual([
      { stage: 'injected', ms: 0 },
      { stage: 'waiting_input', ms: 4200 },
      { stage: 'input_filled', ms: 3 },
      { stage: 'submission_dispatched', ms: 10 },
      { stage: 'submitted', ms: 980 },
      { stage: 'waiting_answer', ms: 1200 },
      { stage: 'generating', ms: 2400 }
    ]);
    expect(JSON.stringify(diagnostics)).not.toContain('diagnostic query');
    expect((await getResultBatch(batch.batchId))!.items.grok.submissionEvidence).toBe('new_answer');
  });

  it('bounds diagnostic metrics and keeps only enumerated fields', async () => {
    const batch = await createResultBatch('must stay out of diagnostics', 88);
    await updateResultItem(batch.batchId, 'gemini', {
      diagnostics: [{
        stage: 'submission_dispatched',
        ms: -3,
        nativeVisibility: 'hidden',
        schedulingDelayMs: 99_999,
        resultLength: 999_999
      }]
    });

    expect((await getResultBatch(batch.batchId))!.items.gemini.diagnostics).toEqual([{
      stage: 'submission_dispatched',
      ms: 0,
      nativeVisibility: 'hidden',
      schedulingDelayMs: 60_000,
      resultLength: 200_000
    }]);
    expect(JSON.stringify((await getResultBatch(batch.batchId))!.items.gemini.diagnostics))
      .not.toContain('must stay out of diagnostics');
  });

  it('preserves task-relative bridge and network times without clamping them as epoch values', async () => {
    const batch = await createResultBatch('relative diagnostics', 88);
    await updateResultItem(batch.batchId, 'gemini', {
      diagnostics: [{
        stage: 'click_dispatched',
        ms: 510,
        atMs: 510,
        durationMs: 4,
        delivery: {
          windowMs: 2000,
          bridgeReceipt: {
            protocolVersion: 9,
            bridgeBuild: 'gemini-activation-diagnostics-v1',
            capability: 'gemini-submit-receipt',
            taskMatched: true,
            attemptMatched: true,
            status: 'click_dispatched',
            targetKind: 'inner_button',
            executionWorld: 'MAIN',
            receivedAtMs: 505,
            completedAtMs: 510
          },
          networkObservation: {
            coverage: 'main_fetch_xhr',
            coverageStartedAtMs: 506,
            coverageEndedAtMs: 2510,
            actualWindowMs: 2004,
            fetchCalls: 1,
            xhrCalls: 0,
            streamGenerateStarted: 1,
            streamFetchStarted: 1,
            streamXhrStarted: 0,
            streamFetchHeadersReceived: 1,
            streamFetchRejected: 0,
            streamFetchAborted: 0,
            streamFetchFailureCategories: [],
            streamFetchSignalAbortedAtStart: 0,
            streamFetchSignalAbortedAtFailure: 0,
            streamFetchResponseStatusCategories: ['2xx'],
            streamXhrLoaded: 0,
            streamXhrErrored: 0,
            streamXhrAborted: 0,
            streamXhrTimedOut: 0,
            streamXhrStatusCategories: [],
            bardRpcStarted: 1,
            fetchHeadersReceived: 1,
            xhrCompleted: 0,
            rejected: 0,
            aborted: 0,
            mainErrors: 0,
            mainErrorCategories: [],
            onlineAtCoverageStart: true,
            completedResourceEntries: 0,
            truncated: false,
            lifecycleEvents: [{
              type: 'observation_started', atMs: 506, visibility: 'hidden',
              documentHasFocus: false, userActivationActive: false
            }, {
              type: 'visibilitychange', atMs: 600, visibility: 'visible',
              documentHasFocus: true, userActivationActive: true
            }],
            limitations: ['cached_function', 'worker', 'other_transport']
          }
        }
      }]
    });

    const diagnostic = (await getResultBatch(batch.batchId))!.items.gemini.diagnostics![0];
    expect(diagnostic.atMs).toBe(510);
    expect(diagnostic.delivery?.bridgeReceipt?.receivedAtMs).toBe(505);
    expect(diagnostic.delivery?.networkObservation?.coverageEndedAtMs).toBe(2510);
    expect(diagnostic.delivery?.networkObservation?.actualWindowMs).toBe(2004);
    expect(diagnostic.delivery?.networkObservation?.lifecycleEvents).toEqual([
      {
        type: 'observation_started', atMs: 506, visibility: 'hidden',
        documentHasFocus: false, userActivationActive: false
      },
      {
        type: 'visibilitychange', atMs: 600, visibility: 'visible',
        documentHasFocus: true, userActivationActive: true
      }
    ]);
    expect(diagnostic.delivery?.networkObservation?.limitations)
      .toEqual(['cached_function', 'worker', 'other_transport']);
  });

  it('restores only the latest batch belonging to the current source tab', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const first = await createResultBatch('first', 9);
    now.mockReturnValue(2000);
    const second = await createResultBatch('second', 9);
    now.mockReturnValue(3000);
    await createResultBatch('other tab', 10);

    expect((await findLatestResultBatch(9))?.batchId).toBe(second.batchId);
    expect((await findLatestResultBatch(9))?.batchId).not.toBe(first.batchId);
  });

  it('never restores another source tab batch', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(4000);
    await createResultBatch('只属于原标签页', 9);

    expect(await findLatestResultBatch(12345)).toBeNull();
    expect(await findLatestResultBatch()).toBeNull();
    now.mockRestore();
  });

  it('deletes the selected batch without affecting another tab batch', async () => {
    const first = await createResultBatch('first', 9);
    const second = await createResultBatch('second', 10);
    await deleteResultBatch(first.batchId);

    expect(await getResultBatch(first.batchId)).toBeNull();
    expect((await getResultBatch(second.batchId))?.query).toBe('second');
  });

  it('drops batches older than the session window', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const batch = await createResultBatch('过期批次', 9);
    now.mockReturnValue(1_000_000 + 31 * 60 * 1000);

    expect(await findLatestResultBatch(9)).toBeNull();
    expect(await getResultBatch(batch.batchId)).toBeNull();
    now.mockRestore();
  });
});
