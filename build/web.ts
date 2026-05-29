import StyleDictionary from 'style-dictionary';
import type { DesignTokens } from 'style-dictionary/types';
import type { ValueTransform } from 'style-dictionary/types';
import type { ThemeTrees } from './types';

/** Merge the resolved trees into one SD input. Light vs dark differ only in
 * semantic colors, so only the dark colors get a separate namespace. */
export function toSdInput(trees: ThemeTrees): Record<string, unknown> {
  return {
    primitive: trees.light.primitive,
    semantic: trees.light.semantic,
    semanticDark: { colors: trees.dark.semantic.colors },
  };
}

/** Percent line-height (150) → unitless multiplier (1.5). */
export const webLineHeight: ValueTransform = {
  name: 'ds/web/line-height',
  type: 'value',
  transitive: true,
  filter: (token) => Array.isArray(token.path) && token.path.includes('line-height'),
  transform: (token) => {
    const v = (token as { $value?: unknown }).$value;
    return typeof v === 'number' ? v / 100 : v;
  },
};

let registered = false;
export function registerWebHooks(): void {
  if (registered) return;
  StyleDictionary.registerTransform(webLineHeight);
  registered = true;
}
