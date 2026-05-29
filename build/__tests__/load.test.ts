import { describe, it, expect } from 'vitest';
import { loadTokens, SET_META } from '../load';

describe('loadTokens', () => {
  const loaded = loadTokens('tokens/source.json');

  it('returns the 13 token sets without the $ keys', () => {
    expect(Object.keys(loaded.sets)).toHaveLength(13);
    expect(Object.keys(loaded.sets).some(k => k.startsWith('$'))).toBe(false);
  });

  it('classifies a primitive color set', () => {
    expect(SET_META['Primitive/Colors/Value']).toEqual({
      layer: 'primitive', category: 'colors',
    });
  });

  it('classifies the light/dark semantic color sets with a theme', () => {
    expect(SET_META['Semantic/Colors/Light'].theme).toBe('light');
    expect(SET_META['Semantic/Colors/Dark'].theme).toBe('dark');
  });
});
