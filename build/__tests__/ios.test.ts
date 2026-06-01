import { describe, it, expect, beforeAll } from 'vitest';
import { swiftColor, swiftLineHeight, swiftDuration, toSdInput, swiftType_, swiftLet, swiftLeaf } from '../ios';
import { buildThemeTrees } from '../preprocess';
import { existsSync, readFileSync, rmSync } from 'node:fs';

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
  it('backtick-escapes Swift reserved keywords', () => {
    expect(swiftLet('default')).toBe('`default`');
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

import { buildIos } from '../ios';

const SWIFT = 'packages/ios/Sources/DesignTokens/DesignTokens.swift';

describe('buildIos → DesignTokens.swift', () => {
  let src = '';
  beforeAll(async () => {
    rmSync('packages/ios/Sources', { recursive: true, force: true });
    await buildIos();
    src = readFileSync(SWIFT, 'utf8');
  });

  it('writes the file with import + auto-generated header', () => {
    expect(existsSync(SWIFT)).toBe(true);
    expect(src).toMatch(/AUTO-GENERATED/);
    expect(src).toContain('import SwiftUI');
  });

  it('emits a Primitives enum with Color literals', () => {
    expect(src).toContain('public enum Primitives');
    expect(src).toMatch(/Color\(red: 0\.255, green: 0\.118, blue: 0\.867, opacity: 1\)/);
    expect(src).toMatch(/public static let `default`: CGFloat/);
  });

  it('emits SemanticColors with light/dark instances that differ', () => {
    expect(src).toMatch(/public struct SemanticColors/);
    expect(src).toMatch(/public static let light = SemanticColors\(/);
    expect(src).toMatch(/public static let dark = SemanticColors\(/);
    const light = src.match(/static let light = SemanticColors\(([\s\S]*?)\n {4}\)/)?.[1] ?? 'L';
    const dark = src.match(/static let dark = SemanticColors\(([\s\S]*?)\n {4}\)/)?.[1] ?? 'D';
    expect(light).not.toBe(dark);
  });

  it('emits the Theme environment + stockGroTheme modifier', () => {
    expect(src).toContain('EnvironmentKey');
    expect(src).toContain('var stockGroColors: SemanticColors');
    expect(src).toContain('func stockGroTheme(');
  });

  it('emits granular TypographyStyle scales and seconds for duration', () => {
    expect(src).toMatch(/public struct TypographyStyle \{/);
    expect(src).toMatch(/public let font: Font/);
    expect(src).toMatch(/public let fontSize: CGFloat/);
    expect(src).toMatch(/public let lineHeight: CGFloat/);
    expect(src).toMatch(/public let letterSpacing: CGFloat/);
    expect(src).toMatch(/public let lineSpacing: CGFloat/);
    expect(src).toMatch(/public enum SemanticTypography \{/);
    expect(src).toMatch(/static let bodyMD = TypographyStyle\(/);
    expect(src).toMatch(/font: Font\.custom\("Inter", size: 16\)/);
    expect(src).toMatch(/fontSize: 16/);
    // Title/Label composites carry font-weight → baked into the Font.
    expect(src).toMatch(/static let titleL = TypographyStyle\(/);
    expect(src).toMatch(/font: Font\.custom\("Inter", size: \d+\)\.weight\(\.semibold\)/);
    expect(src).toMatch(/static let fast: Double = 0\.1/); // duration ms → s
    expect(src).toMatch(/public enum SemanticSpacing \{/);
    expect(src).toMatch(/public enum SemanticShape \{/);
  });

  it('leaves zero unresolved references', () => {
    expect(src).not.toMatch(/\{[A-Za-z][\w.-]*\}/);
  });

  it('matches the committed golden snapshot', async () => {
    await expect(src).toMatchFileSnapshot('./golden/DesignTokens.swift');
  });
});
