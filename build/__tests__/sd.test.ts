import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { buildThemeTrees } from '../preprocess';
import { smokeBuild } from '../sd';

describe('smokeBuild', () => {
  beforeAll(async () => {
    rmSync('build/output', { recursive: true, force: true });
    const trees = buildThemeTrees('tokens/source.json');
    await smokeBuild(trees.light, 'light.sd.json');
  });

  it('writes a JSON file Style Dictionary could ingest', () => {
    expect(existsSync('build/output/light.sd.json')).toBe(true);
  });

  it('contains resolved values and no leftover references', () => {
    const text = readFileSync('build/output/light.sd.json', 'utf8');
    expect(text).not.toMatch(/\{[A-Za-z]/); // no `{App...}` style refs
    expect(text).toContain('#'); // at least one resolved hex color
  });
});
