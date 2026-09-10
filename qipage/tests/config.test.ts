import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getConfig, saveConfig, normalizeConfig } from '../src/storage/config';
let stored: Record<string, unknown>;
let fail = false;
beforeEach(() => {
  stored = {}; fail = false;
  vi.stubGlobal('chrome', { storage: { local: {
    get: async () => structuredClone(stored),
    set: async (next: Record<string, unknown>) => {
      await new Promise(resolve => setTimeout(resolve, 5));
      if (fail) { fail = false; throw new Error('quota'); }
      stored = structuredClone(next);
    }
  } } });
});
describe('config persistence', () => {
  it('normalizes legacy backgrounds and default layout', () => {
    const config = normalizeConfig({ bgColor: '#010101' });
    expect(config.bgColorDark).toBe('#010101'); expect(config.bgColorLight).toBe('#f8fafc');
    expect(config.layout.columns).toBe(6);
  });
  it('serializes overlapping saves without dropping independent fields', async () => {
    await Promise.all([saveConfig({ theme: 'dark' }), saveConfig({ bgColorDark: '#123456' }), saveConfig({ bgType: 'gradient' })]);
    expect(await getConfig()).toMatchObject({ theme: 'dark', bgColorDark: '#123456', bgType: 'gradient' });
  });
  it('reports failure and lets later writes proceed', async () => {
    fail = true;
    await expect(saveConfig({ theme: 'dark' })).rejects.toThrow('quota');
    expect((await saveConfig({ theme: 'light' })).theme).toBe('light');
  });
  it('preserves custom shortcut background color across normalization and storage', async () => {
    const customShortcuts = [
      { id: 'sc_test_1', name: 'Test 1', url: 'https://test1.com', bgColor: '#ffffff', createdAt: 100 },
      { id: 'sc_test_2', name: 'Test 2', url: 'https://test2.com', bgColor: '#1e293b', createdAt: 101 }
    ];
    const normalized = normalizeConfig({ shortcuts: customShortcuts });
    expect(normalized.shortcuts[0].bgColor).toBe('#ffffff');
    expect(normalized.shortcuts[1].bgColor).toBe('#1e293b');

    await saveConfig({ shortcuts: customShortcuts });
    const saved = await getConfig();
    expect(saved.shortcuts[0].bgColor).toBe('#ffffff');
    expect(saved.shortcuts[1].bgColor).toBe('#1e293b');
  });
});
