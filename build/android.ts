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

import type { Dictionary, TransformedToken } from 'style-dictionary/types';

export interface LeafView {
  path: string[];
  value: string | number;
  type: string;
}

export function leaves(dictionary: Dictionary): LeafView[] {
  return dictionary.allTokens.map((t: TransformedToken) => ({
    path: t.path,
    value: (t.$value ?? t.value) as string | number,
    type: (t.$type ?? t.type) as string,
  }));
}

function camel(s: string): string {
  return s
    .replace(/[-_\s]+(.)?/g, (_m, c: string | undefined) => (c ? c.toUpperCase() : ''))
    .replace(/^([A-Z])/, (m) => m.toLowerCase());
}

export function kotlinVal(s: string): string {
  const c = camel(s);
  return /^[0-9]/.test(c) ? `_${c}` : c;
}

export function kotlinObj(s: string): string {
  const v = kotlinVal(s).replace(/^_/, '');
  const pascal = v.charAt(0).toUpperCase() + v.slice(1);
  return /^[0-9]/.test(pascal) ? `_${pascal}` : pascal;
}

function spOrDp(value: number, suffix: 'sp' | 'dp'): string {
  return value < 0 ? `(${value}).${suffix}` : `${value}.${suffix}`;
}

export function composeNumber(l: LeafView): string {
  const p = l.path;
  const n = l.value as number;
  if (p.includes('line-height')) return `${n}f`; // multiplier
  if (p.includes('duration')) return `${n}`; // Int ms
  if (p.includes('opacity')) return `${n}f`;
  if (p.includes('z-index')) return `${n}`;
  // Matches both `font-weight` (Title/Label) and the `Body.Weight` group segment.
  if (p.some((s) => /weight/i.test(s))) return `FontWeight(${n})`;
  if (p.includes('font-size') || p.includes('letter-spacing')) return spOrDp(n, 'sp');
  return spOrDp(n, 'dp');
}

export function composeValue(l: LeafView): string {
  if (l.type === 'color') return String(l.value); // already a Color(...) literal
  if (l.type === 'text') return JSON.stringify(String(l.value));
  return composeNumber(l);
}
