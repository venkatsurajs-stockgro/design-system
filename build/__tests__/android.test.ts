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

import { kotlinObj, kotlinVal, composeNumber } from '../android';

describe('kotlin naming', () => {
  it('PascalCases object names and camelCases val names', () => {
    expect(kotlinObj('font-size')).toBe('FontSize');
    expect(kotlinObj('App')).toBe('App');
    expect(kotlinVal('line-height')).toBe('lineHeight');
  });
  it('prefixes digit-leading identifiers with underscore', () => {
    expect(kotlinVal('600')).toBe('_600');
    expect(kotlinObj('2xl')).toBe('_2xl');
  });
});

describe('composeNumber', () => {
  const num = (value: number, path: string[]) => composeNumber({ value, type: 'number', path });
  it('uses .dp for spacing and .sp for font-size/letter-spacing', () => {
    expect(num(4, ['primitive', 'spacing', 'spacing', 's1'])).toBe('4.dp');
    expect(num(16, ['primitive', 'typography', 'font-size', 'base'])).toBe('16.sp');
    expect(num(-0.5, ['primitive', 'typography', 'letter-spacing', 'tight'])).toBe('(-0.5).sp');
  });
  it('uses Int ms for duration, Float for opacity, FontWeight for weight', () => {
    expect(num(100, ['primitive', 'motion', 'duration', 'fast'])).toBe('100');
    expect(num(0.05, ['primitive', 'effects', 'opacity', 'o5'])).toBe('0.05f');
    expect(num(700, ['primitive', 'typography', 'font-weight', 'bold'])).toBe('FontWeight(700)');
    expect(num(400, ['semantic', 'typography', 'Body', 'Weight', 'Regular'])).toBe('FontWeight(400)');
  });
});
