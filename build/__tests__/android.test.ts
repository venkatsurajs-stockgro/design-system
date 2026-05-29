import { describe, it, expect } from 'vitest';
import { composeColor, composeLineHeight } from '../android';
import { toSdInput } from '../android';
import { buildThemeTrees } from '../preprocess';

describe('composeColor transform', () => {
  it('turns a hex string into a Compose Color literal', () => {
    expect(composeColor.transform({ $value: '#411edd' } as any, {} as any, {} as any)).toBe('Color(0xFF411EDD)');
  });
  it('matches only color tokens', () => {
    expect(composeColor.filter!({ $type: 'color', path: ['primitive', 'colors', 'App'] } as any, {} as any)).toBe(true);
    expect(composeColor.filter!({ $type: 'number', path: ['primitive', 'spacing'] } as any, {} as any)).toBe(false);
  });
});

describe('composeLineHeight transform', () => {
  it('converts percent to a multiplier', () => {
    expect(composeLineHeight.transform({ $value: 150 } as any, {} as any, {} as any)).toBe(1.5);
  });
});

describe('toSdInput', () => {
  const input = toSdInput(buildThemeTrees('tokens/source.json')) as any;
  it('merges primitives + light semantic + dark colors; dark namespace is colors-only', () => {
    expect(input.primitive.colors).toBeDefined();
    expect(input.semantic.colors.bg.default.$value).toBe('#f9f9f9');
    expect(input.semanticDark.colors.bg.default.$value).not.toBe('#f9f9f9');
    expect(Object.keys(input.semanticDark)).toEqual(['colors']);
  });
});
