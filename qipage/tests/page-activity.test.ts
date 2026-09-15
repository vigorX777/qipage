import { afterEach, describe, expect, it, vi } from 'vitest';
import { armPageActivityBridge, pulsePageActivityBridge, stopPageActivityBridge } from '../src/adapters/page-activity';

describe('background AI page activity bridge', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('arms, pulses and restores the packaged MAIN-world bridge', () => {
    const pulse = vi.fn();
    const restore = vi.fn();
    const windowStub = { __qipageActivityBridge: { version: 4, patched: true, pulse, restore } };
    vi.stubGlobal('window', windowStub);

    expect(pulsePageActivityBridge()).toEqual({ success: true, patched: true, version: 4 });
    expect(pulse).toHaveBeenCalledOnce();
    expect(stopPageActivityBridge()).toBe(true);
    expect(restore).toHaveBeenCalledOnce();

    delete (windowStub as typeof windowStub & { __qipageActivityBridge?: unknown }).__qipageActivityBridge;
    armPageActivityBridge();
    expect(windowStub).toHaveProperty('__qipageActivityRuntimeInstall', true);
    expect(pulsePageActivityBridge()).toEqual({ success: false, patched: false });
  });
});
