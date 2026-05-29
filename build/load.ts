import { readFileSync } from 'node:fs';
import type { Layer, Category, ThemeName } from './types';

export interface SetMeta {
  layer: Layer;
  category: Category;
  theme?: ThemeName;
}

/** Static map of every token-set name to its layer/category/theme. */
export const SET_META: Record<string, SetMeta> = {
  'Primitive/Colors/Value': { layer: 'primitive', category: 'colors' },
  'Primitive/Typography/Value': { layer: 'primitive', category: 'typography' },
  'Primitive/Motion/Value': { layer: 'primitive', category: 'motion' },
  'Primitive/Spacing/Value': { layer: 'primitive', category: 'spacing' },
  'Primitive/Shape/Value': { layer: 'primitive', category: 'shape' },
  'Primitive/Effects/Value': { layer: 'primitive', category: 'effects' },
  'Semantic/Colors/Light': { layer: 'semantic', category: 'colors', theme: 'light' },
  'Semantic/Colors/Dark': { layer: 'semantic', category: 'colors', theme: 'dark' },
  'Semantic/Typography/Value': { layer: 'semantic', category: 'typography' },
  'Semantic/Motion/Value': { layer: 'semantic', category: 'motion' },
  'Semantic/Effects/Value': { layer: 'semantic', category: 'effects' },
  'Semantic/Shape/Value': { layer: 'semantic', category: 'shape' },
  'Semantic/Spacing/Value': { layer: 'semantic', category: 'spacing' },
};

export interface LoadedSets {
  order: string[];
  sets: Record<string, unknown>;
}

export function loadTokens(path: string): LoadedSets {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  const order =
    (raw['$metadata'] as { tokenSetOrder?: string[] } | undefined)?.tokenSetOrder ??
    Object.keys(raw).filter((k) => !k.startsWith('$'));

  const sets: Record<string, unknown> = {};
  for (const key of Object.keys(raw)) {
    if (key.startsWith('$')) continue;
    if (!SET_META[key]) throw new Error(`Unknown token set: ${key}`);
    sets[key] = raw[key];
  }
  return { order, sets };
}
