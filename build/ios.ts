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

function channel(hex2: string): number {
  return Math.round((parseInt(hex2, 16) / 255) * 1000) / 1000;
}

/** `#rrggbb` → `Color(red:green:blue:opacity:)` with 3-decimal channels. */
export const swiftColor: ValueTransform = {
  name: 'ds/swift/color',
  type: 'value',
  transitive: true,
  filter: (token) => (token.$type ?? token.type) === 'color',
  transform: (token) => {
    const raw = String((token as { $value?: unknown }).$value);
    // Guard: source is all 6-digit #rrggbb; fail loudly on anything else (e.g. 8-digit ARGB).
    if (!/^#[0-9a-fA-F]{6}$/.test(raw)) {
      throw new Error(`swiftColor expects a 6-digit #rrggbb hex, got: ${raw}`);
    }
    const hex = raw.slice(1);
    const r = channel(hex.slice(0, 2));
    const g = channel(hex.slice(2, 4));
    const b = channel(hex.slice(4, 6));
    return `Color(red: ${r}, green: ${g}, blue: ${b}, opacity: 1)`;
  },
};

/** Percent line-height (150) → unitless multiplier (1.5). */
export const swiftLineHeight: ValueTransform = {
  name: 'ds/swift/line-height',
  type: 'value',
  transitive: true,
  filter: (token) => Array.isArray(token.path) && token.path.includes('line-height'),
  transform: (token) => {
    const v = (token as { $value?: unknown }).$value;
    return typeof v === 'number' ? v / 100 : v;
  },
};

/** Duration ms (100) → seconds Double (0.1). */
export const swiftDuration: ValueTransform = {
  name: 'ds/swift/duration',
  type: 'value',
  transitive: true,
  filter: (token) => Array.isArray(token.path) && token.path.includes('duration'),
  transform: (token) => {
    const v = (token as { $value?: unknown }).$value;
    // Round to 3dp in case a source token ever stores sub-ms precision (e.g. 16.667ms → 0.017s).
    return typeof v === 'number' ? Math.round((v / 1000) * 1000) / 1000 : v;
  },
};

let registered = false;
export function registerIosHooks(): void {
  if (registered) return;
  StyleDictionary.registerTransform(swiftColor);
  StyleDictionary.registerTransform(swiftLineHeight);
  StyleDictionary.registerTransform(swiftDuration);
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

export function swiftLet(s: string): string {
  const c = camel(s);
  return /^[0-9]/.test(c) ? `v${c}` : c;
}

export function swiftType_(s: string): string {
  const v = camel(s);
  const p = v.charAt(0).toUpperCase() + v.slice(1);
  return /^[0-9]/.test(p) ? `_${p}` : p;
}

/** Decide the Swift annotation + value literal for a leaf. */
export function swiftLeaf(l: LeafView): { type: string | undefined; value: string } {
  if (l.type === 'color') return { type: undefined, value: String(l.value) }; // already a Color(...) literal
  if (l.type === 'text') return { type: undefined, value: JSON.stringify(String(l.value)) };
  const p = l.path;
  const n = String(l.value);
  if (p.includes('line-height') || p.includes('duration') || p.includes('opacity')) {
    return { type: 'Double', value: n };
  }
  // `/weight/i` matches both `font-weight` (Title/Label) and the `Body.Weight` group segment.
  if (p.includes('z-index') || p.some((s) => /weight/i.test(s))) return { type: 'Int', value: n };
  return { type: 'CGFloat', value: n }; // font-size, letter-spacing, spacing, radius, border, etc.
}
