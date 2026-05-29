import { describe, it, expect } from 'vitest';
import { composeColor, composeLineHeight } from '../android';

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
