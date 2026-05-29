import { loadTokens, SET_META } from './load';
import { buildPrimitiveMap, resolveTreeAgainstPrimitives, flattenLeaves } from './resolve';
import type { ThemeTree, ThemeTrees, ThemeName, TokenTree } from './types';

export function buildThemeTrees(path: string): ThemeTrees {
  const { sets } = loadTokens(path);
  const primitiveMap = buildPrimitiveMap(sets);

  // Primitive layer is theme-independent; resolve each primitive set in place.
  const primitive: ThemeTree['primitive'] = {};
  for (const [name, tree] of Object.entries(sets)) {
    const meta = SET_META[name];
    if (meta?.layer !== 'primitive') continue;
    primitive[meta.category] = resolveTreeAgainstPrimitives(tree, primitiveMap);
  }

  const semanticFor = (theme: ThemeName): ThemeTree['semantic'] => {
    const semantic: ThemeTree['semantic'] = {};
    for (const [name, tree] of Object.entries(sets)) {
      const meta = SET_META[name];
      if (meta?.layer !== 'semantic') continue;
      if (meta.theme && meta.theme !== theme) continue; // drop the other theme's colors
      semantic[meta.category] = resolveTreeAgainstPrimitives(tree, primitiveMap);
    }
    return semantic;
  };

  return {
    light: { primitive, semantic: semanticFor('light') },
    dark: { primitive, semantic: semanticFor('dark') },
  };
}

/** Throw if any resolved leaf still contains a `{...}` reference. */
export function assertNoUnresolved(tree: ThemeTree): void {
  for (const layer of [tree.primitive, tree.semantic]) {
    for (const category of Object.values(layer)) {
      const leaves = flattenLeaves(category as TokenTree);
      for (const [path, leaf] of Object.entries(leaves)) {
        if (typeof leaf.value === 'string' && /\{[^}]+\}/.test(leaf.value)) {
          throw new Error(`Unresolved reference at ${path}: ${leaf.value}`);
        }
      }
    }
  }
}
