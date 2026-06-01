import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolveComponent, buildValidPaths } from '../../components/resolve';
import type { RawComponent, ResolvedSlot } from '../../components/types';

const valid = buildValidPaths();

describe('buildValidPaths', () => {
  it('includes the four slot categories', () => {
    for (const cat of ['colors', 'spacing', 'shape', 'typography'] as const) {
      expect(valid[cat]).toBeDefined();
    }
  });
  it('contains the references the Button sample uses', () => {
    expect(valid.colors.has('primary.default')).toBe(true);
    expect(valid.colors.has('error.bg.pressed')).toBe(true);
    expect(valid.spacing.has('padding.16')).toBe(true);
    expect(valid.shape.has('radius.4')).toBe(true);
    expect(valid.typography.has('Label.M.font-size')).toBe(true);
  });
});

describe('resolveComponent', () => {
  it('omits null slots from the resolved leaf', () => {
    const raw: RawComponent = {
      Button: { Primary: { Small: { Default: {
        background: 'primary/default', focusRing: null,
      } } } },
    };
    const model = resolveComponent(raw, valid);
    const leaf = (model.tree as any).Primary.Small.Default as ResolvedSlot[];
    expect(leaf.map((s) => s.slot)).toEqual(['background']);
  });

  it('flags color slots as themeDependent and non-color slots as not', () => {
    const raw: RawComponent = {
      Button: { Primary: { Small: { Default: {
        background: 'primary/default', paddingX: 'padding/16',
      } } } },
    };
    const model = resolveComponent(raw, valid);
    const leaf = (model.tree as any).Primary.Small.Default as ResolvedSlot[];
    expect(leaf.find((s) => s.slot === 'background')!.themeDependent).toBe(true);
    expect(leaf.find((s) => s.slot === 'paddingX')!.themeDependent).toBe(false);
  });

  it('throws on an unknown slot, naming the component', () => {
    const raw: RawComponent = {
      Button: { Primary: { Small: { Default: { shadowColor: 'primary/default' } } } },
    };
    expect(() => resolveComponent(raw, valid)).toThrow(
      /Unknown slot 'shadowColor' in 'Button'/,
    );
  });

  it('throws on an unresolved reference, naming the slot and ref', () => {
    const raw: RawComponent = {
      Button: { Primary: { Small: { Default: { background: 'primary/does-not-exist' } } } },
    };
    expect(() => resolveComponent(raw, valid)).toThrow(
      /Unresolved component reference: Button → background='primary\/does-not-exist'/,
    );
  });

  it('handles arbitrary nesting depth (component with no axes)', () => {
    const raw: RawComponent = { Label: { fontSize: 'Label/M/font-size' } };
    const model = resolveComponent(raw, valid);
    expect(model.name).toBe('Label');
    expect(model.axes).toEqual([]);
    expect((model.tree as ResolvedSlot[])[0].slot).toBe('fontSize');
  });

  it('throws when a component file has 0 or >1 top-level keys', () => {
    expect(() => resolveComponent({} as RawComponent, valid)).toThrow(/exactly one top-level key/);
    expect(() =>
      resolveComponent({ A: { x: null }, B: { y: null } } as any, valid),
    ).toThrow(/exactly one top-level key/);
  });

  it('resolves the real button.json end-to-end with the correct shape', () => {
    const raw = JSON.parse(readFileSync('tokens/components/button.json', 'utf8')) as RawComponent;
    const model = resolveComponent(raw, valid);
    expect(model.name).toBe('Button');
    expect(model.axes).toEqual(['variant', 'size', 'state']);
    // Spot-check: Primary/Medium/Default exists and has at least one resolved color slot.
    const leaf = (model.tree as any).Primary.Medium.Default as ResolvedSlot[];
    expect(leaf.length).toBeGreaterThan(0);
    const bg = leaf.find((s) => s.slot === 'background');
    expect(bg?.category).toBe('colors');
    expect(bg?.themeDependent).toBe(true);
  });

  it('throws when a value is a bare string where a branch is expected (malformed input)', () => {
    const raw = { Button: 'primary/default' } as unknown as RawComponent;
    expect(() => resolveComponent(raw, valid)).toThrow();
    // Specifically: should NOT throw the misleading "Unknown slot '0'" error.
    try { resolveComponent(raw, valid); } catch (e) {
      expect((e as Error).message).not.toMatch(/Unknown slot '0'/);
    }
  });

  it('throws on an empty slot dict but still accepts an all-null slot dict as valid (empty leaf)', () => {
    const empty = { Button: { Primary: { Small: { Default: {} } } } } as RawComponent;
    expect(() => resolveComponent(empty, valid)).toThrow(
      /Empty slot dict in 'Button' — every leaf must declare at least one slot/,
    );

    const allNull = { Button: { Primary: { Small: { Default: { background: null, focusRing: null } } } } } as RawComponent;
    const model = resolveComponent(allNull, valid);
    const leaf = (model.tree as any).Primary.Small.Default as ResolvedSlot[];
    expect(leaf).toEqual([]); // valid: null refs are omitted; the dict had slot keys, just all null
  });
});
