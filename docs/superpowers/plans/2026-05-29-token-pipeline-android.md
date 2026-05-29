# Token Pipeline — Android / Jetpack Compose Generator (Plan 3 of 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate the `com.stockgro.design.tokens` Jetpack Compose token library — a `Primitives` object, a `SemanticColors` data class with `lightColors()`/`darkColors()` factories, a `LocalSemanticColors` CompositionLocal + `StockGroTheme {}` composable, and `SemanticSpacing`/`SemanticShape`/`SemanticTypography` objects (typography → `TextStyle`) — into a Maven-publishable Gradle module, from the core's `buildThemeTrees()`.

**Architecture:** Identical engine strategy to the Web plan. Plain Style Dictionary v4 + **our own** custom transforms/formats (no `sd-transforms` — values are pre-resolved). One merged SD input per build: `{ primitive, semantic (light), semanticDark: { colors } }`, `usesDtcg: true`. The custom `ds/compose` format reconstructs nested structures from `dictionary.allTokens` by `path` and emits a single Kotlin file. Two dedicated value transforms handle the non-obvious conversions: color hex → `Color(0xFFRRGGBB)` and percent line-height → unitless multiplier. Units (`.dp` / `.sp` / `Int` ms / `Float` / `FontWeight`) are chosen by **category in the path**.

**Tech Stack:** Node.js, TypeScript, `tsx`, Vitest (golden snapshots), Style Dictionary v4.4. Kotlin/Gradle for the published artifact.

**Depends on:** Plan 1 (core). Independent of Plans 2 (Web) and 4 (iOS).

**Compilation caveat (spec §7):** No Kotlin/Gradle toolchain is available in this environment. This plan scaffolds a buildable module and verifies the generator with **golden snapshots + structural assertions on the generated Kotlin text**. It does **not** claim a `gradle build` passed — that is an explicit, documented limitation, not a silent skip.

**Verified model facts:** colors are 6-digit `#rrggbb` (no alpha) ⇒ `Color(0xFF` + upper-hex + `)`. Line-heights are percent (100–200). Durations are ms. Letter-spacing includes negatives (−2 … 10). Font-weights 100–900. Only font-family is `"Inter"`. Typography composites (`Body.*`, `Title.*`, `Label.*`) carry `font-family`/`font-size`/`line-height`/`letter-spacing` (no weight).

---

## File Structure

| File | Responsibility |
|---|---|
| `packages/android/build.gradle.kts` | Compose library module, namespace `com.stockgro.design.tokens`, Maven-publish stub |
| `build/android.ts` | The whole Compose generator: SD-input merge, leaf collection, Kotlin naming, `ds/compose/color` + `ds/compose/line-height` transforms, the `ds/compose` format, `buildAndroid()`, CLI guard |
| `packages/android/src/main/kotlin/com/stockgro/design/tokens/Tokens.kt` | GENERATED Kotlin |
| `build/__tests__/android.test.ts` | Build + structural assertions + golden snapshot |
| `build/__tests__/golden/Tokens.kt` | Committed golden snapshot |

---

## Task 1: Scaffold the Android module

**Files:**
- Create: `packages/android/build.gradle.kts`

- [ ] **Step 1: Create `packages/android/build.gradle.kts`**

```kotlin
// Buildable Compose library module for the design tokens.
// NOTE: not compiled in the generator's CI environment (no Gradle/Kotlin toolchain).
plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
    id("maven-publish")
}

android {
    namespace = "com.stockgro.design.tokens"
    compileSdk = 34
    defaultConfig {
        minSdk = 24
    }
    buildFeatures {
        compose = true
    }
    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.14"
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.compose.ui:ui:1.6.8")
    implementation("androidx.compose.runtime:runtime:1.6.8")
    implementation("androidx.compose.foundation:foundation:1.6.8")
}

// Publishing config is stubbed; wiring credentials/repository is a follow-up (spec §8).
publishing {
    publications {
        create<MavenPublication>("release") {
            groupId = "com.stockgro.design"
            artifactId = "tokens"
            version = "1.0.0"
            afterEvaluate { from(components["release"]) }
        }
    }
}
```

- [ ] **Step 2: Commit**

```bash
git add packages/android/build.gradle.kts
git commit -m "chore: scaffold com.stockgro.design.tokens Compose module"
```

---

## Task 2: Compose transforms (color + line-height)

**Files:**
- Create: `build/android.ts` (first portion)
- Test: `build/__tests__/android.test.ts` (first portion)

- [ ] **Step 1: Write the failing test**

`build/__tests__/android.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { composeColor, composeLineHeight } from '../android';

describe('composeColor transform', () => {
  it('turns a hex string into a Compose Color literal', () => {
    expect(composeColor.transform({ $value: '#411edd' } as any, {} as any, {} as any)).toBe('Color(0xFF411EDD)');
  });
  it('matches only color tokens', () => {
    expect(composeColor.filter!({ $type: 'color', path: ['primitive', 'colors', 'App'] } as any, {} as any)).toBe(true);
    expect(composeColor.filter!({ $type: 'number', path: ['primitive', 'spacing'] } as any, {} as any)).toBe(false);
  });
});

describe('composeLineHeight transform', () => {
  it('converts percent to a multiplier', () => {
    expect(composeLineHeight.transform({ $value: 150 } as any, {} as any, {} as any)).toBe(1.5);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run build/__tests__/android.test.ts`
Expected: FAIL — cannot find module `../android`.

- [ ] **Step 3: Implement the first portion of `build/android.ts`**

```ts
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
    const hex = String((token as { $value?: unknown }).$value).replace('#', '').toUpperCase();
    return `Color(0xFF${hex})`;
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
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run build/__tests__/android.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add build/android.ts build/__tests__/android.test.ts
git commit -m "feat(android): add Compose color and line-height transforms"
```

---

## Task 3: Kotlin naming + value helpers

**Files:**
- Modify: `build/android.ts` (add leaf collection, naming, value formatting)
- Modify: `build/__tests__/android.test.ts` (add helper tests)

- [ ] **Step 1: Add the failing helper tests**

Append to `build/__tests__/android.test.ts`:
```ts
import { kotlinObj, kotlinVal, composeNumber } from '../android';

describe('kotlin naming', () => {
  it('PascalCases object names and camelCases val names', () => {
    expect(kotlinObj('font-size')).toBe('FontSize');
    expect(kotlinObj('App')).toBe('App');
    expect(kotlinVal('line-height')).toBe('lineHeight');
  });
  it('prefixes digit-leading identifiers with underscore', () => {
    expect(kotlinVal('600')).toBe('_600');
    expect(kotlinObj('2xl')).toBe('_2xl');
  });
});

describe('composeNumber', () => {
  const num = (value: number, path: string[]) => composeNumber({ value, type: 'number', path });
  it('uses .dp for spacing and .sp for font-size/letter-spacing', () => {
    expect(num(4, ['primitive', 'spacing', 'spacing', 's1'])).toBe('4.dp');
    expect(num(16, ['primitive', 'typography', 'font-size', 'base'])).toBe('16.sp');
    expect(num(-0.5, ['primitive', 'typography', 'letter-spacing', 'tight'])).toBe('(-0.5).sp');
  });
  it('uses Int ms for duration, Float for opacity, FontWeight for weight', () => {
    expect(num(100, ['primitive', 'motion', 'duration', 'fast'])).toBe('100');
    expect(num(0.05, ['primitive', 'effects', 'opacity', 'o5'])).toBe('0.05f');
    expect(num(700, ['primitive', 'typography', 'font-weight', 'bold'])).toBe('ComposeFontWeight(700)');
    // The `Body.Weight` group uses a `Weight` path segment, not `font-weight`.
    expect(num(400, ['semantic', 'typography', 'Body', 'Weight', 'Regular'])).toBe('ComposeFontWeight(400)');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run build/__tests__/android.test.ts`
Expected: FAIL — `kotlinObj` / `kotlinVal` / `composeNumber` not exported.

- [ ] **Step 3: Add helpers to `build/android.ts`**

Append to `build/android.ts`:
```ts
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
  // ComposeFontWeight is the aliased import (see HEADER) — a bare `FontWeight` would
  // resolve to the enclosing `object FontWeight` (the primitive group), not the class.
  if (p.some((s) => /weight/i.test(s))) return `ComposeFontWeight(${n})`;
  if (p.includes('font-size') || p.includes('letter-spacing')) return spOrDp(n, 'sp');
  return spOrDp(n, 'dp');
}

export function composeValue(l: LeafView): string {
  if (l.type === 'color') return String(l.value); // already a Color(...) literal
  if (l.type === 'text') return JSON.stringify(String(l.value));
  return composeNumber(l);
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run build/__tests__/android.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add build/android.ts build/__tests__/android.test.ts
git commit -m "feat(android): add Kotlin naming and value formatting"
```

---

## Task 4: The `ds/compose` format + `buildAndroid`

**Files:**
- Modify: `build/android.ts` (add the format, `buildAndroid`, CLI guard)
- Modify: `build/__tests__/android.test.ts` (add build tests + golden)

- [ ] **Step 1: Add the failing build tests**

Append to `build/__tests__/android.test.ts`:
```ts
import { beforeAll } from 'vitest';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { buildAndroid } from '../android';

const KT = 'packages/android/src/main/kotlin/com/stockgro/design/tokens/Tokens.kt';

describe('buildAndroid → Tokens.kt', () => {
  let kt = '';
  beforeAll(async () => {
    rmSync('packages/android/src/main/kotlin', { recursive: true, force: true });
    await buildAndroid();
    kt = readFileSync(KT, 'utf8');
  });

  it('writes the file with package + auto-generated header', () => {
    expect(existsSync(KT)).toBe(true);
    expect(kt).toMatch(/AUTO-GENERATED/);
    expect(kt).toContain('package com.stockgro.design.tokens');
  });

  it('emits Primitives with Compose Color literals', () => {
    expect(kt).toContain('object Primitives');
    expect(kt).toContain('Color(0xFF411EDD)');
  });

  it('emits SemanticColors with light/dark factories that differ', () => {
    expect(kt).toMatch(/data class SemanticColors\(/);
    expect(kt).toMatch(/fun lightColors\(\): SemanticColors/);
    expect(kt).toMatch(/fun darkColors\(\): SemanticColors/);
    const light = kt.match(/fun lightColors\(\): SemanticColors = SemanticColors\(([\s\S]*?)\n\)/)?.[1] ?? 'L';
    const dark = kt.match(/fun darkColors\(\): SemanticColors = SemanticColors\(([\s\S]*?)\n\)/)?.[1] ?? 'D';
    expect(light).not.toBe(dark);
  });

  it('emits the theme machinery', () => {
    expect(kt).toContain('val LocalSemanticColors');
    expect(kt).toContain('fun StockGroTheme(');
    expect(kt).toContain('isSystemInDarkTheme()');
  });

  it('emits a Typography TextStyle with computed absolute line height', () => {
    // Top-level semantic objects are Semantic*-prefixed (avoid Compose `Shape` clash).
    expect(kt).toMatch(/object SemanticTypography \{/);
    expect(kt).toMatch(/object SemanticSpacing \{/);
    expect(kt).toMatch(/object SemanticShape \{/);
    expect(kt).toMatch(/val bodyMD = TextStyle\(/); // camelCase('Body-MD') keeps the uppercase 'MD'
    expect(kt).toMatch(/lineHeight = 24/); // 16 * 1.5
    expect(kt).not.toMatch(/\d\.\d{5,}/); // no float-precision noise like 40.32000000000001
    // Title/Label composites carry a font-weight sub-token (Body composites do not).
    expect(kt).toMatch(/val titleL = TextStyle\([\s\S]*?fontWeight = ComposeFontWeight\(600\),/);
  });

  it('leaves zero unresolved references', () => {
    expect(kt).not.toMatch(/\{[A-Za-z][\w.-]*\}/);
  });

  it('matches the committed golden snapshot', async () => {
    await expect(kt).toMatchFileSnapshot('./golden/Tokens.kt');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run build/__tests__/android.test.ts`
Expected: FAIL — `buildAndroid` not exported.

- [ ] **Step 3: Add the format + build to `build/android.ts`**

Append to `build/android.ts`:
```ts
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
    // Round to 2dp: fontSize × (percent/100) is exact to 2dp, but JS float
    // multiplication leaves noise (e.g. 36 × 1.12 = 40.32000000000001).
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
  // Aliased: a generated `object FontWeight` (primitive group) would otherwise shadow this class.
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
  StyleDictionary.registerFormat(composeFormat);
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
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run build/__tests__/android.test.ts`
Expected: PASS. Golden `build/__tests__/golden/Tokens.kt` created on first run. Review the generated Kotlin by eye for obvious syntax issues (it is not compiled here).

- [ ] **Step 5: Commit**

```bash
git add build/android.ts build/__tests__/android.test.ts build/__tests__/golden/Tokens.kt
git commit -m "feat(android): emit Compose token library (Primitives, theme, typography)"
```

---

## Task 5: Build script + full suite

**Files:**
- Modify: `package.json` (root) — add `build:android`

- [ ] **Step 1: Add the root `build:android` script**

Modify `package.json` (root) `scripts` — add:
```json
    "build:android": "tsx build/android.ts",
```

- [ ] **Step 2: Run the script end-to-end**

Run: `npm run build:android`
Expected: prints "Built Android tokens." and rewrites `Tokens.kt`.

- [ ] **Step 3: Run the whole suite**

Run: `npm test`
Expected: all tests pass (core + any other platform plans + android).

- [ ] **Step 4: Commit**

```bash
git add package.json packages/android/src/main/kotlin/com/stockgro/design/tokens/Tokens.kt
git commit -m "feat(android): add build:android script"
```

---

## Self-Review

- **Spec coverage:** §5 Android (`Primitives`, `SemanticColors` + `lightColors()`/`darkColors()`, `LocalSemanticColors` + `StockGroTheme {}`, `SemanticSpacing`/`SemanticShape`/`SemanticTypography`, typography → `TextStyle`) → Task 4. §6 transforms: color → `Color(0xFFRRGGBB)`, line-height %→multiplier (Task 2); line-height absolute sp = `fontSize × factor` computed in `emitTextStyle` (Task 4); duration kept as Int ms, dimensions `.dp`, font-size/letter-spacing `.sp` (`composeNumber`, Task 3). §4 module layout + Maven stub (Task 1). §7 golden snapshots (Task 4) and the explicit "Kotlin not compiled here" caveat (top of plan).
- **Placeholder scan:** none — every step has complete code or an exact command.
- **Type consistency:** `LeafView`, `Nested`, `toSdInput`, `composeColor`, `composeLineHeight`, `registerAndroidHooks`, `leaves`, `camel`, `kotlinVal`, `kotlinObj`, `spOrDp`, `composeNumber`, `composeValue`, `nest`, `isLeaf`, `emitObjectBody`, `colorFields`, `typographyStyles`, `emitTextStyle`, `composeFormat`, `buildAndroid` are each defined once and used consistently. `spOrDp` and `camel` are module-private; `composeNumber`/`kotlinVal`/`kotlinObj`/`leaves` are exported for unit tests.

---

## Follow-ups (out of scope)

- Actual `gradle build` verification once a Kotlin/Gradle toolchain is available.
- Maven publishing credentials/repository wiring (publish block is stubbed) — spec §8.
- **Known limitation:** `typographyStyles` only emits composite groups (those containing a `font-size`). Non-composite semantic typography tokens — the `Body.Weight.*` weight aliases and the top-level `semantic.typography.font-family` — are therefore NOT emitted, unlike the web package which renders every semantic leaf. `composeNumber` handles weight paths correctly if they are ever emitted; deciding whether to surface them (e.g. as a `Weights` object) is deferred.
