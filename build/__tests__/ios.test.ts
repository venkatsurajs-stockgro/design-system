import { describe, it, expect } from 'vitest';
import { swiftColor, swiftLineHeight, swiftDuration, toSdInput, swiftType_, swiftLet, swiftLeaf } from '../ios';
import { buildThemeTrees } from '../preprocess';

describe('toSdInput', () => {
  const input = toSdInput(buildThemeTrees('tokens/source.json')) as any;
  it('merges primitives + light semantic + dark colors; dark namespace is colors-only', () => {
    expect(input.primitive.colors).toBeDefined();
    expect(input.semantic.colors.bg.default.$value).toBe('#f9f9f9');
    expect(input.semanticDark.colors.bg.default.$value).not.toBe('#f9f9f9');
    expect(Object.keys(input.semanticDark)).toEqual(['colors']);
  });
});

describe('swiftColor transform', () => {
  it('turns a hex string into a SwiftUI Color literal with 3-decimal channels', () => {
    expect(swiftColor.transform({ $value: '#411edd' } as any, {} as any, {} as any)).toBe(
      'Color(red: 0.255, green: 0.118, blue: 0.867, opacity: 1)',
    );
  });
  it('matches only color tokens', () => {
    expect(swiftColor.filter!({ $type: 'color', path: ['x'] } as any, {} as any)).toBe(true);
    expect(swiftColor.filter!({ $type: 'number', path: ['x'] } as any, {} as any)).toBe(false);
  });
  it('throws on a non-6-digit hex', () => {
    expect(() => swiftColor.transform({ $value: '#FFFFFFFF' } as any, {} as any, {} as any)).toThrow(/6-digit/);
  });
});

describe('swiftLineHeight transform', () => {
  it('converts percent to a multiplier', () => {
    expect(swiftLineHeight.transform({ $value: 150 } as any, {} as any, {} as any)).toBe(1.5);
  });
});

describe('swiftDuration transform', () => {
  it('converts ms to seconds', () => {
    expect(swiftDuration.transform({ $value: 100 } as any, {} as any, {} as any)).toBe(0.1);
    expect(swiftDuration.transform({ $value: 0 } as any, {} as any, {} as any)).toBe(0);
  });
  it('matches only duration tokens', () => {
    expect(swiftDuration.filter!({ path: ['primitive', 'motion', 'duration', 'fast'] } as any, {} as any)).toBe(true);
    expect(swiftDuration.filter!({ path: ['primitive', 'motion', 'easing', 'linear'] } as any, {} as any)).toBe(false);
  });
});

describe('swift naming', () => {
  it('PascalCases type names and camelCases static-let names', () => {
    expect(swiftType_('font-size')).toBe('FontSize');
    expect(swiftLet('line-height')).toBe('lineHeight');
  });
  it('prefixes digit-leading names', () => {
    expect(swiftLet('600')).toBe('v600');
    expect(swiftType_('2xl')).toBe('_2xl');
  });
});

describe('swiftLeaf', () => {
  const leaf = (value: number, path: string[]) => swiftLeaf({ value, type: 'number', path });
  it('annotates CGFloat dimensions and bare numbers for others', () => {
    expect(leaf(4, ['primitive', 'spacing', 'spacing', 's1'])).toEqual({ type: 'CGFloat', value: '4' });
    expect(leaf(1.5, ['x', 'line-height'])).toEqual({ type: 'Double', value: '1.5' });
    expect(leaf(-1, ['x', 'effects', 'z-index', 'hide'])).toEqual({ type: 'Int', value: '-1' });
    // The `Body.Weight` group uses a `Weight` path segment, not `font-weight`.
    expect(leaf(400, ['semantic', 'typography', 'Body', 'Weight', 'Regular'])).toEqual({ type: 'Int', value: '400' });
  });
  it('passes color and text through as inferred types', () => {
    expect(swiftLeaf({ value: 'Color(red: 0, green: 0, blue: 0, opacity: 1)', type: 'color', path: ['c'] })).toEqual({
      type: undefined,
      value: 'Color(red: 0, green: 0, blue: 0, opacity: 1)',
    });
    expect(swiftLeaf({ value: 'Inter', type: 'text', path: ['f'] })).toEqual({ type: undefined, value: '"Inter"' });
  });
});
