import StyleDictionary from 'style-dictionary';
import type { DesignTokens, ValueTransform } from 'style-dictionary/types';
import type { ThemeTrees } from './types';

export function toSdInput(trees: ThemeTrees): Record<string, unknown> {
  return {
    primitive: trees.light.primitive,
    semantic: trees.light.semantic,
    semanticDark: { colors: trees.dark.semantic.colors },
  };
}

/** `#rrggbb` → `Color(0xFFRRGGBB)` (no alpha in the source). */
export const composeColor: ValueTransform = {
  name: 'ds/compose/color',
  type: 'value',
  transitive: true,
  filter: (token) => (token.$type ?? token.type) === 'color',
  transform: (token) => {
    const raw = String((token as { $value?: unknown }).$value);
    if (!/^#[0-9a-fA-F]{6}$/.test(raw)) {
      throw new Error(`composeColor expects a 6-digit #rrggbb hex, got: ${raw}`);
    }
    return `Color(0xFF${raw.slice(1).toUpperCase()})`;
  },
};

/** Percent line-height (150) → unitless multiplier (1.5). */
export const composeLineHeight: ValueTransform = {
  name: 'ds/compose/line-height',
  type: 'value',
  transitive: true,
  filter: (token) => Array.isArray(token.path) && token.path.includes('line-height'),
  transform: (token) => {
    const v = (token as { $value?: unknown }).$value;
    return typeof v === 'number' ? v / 100 : v;
  },
};

let registered = false;
export function registerAndroidHooks(): void {
  if (registered) return;
  StyleDictionary.registerTransform(composeColor);
  StyleDictionary.registerTransform(composeLineHeight);
  registered = true;
}
