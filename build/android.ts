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
  StyleDictionary.registerFormat(composeFormat);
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
  if (p.some((s) => /weight/i.test(s))) return `ComposeFontWeight(${n})`;
  if (p.includes('font-size') || p.includes('letter-spacing')) return spOrDp(n, 'sp');
  return spOrDp(n, 'dp');
}

export function composeValue(l: LeafView): string {
  if (l.type === 'color') return String(l.value); // already a Color(...) literal
  if (l.type === 'text') return JSON.stringify(String(l.value));
  return composeNumber(l);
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

/** Emit a nested group as Kotlin `object`s and `val`s. */
function emitObjectBody(node: Nested, depth: number): string {
  const pad = INDENT.repeat(depth);
  const out: string[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (isLeaf(value)) {
      out.push(`${pad}val ${kotlinVal(key)} = ${composeValue(value)}`);
    } else {
      out.push(`${pad}object ${kotlinObj(key)} {`);
      out.push(emitObjectBody(value, depth + 1));
      out.push(`${pad}}`);
    }
  }
  return out.join('\n');
}

/** Flatten semantic colors to `groupSub` field names, in a stable order. */
function colorFields(ls: LeafView[]): { field: string; value: string }[] {
  return ls.map((l) => ({
    field: camel(l.path.slice(2).join('-')), // after ['semantic'|'semanticDark', 'colors']
    value: String(l.value),
  }));
}

/** Find typography composite groups (those containing a font-size leaf). */
function typographyStyles(typography: Nested, prefix: string[] = []): { name: string; group: Nested }[] {
  const styles: { name: string; group: Nested }[] = [];
  for (const [key, value] of Object.entries(typography)) {
    if (isLeaf(value)) continue;
    const hasFontSize = Object.values(value).some((c) => isLeaf(c) && c.path.includes('font-size'));
    if (hasFontSize) {
      styles.push({ name: camel([...prefix, key].join('-')), group: value });
    } else {
      styles.push(...typographyStyles(value, [...prefix, key]));
    }
  }
  return styles;
}

function emitTextStyle(name: string, group: Nested): string {
  const get = (sub: string): LeafView | undefined => {
    const hit = group[sub];
    return hit && isLeaf(hit) ? hit : undefined;
  };
  const fontSize = get('font-size')?.value as number | undefined;
  const fontWeight = get('font-weight')?.value as number | undefined;
  const lhMultiplier = get('line-height')?.value as number | undefined; // already ÷100
  const letterSpacing = get('letter-spacing')?.value as number | undefined;
  // font-family is intentionally omitted: Compose needs a FontFamily resource
  // (bundled font), not a name string, so consumers supply their own family.
  const lines = [`${INDENT}val ${name} = TextStyle(`];
  if (fontSize !== undefined) lines.push(`${INDENT}${INDENT}fontSize = ${spOrDp(fontSize, 'sp')},`);
  if (fontWeight !== undefined) lines.push(`${INDENT}${INDENT}fontWeight = ComposeFontWeight(${fontWeight}),`);
  if (fontSize !== undefined && lhMultiplier !== undefined) {
    const lineHeight = Math.round(fontSize * lhMultiplier * 100) / 100;
    lines.push(`${INDENT}${INDENT}lineHeight = ${spOrDp(lineHeight, 'sp')},`);
  }
  if (letterSpacing !== undefined) lines.push(`${INDENT}${INDENT}letterSpacing = ${spOrDp(letterSpacing, 'sp')},`);
  lines.push(`${INDENT})`);
  return lines.join('\n');
}

const HEADER =
  '// AUTO-GENERATED by build/android.ts — do not edit.\n' +
  '@file:Suppress("unused", "MagicNumber", "MemberVisibilityCanBePrivate")\n\n' +
  'package com.stockgro.design.tokens\n\n' +
  'import androidx.compose.foundation.isSystemInDarkTheme\n' +
  'import androidx.compose.runtime.Composable\n' +
  'import androidx.compose.runtime.CompositionLocalProvider\n' +
  'import androidx.compose.runtime.staticCompositionLocalOf\n' +
  'import androidx.compose.ui.graphics.Color\n' +
  'import androidx.compose.ui.text.TextStyle\n' +
  'import androidx.compose.ui.text.font.FontWeight as ComposeFontWeight\n' +
  'import androidx.compose.ui.unit.dp\n' +
  'import androidx.compose.ui.unit.sp\n';

export const composeFormat = {
  name: 'ds/compose',
  format: ({ dictionary }: { dictionary: Dictionary }): string => {
    const all = leaves(dictionary);
    const primitives = nest(all.filter((l) => l.path[0] === 'primitive'), 1);
    const semantic = nest(all.filter((l) => l.path[0] === 'semantic'), 1);
    const lightColorLeaves = all.filter((l) => l.path[0] === 'semantic' && l.path[1] === 'colors');
    const darkColorLeaves = all.filter((l) => l.path[0] === 'semanticDark' && l.path[1] === 'colors');

    const fields = colorFields(lightColorLeaves);
    const darkByField = new Map(colorFields(darkColorLeaves).map((f) => [f.field, f.value]));

    const dataClass =
      'data class SemanticColors(\n' +
      fields.map((f) => `${INDENT}val ${f.field}: Color,`).join('\n') +
      '\n)';
    const lightFactory =
      'fun lightColors(): SemanticColors = SemanticColors(\n' +
      fields.map((f) => `${INDENT}${f.field} = ${f.value},`).join('\n') +
      '\n)';
    const darkFactory =
      'fun darkColors(): SemanticColors = SemanticColors(\n' +
      fields.map((f) => `${INDENT}${f.field} = ${darkByField.get(f.field) ?? f.value},`).join('\n') +
      '\n)';

    const theme =
      'val LocalSemanticColors = staticCompositionLocalOf { lightColors() }\n\n' +
      '@Composable\n' +
      'fun StockGroTheme(\n' +
      `${INDENT}darkTheme: Boolean = isSystemInDarkTheme(),\n` +
      `${INDENT}content: @Composable () -> Unit,\n` +
      ') {\n' +
      `${INDENT}val colors = if (darkTheme) darkColors() else lightColors()\n` +
      `${INDENT}CompositionLocalProvider(LocalSemanticColors provides colors, content = content)\n` +
      '}';

    // Top-level semantic objects are `Semantic*`-prefixed: a bare `Shape` would clash
    // with Compose's `Shape` type in consumer files (and keeps parity with the iOS package).
    const spacing = semantic.spacing ? `object SemanticSpacing {\n${emitObjectBody(semantic.spacing as Nested, 1)}\n}` : '';
    const shape = semantic.shape ? `object SemanticShape {\n${emitObjectBody(semantic.shape as Nested, 1)}\n}` : '';
    const typographyGroup = (semantic.typography as Nested) ?? {};
    const styles = typographyStyles(typographyGroup);
    const typography =
      'object SemanticTypography {\n' + styles.map((s) => emitTextStyle(s.name, s.group)).join('\n') + '\n}';

    return [
      HEADER,
      `object Primitives {\n${emitObjectBody(primitives, 1)}\n}`,
      dataClass,
      lightFactory,
      darkFactory,
      theme,
      spacing,
      shape,
      typography,
    ]
      .filter(Boolean)
      .join('\n\n') + '\n';
  },
};

export async function buildAndroid(): Promise<void> {
  registerAndroidHooks();
  const trees = buildThemeTrees('tokens/source.json');
  const sd = new StyleDictionary({
    tokens: toSdInput(trees) as unknown as DesignTokens,
    usesDtcg: true,
    log: { verbosity: 'silent' },
    platforms: {
      compose: {
        transforms: ['ds/compose/color', 'ds/compose/line-height'],
        buildPath: 'packages/android/src/main/kotlin/com/stockgro/design/tokens/',
        files: [{ destination: 'Tokens.kt', format: 'ds/compose' }],
      },
    },
  });
  await sd.buildAllPlatforms();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  buildAndroid()
    .then(() => console.log('Built Android tokens.'))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
