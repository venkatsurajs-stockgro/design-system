import { describe, it, expect } from 'vitest';
import { webRef, androidRef, iosRef } from '../../components/refs';

describe('webRef → var(--ds-…)', () => {
  it('colors', () => {
    expect(webRef('colors', ['primary', 'default']))
      .toBe('var(--ds-semantic-colors-primary-default)');
    expect(webRef('colors', ['error', 'bg', 'pressed']))
      .toBe('var(--ds-semantic-colors-error-bg-pressed)');
  });
  it('spacing', () => {
    expect(webRef('spacing', ['padding', '16']))
      .toBe('var(--ds-semantic-spacing-padding-16)');
  });
  it('shape', () => {
    expect(webRef('shape', ['radius', '4']))
      .toBe('var(--ds-semantic-shape-radius-4)');
  });
  it('typography', () => {
    expect(webRef('typography', ['Label', 'M', 'font-size']))
      .toBe('var(--ds-semantic-typography-label-m-font-size)');
    expect(webRef('typography', ['Label', 'L', 'letter-spacing']))
      .toBe('var(--ds-semantic-typography-label-l-letter-spacing)');
  });
});

describe('androidRef', () => {
  it('colors come from the in-scope `colors` value (LocalSemanticColors.current)', () => {
    expect(androidRef('colors', ['primary', 'default'])).toBe('colors.primaryDefault');
    expect(androidRef('colors', ['error', 'bg', 'pressed'])).toBe('colors.errorBgPressed');
  });
  it('spacing nests through PascalCase containers, leaf is kotlinVal', () => {
    expect(androidRef('spacing', ['padding', '16'])).toBe('SemanticSpacing.Padding._16');
    expect(androidRef('spacing', ['margin', '6'])).toBe('SemanticSpacing.Margin._6');
  });
  it('shape nests like spacing', () => {
    expect(androidRef('shape', ['radius', '4'])).toBe('SemanticShape.Radius._4');
  });
  it('typography references SemanticTypography.<scale>.<field>', () => {
    expect(androidRef('typography', ['Label', 'M', 'font-size']))
      .toBe('SemanticTypography.labelM.fontSize');
    expect(androidRef('typography', ['Label', 'L', 'letter-spacing']))
      .toBe('SemanticTypography.labelL.letterSpacing');
  });
});

describe('iosRef', () => {
  it('colors come from the `colors: SemanticColors` parameter', () => {
    expect(iosRef('colors', ['primary', 'default'])).toBe('colors.primaryDefault');
    expect(iosRef('colors', ['error', 'bg', 'pressed'])).toBe('colors.errorBgPressed');
  });
  it('spacing nests through PascalCase enums, leaf is swiftLet', () => {
    expect(iosRef('spacing', ['padding', '16'])).toBe('SemanticSpacing.Padding.v16');
    expect(iosRef('spacing', ['margin', '6'])).toBe('SemanticSpacing.Margin.v6');
  });
  it('shape nests like spacing', () => {
    expect(iosRef('shape', ['radius', '4'])).toBe('SemanticShape.Radius.v4');
  });
  it('typography references SemanticTypography.<scale>.<field>', () => {
    expect(iosRef('typography', ['Label', 'M', 'font-size']))
      .toBe('SemanticTypography.labelM.fontSize');
    expect(iosRef('typography', ['Label', 'L', 'letter-spacing']))
      .toBe('SemanticTypography.labelL.letterSpacing');
  });
});
