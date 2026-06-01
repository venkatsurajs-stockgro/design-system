import type { SlotCategory } from './types';

/**
 * Slot → semantic category map. Adding a new component is: drop its JSON
 * in `tokens/components/`, then add any new slots here (one line each).
 * Unmapped slots fail loudly during resolve.
 */
export const SLOT_CATEGORY: Record<string, SlotCategory> = {
  background: 'colors',
  label: 'colors',
  border: 'colors',
  focusRing: 'colors',
  paddingX: 'spacing',
  paddingY: 'spacing',
  gap: 'spacing',
  radius: 'shape',
  fontSize: 'typography',
  lineHeight: 'typography',
  letterSpacing: 'typography',
};

/**
 * Axis names per component (keyed by lowercase component name). The Figma
 * JSON has axis VALUES but not NAMES; this supplies them for native enums.
 */
export const AXIS_NAMES: Record<string, string[]> = {
  button: ['variant', 'size', 'state'],
};

export function slotCategory(component: string, slot: string): SlotCategory {
  const c = SLOT_CATEGORY[slot];
  if (!c) {
    throw new Error(`Unknown slot '${slot}' in '${component}' — add it to SLOT_CATEGORY`);
  }
  return c;
}
