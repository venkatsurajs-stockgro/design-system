import type { Leaf, TokenType } from './types';
import { SET_META } from './load';

const PURE_REF = /^\{([^}]+)\}$/;
const ANY_REF = /\{([^}]+)\}/g;

export function flattenLeaves(
  tree: unknown,
  prefix: string[] = [],
  out: Record<string, Leaf> = {},
): Record<string, Leaf> {
  if (!tree || typeof tree !== 'object') return out;
  for (const [key, value] of Object.entries(tree as Record<string, unknown>)) {
    if (key.startsWith('$')) continue;
    if (value && typeof value === 'object' && '$value' in (value as object)) {
      const leaf = value as { $value: string | number; $type: TokenType };
      out[[...prefix, key].join('.')] = { value: leaf.$value, type: leaf.$type };
    } else if (value && typeof value === 'object') {
      flattenLeaves(value, [...prefix, key], out);
    }
  }
  return out;
}

/** Resolve a single leaf's value using `lookup` for any `{...}` references. */
export function resolveLeaf(leaf: Leaf, lookup: (path: string) => Leaf): Leaf {
  if (typeof leaf.value !== 'string') return { ...leaf };
  const pure = leaf.value.match(PURE_REF);
  if (pure) {
    const target = lookup(pure[1]);
    return { value: target.value, type: leaf.type };
  }
  if (/\{[^}]+\}/.test(leaf.value)) {
    const replaced = leaf.value.replace(ANY_REF, (_m, p: string) =>
      String(lookup(p).value),
    );
    return { value: replaced, type: leaf.type };
  }
  return { ...leaf };
}

/** Build a fully-resolved flat map of every primitive token. */
export function buildPrimitiveMap(
  sets: Record<string, unknown>,
): Record<string, Leaf> {
  const raw: Record<string, Leaf> = {};
  for (const [name, tree] of Object.entries(sets)) {
    if (SET_META[name]?.layer !== 'primitive') continue;
    for (const [path, leaf] of Object.entries(flattenLeaves(tree))) {
      if (path in raw) throw new Error(`Duplicate primitive path: ${path}`);
      raw[path] = leaf;
    }
  }
  return resolveMap(raw);
}

/** Resolve every entry in a flat map, supporting intra-map references. */
function resolveMap(raw: Record<string, Leaf>): Record<string, Leaf> {
  const resolved: Record<string, Leaf> = {};
  const inProgress = new Set<string>();

  function resolvePath(path: string): Leaf {
    if (path in resolved) return resolved[path];
    if (!(path in raw)) throw new Error(`Unresolved reference: {${path}}`);
    if (inProgress.has(path)) throw new Error(`Circular reference at {${path}}`);
    inProgress.add(path);
    const out = resolveLeaf(raw[path], resolvePath);
    inProgress.delete(path);
    resolved[path] = out;
    return out;
  }

  for (const path of Object.keys(raw)) resolvePath(path);
  return resolved;
}
