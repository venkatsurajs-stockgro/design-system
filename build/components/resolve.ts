import { flattenLeaves } from '../resolve';
import { buildThemeTrees } from '../preprocess';
import type { TokenTree } from '../types';
import type {
  ComponentModel, RawComponent, RawNode, RawSlotDict,
  ResolvedSlot, SlotCategory, StyleTree,
} from './types';
import { AXIS_NAMES, slotCategory } from './slots';

export type ValidPaths = Record<SlotCategory, Set<string>>;

const SLOT_CATEGORIES: SlotCategory[] = ['colors', 'spacing', 'shape', 'typography'];

/**
 * For each category, flatten `light.semantic.<category>` into the set of
 * dot-joined leaf paths. Light vs dark differ only in color VALUES; the set
 * of valid PATHS is the same in either theme.
 */
export function buildValidPaths(): ValidPaths {
  const { light } = buildThemeTrees('tokens/source.json');
  const valid = {} as ValidPaths;
  for (const cat of SLOT_CATEGORIES) {
    const tree = light.semantic[cat] as TokenTree | undefined;
    valid[cat] = new Set(tree ? Object.keys(flattenLeaves(tree)) : []);
  }
  return valid;
}

function isSlotDict(node: RawNode): node is RawSlotDict {
  if (typeof node !== 'object' || node === null) return false;
  return Object.values(node).every((v) => v === null || typeof v === 'string');
}

function resolveSlots(component: string, dict: RawSlotDict, valid: ValidPaths): ResolvedSlot[] {
  if (Object.keys(dict).length === 0) {
    throw new Error(`Empty slot dict in '${component}' — every leaf must declare at least one slot`);
  }
  const out: ResolvedSlot[] = [];
  for (const [slot, ref] of Object.entries(dict)) {
    if (ref === null) continue;
    const category = slotCategory(component, slot);
    const path = ref.split('/');
    if (!valid[category].has(path.join('.'))) {
      throw new Error(
        `Unresolved component reference: ${component} → ${slot}='${ref}' (not in semantic ${category})`,
      );
    }
    out.push({ slot, category, path, themeDependent: category === 'colors' });
  }
  return out;
}

function walk(component: string, node: RawNode, valid: ValidPaths): StyleTree {
  if (isSlotDict(node)) return resolveSlots(component, node, valid);
  const out: { [key: string]: StyleTree } = {};
  for (const [key, value] of Object.entries(node)) {
    out[key] = walk(component, value as RawNode, valid);
  }
  return out;
}

export function resolveComponent(raw: RawComponent, valid: ValidPaths): ComponentModel {
  const names = Object.keys(raw);
  if (names.length !== 1) {
    throw new Error(
      `Component file must have exactly one top-level key; got: [${names.join(', ')}]`,
    );
  }
  const name = names[0];
  const axes = AXIS_NAMES[name.toLowerCase()] ?? [];
  const tree = walk(name, raw[name], valid);
  return { name, axes, tree };
}
