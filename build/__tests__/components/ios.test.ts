import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { buildComponentsIos } from '../../components/ios';

const OUT = 'packages/ios/Sources/DesignTokens/Components/Button.swift';

describe('buildComponentsIos → Button.swift', () => {
  let src = '';
  beforeAll(async () => {
    rmSync('packages/ios/Sources/DesignTokens/Components', { recursive: true, force: true });
    await buildComponentsIos();
    src = readFileSync(OUT, 'utf8');
  });

  it('writes the file with header + SwiftUI import', () => {
    expect(existsSync(OUT)).toBe(true);
    expect(src).toMatch(/AUTO-GENERATED/);
    expect(src).toContain('import SwiftUI');
  });

  it('emits ButtonStyle struct with Color? for colors and CGFloat for others', () => {
    expect(src).toMatch(/public struct ButtonStyle \{/);
    expect(src).toMatch(/public let background: Color\?/);
    expect(src).toMatch(/public let focusRing: Color\?/);
    expect(src).toMatch(/public let paddingX: CGFloat/);
    expect(src).toMatch(/public let radius: CGFloat/);
    expect(src).toMatch(/public let fontSize: CGFloat/);
    expect(src).toMatch(/public let letterSpacing: CGFloat/);
  });

  it('emits nested Button enum with Variant, Size, State', () => {
    expect(src).toMatch(/public enum Button \{/);
    expect(src).toMatch(/public enum Variant \{ case primary, secondary, tertiary, destructive \}/);
    expect(src).toMatch(/public enum Size \{ case small, medium, large \}/);
    expect(src).toMatch(/public enum State \{ case `default`, hover, pressed, focus, disabled \}/);
  });

  it('emits Button.style(_ colors:, variant:, size:, state:) with switch cases', () => {
    expect(src).toMatch(/public static func style\(_ colors: SemanticColors, variant: Variant, size: Size, state: State\) -> ButtonStyle/);
    expect(src).toContain('background: colors.primaryDefault');
    expect(src).toContain('paddingX: SemanticSpacing.Padding.v20');
    expect(src).toContain('radius: SemanticShape.Radius.v4');
    expect(src).toContain('fontSize: SemanticTypography.labelL.fontSize');
    expect(src).toContain('letterSpacing: SemanticTypography.labelM.letterSpacing');
    expect(src).toContain('focusRing: nil');
  });

  it('matches the committed golden snapshot', async () => {
    await expect(src).toMatchFileSnapshot('../golden/components/Button.swift');
  });
});
