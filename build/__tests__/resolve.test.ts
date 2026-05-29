import { describe, it, expect } from 'vitest';
import { flattenLeaves, buildPrimitiveMap } from '../resolve';
import { loadTokens } from '../load';

const { sets } = loadTokens('tokens/source.json');

describe('flattenLeaves', () => {
  it('flattens a nested tree to dotted paths, ignoring $ keys', () => {
    const tree = {
      App: { Indigo: { '600': { $value: '#5a3df0', $type: 'color' } } },
    };
    expect(flattenLeaves(tree)).toEqual({
      'App.Indigo.600': { value: '#5a3df0', type: 'color' },
    });
  });
});

describe('buildPrimitiveMap', () => {
  const map = buildPrimitiveMap(sets);

  it('resolves a literal primitive', () => {
    expect(map['font-size.base']).toEqual({ value: 16, type: 'number' });
  });

  it('contains primitive colors as concrete hex', () => {
    expect(typeof map['App.Indigo.600'].value).toBe('string');
    expect(String(map['App.Indigo.600'].value)).toMatch(/^#/);
  });

  it('resolves radius.full primitive to 9999', () => {
    expect(map['radius.full'].value).toBe(9999);
  });

  it('throws on a duplicate primitive path', () => {
    const dup = {
      'Primitive/Colors/Value': { A: { $value: '#000', $type: 'color' } },
      'Primitive/Shape/Value': { A: { $value: '#fff', $type: 'color' } },
    };
    expect(() => buildPrimitiveMap(dup)).toThrow(/Duplicate primitive path: A/);
  });
});
