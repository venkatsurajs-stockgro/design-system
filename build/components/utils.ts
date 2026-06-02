import type { ResolvedSlot, StyleTree } from './types';

export function pascal(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Walk the tree and collect every distinct slot name seen across leaves, in
 *  first-encounter order. Set preserves insertion order. */
export function allSlots(tree: StyleTree, into: Set<string> = new Set()): Set<string> {
  if (Array.isArray(tree)) {
    for (const s of tree as ResolvedSlot[]) into.add(s.slot);
  } else {
    for (const v of Object.values(tree)) allSlots(v, into);
  }
  return into;
}

/** Collect the set of axis values seen at each depth. `out[i]` is the Set for
 *  axis index `i`; consumers should treat `out[i] ?? new Set()` as the empty default. */
export function axisValues(tree: StyleTree, depth: number, out: Set<string>[]): void {
  if (Array.isArray(tree)) return;
  out[depth] ??= new Set();
  for (const [key, child] of Object.entries(tree)) {
    out[depth].add(key);
    axisValues(child, depth + 1, out);
  }
}
