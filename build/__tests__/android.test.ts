import { describe, it, expect, beforeAll } from 'vitest';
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
    expect(num(700, ['primitive', 'typography', 'font-weight', 'bold'])).toBe('ComposeFontWeight(700)');
    expect(num(400, ['semantic', 'typography', 'Body', 'Weight', 'Regular'])).toBe('ComposeFontWeight(400)');
  });
});

import { existsSync, readFileSync, rmSync } from 'node:fs';
import { buildAndroid } from '../android';

const KT = 'packages/android/src/main/kotlin/com/stockgro/design/tokens/Tokens.kt';

describe('buildAndroid → Tokens.kt', () => {
  let kt = '';
  beforeAll(async () => {
    rmSync('packages/android/src/main/kotlin', { recursive: true, force: true });
    await buildAndroid();
    kt = readFileSync(KT, 'utf8');
  });

  it('writes the file with package + auto-generated header', () => {
    expect(existsSync(KT)).toBe(true);
    expect(kt).toMatch(/AUTO-GENERATED/);
    expect(kt).toContain('package com.stockgro.design.tokens');
  });

  it('emits Primitives with Compose Color literals', () => {
    expect(kt).toContain('object Primitives');
    expect(kt).toContain('Color(0xFF411EDD)');
  });

  it('emits SemanticColors with light/dark factories that differ', () => {
    expect(kt).toMatch(/data class SemanticColors\(/);
    expect(kt).toMatch(/fun lightColors\(\): SemanticColors/);
    expect(kt).toMatch(/fun darkColors\(\): SemanticColors/);
    const light = kt.match(/fun lightColors\(\): SemanticColors = SemanticColors\(([\s\S]*?)\n\)/)?.[1] ?? 'L';
    const dark = kt.match(/fun darkColors\(\): SemanticColors = SemanticColors\(([\s\S]*?)\n\)/)?.[1] ?? 'D';
    expect(light).not.toBe(dark);
  });

  it('emits the theme machinery', () => {
    expect(kt).toContain('val LocalSemanticColors');
    expect(kt).toContain('fun StockGroTheme(');
    expect(kt).toContain('isSystemInDarkTheme()');
  });

  it('emits a Typography TextStyle with computed absolute line height', () => {
    // Top-level semantic objects are Semantic*-prefixed (avoid Compose `Shape` clash).
    expect(kt).toMatch(/object SemanticTypography \{/);
    expect(kt).toMatch(/object SemanticSpacing \{/);
    expect(kt).toMatch(/object SemanticShape \{/);
    expect(kt).toMatch(/val bodyMD = TextStyle\(/);
    expect(kt).toMatch(/lineHeight = 24/); // 16 * 1.5
    expect(kt).not.toMatch(/\d\.\d{5,}/); // no float-precision noise like 40.32000000000001
    expect(kt).toMatch(/val titleL = TextStyle\([\s\S]*?fontWeight = ComposeFontWeight\(600\),/);
  });

  it('leaves zero unresolved references', () => {
    expect(kt).not.toMatch(/\{[A-Za-z][\w.-]*\}/);
  });

  it('matches the committed golden snapshot', async () => {
    await expect(kt).toMatchFileSnapshot('./golden/Tokens.kt');
  });
});
