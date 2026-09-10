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
});
