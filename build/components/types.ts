import type { Category } from '../types';

/** The four semantic categories component slots can target. */
export type SlotCategory = Extract<Category, 'colors' | 'spacing' | 'shape' | 'typography'>;

/** One resolved slot from a leaf — the unit the per-platform emitters consume. */
export interface ResolvedSlot {
  slot: string;            // e.g. 'background'
  category: SlotCategory;  // from SLOT_CATEGORY
  path: string[];          // semantic source path, e.g. ['primary','default']
  themeDependent: boolean; // true iff category === 'colors'
}

/**
 * Resolved tree: mirrors the JSON nesting verbatim (any depth).
 * A node is a LEAF (state's slots) when it's an array of ResolvedSlot;
 * else it's a `key → subtree` branch.
 */
export type StyleTree = { [key: string]: StyleTree } | ResolvedSlot[];

/** Platform-neutral component model emitters consume. */
export interface ComponentModel {
  name: string;     // 'Button'
  axes: string[];   // e.g. ['variant','size','state']; [] if unconfigured
  tree: StyleTree;
}

/** Raw input shape: arbitrary axis nesting, bottoming in a slot dict (string|null values). */
export type RawSlotDict = Record<string, string | null>;
export type RawNode = RawSlotDict | { [key: string]: RawNode };
export type RawComponent = { [name: string]: RawNode };
