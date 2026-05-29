import { describe, it, expect } from 'vitest';
import { buildThemeTrees, assertNoUnresolved } from '../preprocess';

const trees = buildThemeTrees('tokens/source.json');

describe('buildThemeTrees', () => {
  it('produces identical primitive layers for light and dark', () => {
    expect(trees.light.primitive).toEqual(trees.dark.primitive);
  });

  it('produces different semantic colors per theme', () => {
    const light = (trees.light.semantic.colors as any).bg.default.$value;
    const dark = (trees.dark.semantic.colors as any).bg.default.$value;
    expect(light).not.toBe(dark);
  });

  it('omits the inactive theme color set from each tree', () => {
    // semantic.colors exists, but no nested "Light"/"Dark" wrapper leaks through
    expect((trees.light.semantic.colors as any).Light).toBeUndefined();
    expect((trees.light.semantic.colors as any).Dark).toBeUndefined();
  });

  it('leaves zero unresolved references in either theme', () => {
    expect(() => assertNoUnresolved(trees.light)).not.toThrow();
    expect(() => assertNoUnresolved(trees.dark)).not.toThrow();
  });

  it('keeps composite typography groups intact', () => {
    const md = (trees.light.semantic.typography as any).Body.MD;
    expect(md['font-size'].$value).toBe(16);
    expect(md['line-height'].$value).toBe(150);
  });
});
