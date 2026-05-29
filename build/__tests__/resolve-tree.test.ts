import { describe, it, expect } from 'vitest';
import { buildPrimitiveMap, resolveTreeAgainstPrimitives } from '../resolve';
import { loadTokens } from '../load';

const { sets } = loadTokens('tokens/source.json');
const primitiveMap = buildPrimitiveMap(sets);

describe('resolveTreeAgainstPrimitives', () => {
  it('resolves the colliding font-family.primary to the primitive (not circular)', () => {
    const tree = sets['Semantic/Typography/Value'] as Record<string, unknown>;
    const resolved = resolveTreeAgainstPrimitives(tree, primitiveMap) as any;
    expect(resolved['font-family'].primary.$value).toBe('Inter');
  });

  it('resolves a semantic color to a concrete hex matching its primitive', () => {
    const tree = sets['Semantic/Colors/Light'] as Record<string, unknown>;
    const resolved = resolveTreeAgainstPrimitives(tree, primitiveMap) as any;
    expect(resolved.primary.default.$value).toBe(primitiveMap['App.Indigo.600'].value);
  });

  it('throws if a reference targets something not in the primitive map', () => {
    const tree = { x: { $value: '{not.a.primitive}', $type: 'number' } };
    expect(() => resolveTreeAgainstPrimitives(tree, primitiveMap)).toThrow(
      /not a primitive/,
    );
  });
});
