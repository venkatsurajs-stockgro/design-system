import { describe, it, expect } from 'vitest';
import { pascal, allSlots, axisValues } from '../../components/utils';
import type { ResolvedSlot, StyleTree } from '../../components/types';

const slot = (name: string): ResolvedSlot => ({ slot: name, category: 'colors', path: [name], themeDependent: true });

describe('pascal', () => {
  it('uppercases the first character', () => {
    expect(pascal('variant')).toBe('Variant');
    expect(pascal('s')).toBe('S');
  });
  it('leaves an already-pascal string unchanged', () => {
    expect(pascal('Variant')).toBe('Variant');
  });
});

describe('allSlots', () => {
  it('collects slot names from a flat leaf', () => {
    const leaf: StyleTree = [slot('background'), slot('label')];
    expect(Array.from(allSlots(leaf))).toEqual(['background', 'label']);
  });
  it('walks nested branches in first-encounter order', () => {
    const tree: StyleTree = {
      Primary: { Default: [slot('background'), slot('label')] },
      Secondary: { Default: [slot('border'), slot('background')] },
    };
    expect(Array.from(allSlots(tree))).toEqual(['background', 'label', 'border']);
  });
});

describe('axisValues', () => {
  it('collects values per depth', () => {
    const tree: StyleTree = {
      Primary: { Small: [slot('x')], Medium: [slot('x')] },
      Secondary: { Small: [slot('x')] },
    };
    const out: Set<string>[] = [];
    axisValues(tree, 0, out);
    expect(Array.from(out[0])).toEqual(['Primary', 'Secondary']);
    expect(Array.from(out[1])).toEqual(['Small', 'Medium']);
  });
  it('does nothing on a leaf array', () => {
    const out: Set<string>[] = [];
    axisValues([slot('x')], 0, out);
    expect(out).toEqual([]);
  });
});
