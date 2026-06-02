import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { buildComponentsAndroid } from '../../components/android';

const OUT = 'packages/android/src/main/kotlin/com/stockgro/design/tokens/components/Button.kt';

describe('buildComponentsAndroid → Button.kt', () => {
  let src = '';
  beforeAll(async () => {
    rmSync('packages/android/src/main/kotlin/com/stockgro/design/tokens/components',
      { recursive: true, force: true });
    await buildComponentsAndroid();
    src = readFileSync(OUT, 'utf8');
  });

  it('writes the file with header + package + imports', () => {
    expect(existsSync(OUT)).toBe(true);
    expect(src).toMatch(/AUTO-GENERATED/);
    expect(src).toContain('package com.stockgro.design.tokens.components');
    expect(src).toContain('import com.stockgro.design.tokens.LocalSemanticColors');
    expect(src).toContain('import com.stockgro.design.tokens.SemanticShape');
    expect(src).toContain('import com.stockgro.design.tokens.SemanticSpacing');
    expect(src).toContain('import com.stockgro.design.tokens.SemanticTypography');
  });

  it('emits ButtonStyle data class with Color? for colors, Dp for spacing/shape, TextUnit for typography', () => {
    expect(src).toMatch(/data class ButtonStyle\(/);
    expect(src).toMatch(/val background: Color\?,/);
    expect(src).toMatch(/val focusRing: Color\?,/);
    expect(src).toMatch(/val paddingX: Dp,/);
    expect(src).toMatch(/val gap: Dp,/);
    expect(src).toMatch(/val radius: Dp,/);
    expect(src).toMatch(/val fontSize: TextUnit,/);
    expect(src).toMatch(/val letterSpacing: TextUnit,?/);
  });

  it('emits axis enums for Variant, Size, State', () => {
    expect(src).toMatch(/enum class ButtonVariant \{ Primary, Secondary, Tertiary, Destructive \}/);
    expect(src).toMatch(/enum class ButtonSize \{ Small, Medium, Large \}/);
    expect(src).toMatch(/enum class ButtonState \{ Default, Hover, Pressed, Focus, Disabled \}/);
  });

  it('emits @Composable buttonStyle(variant, size, state) accessor', () => {
    expect(src).toMatch(/@Composable\nfun buttonStyle\(\n\s+variant: ButtonVariant,\n\s+size: ButtonSize,\n\s+state: ButtonState,\n\): ButtonStyle/);
    expect(src).toContain('val colors = LocalSemanticColors.current');
    expect(src).toContain('background = colors.primaryDefault');
    expect(src).toContain('paddingX = SemanticSpacing.Padding._20');
    expect(src).toContain('radius = SemanticShape.Radius._4');
    expect(src).toContain('fontSize = SemanticTypography.labelL.fontSize');
    expect(src).toContain('letterSpacing = SemanticTypography.labelM.letterSpacing');
    expect(src).toContain('focusRing = null'); // sample has null focusRing in some states
  });

  it('matches the committed golden snapshot', async () => {
    await expect(src).toMatchFileSnapshot('../golden/components/Button.kt');
  });
});
