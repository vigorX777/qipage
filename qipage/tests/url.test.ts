import { describe, it, expect } from 'vitest';
import { normalizeUrl, isValidUrl, getHostname } from '../src/utils/url';
import { getFallbackLetter, getLetterColor } from '../src/utils/favicon';

describe('URL Utils', () => {
  it('should trim and prepend https:// if protocol is omitted', () => {
    expect(normalizeUrl('github.com')).toBe('https://github.com');
    expect(normalizeUrl('  v2ex.com  ')).toBe('https://v2ex.com');
    expect(normalizeUrl('http://example.com')).toBe('http://example.com');
    expect(normalizeUrl('https://example.com/path?q=1')).toBe('https://example.com/path?q=1');
  });

  it('should handle empty input', () => {
    expect(normalizeUrl('')).toBe('');
    expect(normalizeUrl('   ')).toBe('');
  });

  it('should validate valid and invalid URLs', () => {
    expect(isValidUrl('github.com')).toBe(true);
    expect(isValidUrl('https://google.com')).toBe(true);
    expect(isValidUrl('http://localhost:3000')).toBe(true);
    expect(isValidUrl('javascript:alert(1)')).toBe(false);
    expect(isValidUrl('not a url %%%')).toBe(false);
  });

  it('should extract hostname', () => {
    expect(getHostname('github.com')).toBe('github.com');
    expect(getHostname('https://sub.example.com/path')).toBe('sub.example.com');
  });
});

describe('Favicon & Monogram Utils', () => {
  it('should extract fallback monogram letter', () => {
    expect(getFallbackLetter('GitHub')).toBe('G');
    expect(getFallbackLetter('哔哩哔哩')).toBe('哔');
    expect(getFallbackLetter('', 'https://google.com')).toBe('G');
  });

  it('should generate consistent color for monogram', () => {
    const color1 = getLetterColor('GitHub');
    const color2 = getLetterColor('GitHub');
    expect(color1).toBe(color2);
    expect(color1.startsWith('#')).toBe(true);
  });
});
