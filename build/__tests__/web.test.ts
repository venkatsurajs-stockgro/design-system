import { describe, it, expect } from 'vitest';
import { toSdInput, webLineHeight } from '../web';
import { buildThemeTrees } from '../preprocess';

describe('toSdInput', () => {
  const input = toSdInput(buildThemeTrees('tokens/source.json')) as any;

  it('merges primitives, light semantic, and dark colors under one root', () => {
    expect(input.primitive.colors).toBeDefined();
    expect(input.semantic.colors.bg.default.$value).toBe('#f9f9f9');
    expect(input.semanticDark.colors.bg.default.$value).not.toBe('#f9f9f9');
  });

  it('carries only colors in the dark namespace', () => {
    expect(Object.keys(input.semanticDark)).toEqual(['colors']);
  });
});

describe('webLineHeight transform', () => {
  it('converts a percent line-height to a unitless multiplier', () => {
    expect(webLineHeight.transform({ $value: 150 } as any, {} as any, {} as any)).toBe(1.5);
    expect(webLineHeight.transform({ $value: 100 } as any, {} as any, {} as any)).toBe(1);
  });

  it('matches only line-height tokens', () => {
    expect(webLineHeight.filter!({ path: ['semantic', 'typography', 'Body', 'MD', 'line-height'] } as any, {} as any)).toBe(true);
    expect(webLineHeight.filter!({ path: ['primitive', 'spacing', 'spacing', 's1'] } as any, {} as any)).toBe(false);
  });
});
