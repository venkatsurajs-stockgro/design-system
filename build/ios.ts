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
  StyleDictionary.registerFormat(swiftFormat);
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

export function camel(s: string): string {
  return s
    .replace(/[-_\s]+(.)?/g, (_m, c: string | undefined) => (c ? c.toUpperCase() : ''))
    .replace(/^([A-Z])/, (m) => m.toLowerCase());
}

const SWIFT_KEYWORDS = new Set([
  'default', 'class', 'struct', 'enum', 'protocol', 'extension', 'func', 'let', 'var',
  'if', 'else', 'switch', 'case', 'for', 'in', 'while', 'return', 'self', 'Self',
  'true', 'false', 'nil', 'import', 'public', 'private', 'internal', 'static', 'init',
  'deinit', 'subscript', 'operator', 'typealias', 'associatedtype', 'where', 'guard',
  'defer', 'do', 'catch', 'throw', 'throws', 'rethrows', 'as', 'is', 'super', 'Any',
  'inout', 'repeat', 'fallthrough', 'break', 'continue', 'some', 'any', 'await', 'async', 'actor',
]);

export function swiftLet(s: string): string {
  const c = camel(s);
  const name = /^[0-9]/.test(c) ? `v${c}` : c;
  // Backtick-escape Swift reserved words (e.g. the `border.default` token → `default`).
  return SWIFT_KEYWORDS.has(name) ? `\`${name}\`` : name;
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

import { fileURLToPath } from 'node:url';
import { buildThemeTrees } from './preprocess';

type Nested = { [key: string]: Nested | LeafView };

function isLeaf(node: Nested | LeafView): node is LeafView {
  return 'type' in node && 'path' in node;
}

function nest(ls: LeafView[], strip: number): Nested {
  const root: Nested = {};
  for (const l of ls) {
    const segs = l.path.slice(strip);
    let cur = root;
    for (let i = 0; i < segs.length - 1; i++) {
      cur[segs[i]] ??= {};
      cur = cur[segs[i]] as Nested;
    }
    cur[segs[segs.length - 1]] = l;
  }
  return root;
}

const INDENT = '    ';

function emitLet(name: string, l: LeafView, depth: number): string {
  const { type, value } = swiftLeaf(l);
  const annotation = type ? `: ${type}` : '';
  return `${INDENT.repeat(depth)}public static let ${swiftLet(name)}${annotation} = ${value}`;
}

/** Emit a nested group as Swift namespacing `enum`s and `static let`s. */
function emitEnumBody(node: Nested, depth: number): string {
  const pad = INDENT.repeat(depth);
  const out: string[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (isLeaf(value)) {
      out.push(emitLet(key, value, depth));
    } else {
      out.push(`${pad}public enum ${swiftType_(key)} {`);
      out.push(emitEnumBody(value, depth + 1));
      out.push(`${pad}}`);
    }
  }
  return out.join('\n');
}

function colorFields(ls: LeafView[]): { field: string; value: string }[] {
  return ls.map((l) => ({ field: camel(l.path.slice(2).join('-')), value: String(l.value) }));
}

function typographyStyles(typography: Nested, prefix: string[] = []): { name: string; group: Nested }[] {
  const styles: { name: string; group: Nested }[] = [];
  for (const [key, value] of Object.entries(typography)) {
    if (isLeaf(value)) continue;
    const hasFontSize = Object.values(value).some((c) => isLeaf(c) && c.path.includes('font-size'));
    if (hasFontSize) styles.push({ name: camel([...prefix, key].join('-')), group: value });
    else styles.push(...typographyStyles(value, [...prefix, key]));
  }
  return styles;
}

/** Map a numeric font weight (100–900) to a SwiftUI Font.Weight case. */
function swiftFontWeight(n: number): string {
  const map: Record<number, string> = {
    100: '.ultraLight', 200: '.thin', 300: '.light', 400: '.regular',
    500: '.medium', 600: '.semibold', 700: '.bold', 800: '.heavy', 900: '.black',
  };
  return map[n] ?? '.regular';
}

function emitTypographyStyle(name: string, group: Nested): string {
  const get = (sub: string): LeafView | undefined => {
    const hit = group[sub];
    return hit && isLeaf(hit) ? hit : undefined;
  };
  const family = String(get('font-family')?.value ?? 'Inter');
  const fontSize = get('font-size')?.value as number | undefined;
  const fontWeight = get('font-weight')?.value as number | undefined;
  const lhMultiplier = get('line-height')?.value as number | undefined; // already ÷100
  const letterSpacing = (get('letter-spacing')?.value as number | undefined) ?? 0;
  if (fontSize === undefined) return '';
  const weight = fontWeight !== undefined ? `.weight(${swiftFontWeight(fontWeight)})` : '';
  const lh = lhMultiplier ?? 1;
  const lineSpacing = Math.round(fontSize * (lh - 1) * 1000) / 1000;
  return (
    `${INDENT}public static let ${swiftLet(name)} = TypographyStyle(\n` +
    `${INDENT}${INDENT}font: Font.custom("${family}", size: ${fontSize})${weight},\n` +
    `${INDENT}${INDENT}fontSize: ${fontSize},\n` +
    `${INDENT}${INDENT}lineHeight: ${lh},\n` +
    `${INDENT}${INDENT}letterSpacing: ${letterSpacing},\n` +
    `${INDENT}${INDENT}lineSpacing: ${lineSpacing})`
  );
}

const HEADER =
  '// AUTO-GENERATED by build/ios.ts — do not edit.\n' +
  'import SwiftUI\n';

export const swiftFormat = {
  name: 'ds/swift',
  format: ({ dictionary }: { dictionary: Dictionary }): string => {
    const all = leaves(dictionary);
    const primitives = nest(all.filter((l) => l.path[0] === 'primitive'), 1);
    const semantic = nest(all.filter((l) => l.path[0] === 'semantic'), 1);
    const lightColorLeaves = all.filter((l) => l.path[0] === 'semantic' && l.path[1] === 'colors');
    const darkColorLeaves = all.filter((l) => l.path[0] === 'semanticDark' && l.path[1] === 'colors');

    const fields = colorFields(lightColorLeaves);
    const darkByField = new Map(colorFields(darkColorLeaves).map((f) => [f.field, f.value]));

    const struct =
      'public struct SemanticColors {\n' +
      fields.map((f) => `${INDENT}public let ${f.field}: Color`).join('\n') +
      '\n\n' +
      `${INDENT}public static let light = SemanticColors(\n` +
      fields.map((f) => `${INDENT}${INDENT}${f.field}: ${f.value}`).join(',\n') +
      `\n${INDENT})\n\n` +
      `${INDENT}public static let dark = SemanticColors(\n` +
      fields.map((f) => `${INDENT}${INDENT}${f.field}: ${darkByField.get(f.field) ?? f.value}`).join(',\n') +
      `\n${INDENT})\n` +
      '}';

    const theme =
      'private struct SemanticColorsKey: EnvironmentKey {\n' +
      `${INDENT}static let defaultValue = SemanticColors.light\n` +
      '}\n\n' +
      'public extension EnvironmentValues {\n' +
      `${INDENT}var stockGroColors: SemanticColors {\n` +
      `${INDENT}${INDENT}get { self[SemanticColorsKey.self] }\n` +
      `${INDENT}${INDENT}set { self[SemanticColorsKey.self] = newValue }\n` +
      `${INDENT}}\n` +
      '}\n\n' +
      'public extension View {\n' +
      `${INDENT}func stockGroTheme(_ colors: SemanticColors) -> some View {\n` +
      `${INDENT}${INDENT}environment(\\.stockGroColors, colors)\n` +
      `${INDENT}}\n` +
      '}';

    const spacing = semantic.spacing
      ? `public enum SemanticSpacing {\n${emitEnumBody(semantic.spacing as Nested, 1)}\n}`
      : '';
    const shape = semantic.shape ? `public enum SemanticShape {\n${emitEnumBody(semantic.shape as Nested, 1)}\n}` : '';
    const styles = typographyStyles((semantic.typography as Nested) ?? {});
    const typographyStyleStruct =
      'public struct TypographyStyle {\n' +
      `${INDENT}public let font: Font\n` +
      `${INDENT}public let fontSize: CGFloat\n` +
      `${INDENT}public let lineHeight: CGFloat\n` +
      `${INDENT}public let letterSpacing: CGFloat\n` +
      `${INDENT}public let lineSpacing: CGFloat\n` +
      '}';
    const typography =
      'public enum SemanticTypography {\n' +
      styles.map((s) => emitTypographyStyle(s.name, s.group)).join('\n') +
      '\n}';

    return [
      HEADER,
      `public enum Primitives {\n${emitEnumBody(primitives, 1)}\n}`,
      struct,
      theme,
      spacing,
      shape,
      typographyStyleStruct,
      typography,
    ]
      .filter(Boolean)
      .join('\n\n') + '\n';
  },
};

export async function buildIos(): Promise<void> {
  registerIosHooks();
  const trees = buildThemeTrees('tokens/source.json');
  const sd = new StyleDictionary({
    tokens: toSdInput(trees) as unknown as DesignTokens,
    usesDtcg: true,
    log: { verbosity: 'silent' },
    platforms: {
      swift: {
        transforms: ['ds/swift/color', 'ds/swift/line-height', 'ds/swift/duration'],
        buildPath: 'packages/ios/Sources/DesignTokens/',
        files: [{ destination: 'DesignTokens.swift', format: 'ds/swift' }],
      },
    },
  });
  await sd.buildAllPlatforms();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  buildIos()
    .then(() => console.log('Built iOS tokens.'))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
