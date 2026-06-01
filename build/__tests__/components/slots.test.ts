import { describe, it, expect } from 'vitest';
import { slotCategory, SLOT_CATEGORY, AXIS_NAMES } from '../../components/slots';

describe('SLOT_CATEGORY', () => {
  it('covers every slot the Button sample uses', () => {
    const used = ['background', 'label', 'border', 'focusRing',
      'paddingX', 'paddingY', 'gap', 'radius',
      'fontSize', 'lineHeight', 'letterSpacing'];
    for (const s of used) expect(SLOT_CATEGORY[s]).toBeDefined();
  });
});

describe('slotCategory', () => {
  it('maps color slots', () => {
    expect(slotCategory('Button', 'background')).toBe('colors');
    expect(slotCategory('Button', 'focusRing')).toBe('colors');
  });
  it('maps spacing slots', () => {
    expect(slotCategory('Button', 'paddingX')).toBe('spacing');
    expect(slotCategory('Button', 'gap')).toBe('spacing');
  });
  it('maps shape slots', () => {
    expect(slotCategory('Button', 'radius')).toBe('shape');
  });
  it('maps typography slots', () => {
    expect(slotCategory('Button', 'fontSize')).toBe('typography');
    expect(slotCategory('Button', 'letterSpacing')).toBe('typography');
  });
  it('throws on an unknown slot, naming the component and slot', () => {
    expect(() => slotCategory('Button', 'shadowColor')).toThrow(
      "Unknown slot 'shadowColor' in 'Button' — add it to SLOT_CATEGORY",
    );
  });
});

describe('AXIS_NAMES', () => {
  it('defines Button axes as variant, size, state', () => {
    expect(AXIS_NAMES.button).toEqual(['variant', 'size', 'state']);
  });
});
