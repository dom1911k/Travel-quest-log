import { describe, expect, it } from 'vitest';
import { compareVersions, updateFromRelease } from './update';

describe('compareVersions', () => {
  it('orders dotted versions numerically', () => {
    expect(compareVersions('0.0.10', '0.0.9')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('v0.2.0', '0.10.0')).toBeLessThan(0);
  });

  it('treats a dev build as older than the release', () => {
    expect(compareVersions('0.0.1', '0.0.0-dev')).toBeGreaterThan(0);
    expect(compareVersions('0.0.1-dev', '0.0.1')).toBeLessThan(0);
  });
});

describe('updateFromRelease', () => {
  const rel = {
    tag_name: 'v0.0.2',
    body: 'notes',
    html_url: 'https://github.com/x/y/releases/tag/v0.0.2',
    assets: [{ name: 'JapanQuest-v0.0.2.apk', browser_download_url: 'https://github.com/x.apk', size: 9_000_000 }],
  };

  it('offers a newer release with its APK', () => {
    const u = updateFromRelease(rel, '0.0.1');
    expect(u?.version).toBe('0.0.2');
    expect(u?.apkUrl).toBe('https://github.com/x.apk');
  });

  it('offers nothing when up to date or without an APK', () => {
    expect(updateFromRelease(rel, '0.0.2')).toBeNull();
    expect(updateFromRelease({ ...rel, assets: [] }, '0.0.1')).toBeNull();
  });
});
