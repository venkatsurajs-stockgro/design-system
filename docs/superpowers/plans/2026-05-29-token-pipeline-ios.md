# Token Pipeline — iOS / SwiftUI Generator (Plan 4 of 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate the `StockGroDesignTokens` Swift Package (product/library `DesignTokens`) — a `Primitives` enum, a `SemanticColors` struct with `.light`/`.dark` instances, a `Theme` environment provider + `stockGroTheme()` view modifier, and `Spacing`/`Shape`/`Typography` enums (typography → `Font` + a line-spacing helper) — from the core's `buildThemeTrees()`.

**Architecture:** Identical engine strategy to the Web and Android plans. Plain Style Dictionary v4 + **our own** custom transforms/formats (no `sd-transforms` — values are pre-resolved). One merged SD input per build: `{ primitive, semantic (light), semanticDark: { colors } }`, `usesDtcg: true`. The custom `ds/swift` format reconstructs nested structures from `dictionary.allTokens` by `path` and emits a single Swift file. Three dedicated value transforms: color hex → `Color(red:green:blue:opacity:)`, percent line-height → multiplier, and **duration ms → seconds (Double)** (the SwiftUI-specific conversion from spec §6). Units (`CGFloat` / `Double` / `Int`) are chosen by **category in the path**.

**Tech Stack:** Node.js, TypeScript, `tsx`, Vitest (golden snapshots), Style Dictionary v4.4. Swift/SwiftUI for the published artifact.

**Depends on:** Plan 1 (core). Independent of Plans 2 (Web) and 3 (Android).

**Compilation caveat (spec §7):** No Swift toolchain is available in this environment. This plan scaffolds a buildable Swift Package and verifies the generator with **golden snapshots + structural assertions on the generated Swift text**. It does **not** claim a `swift build` passed — an explicit, documented limitation.

**Verified model facts:** colors are 6-digit `#rrggbb` (no alpha). Line-heights are percent (100–200). Durations are ms (0,100,200,300,500,700) ⇒ seconds Double (0, 0.1, 0.2, 0.3, 0.5, 0.7). Letter-spacing includes negatives. Only font-family is `"Inter"`. Typography composites carry `font-family`/`font-size`/`line-height`/`letter-spacing`.

---

## File Structure

| File | Responsibility |
|---|---|
| `packages/ios/Package.swift` | Swift Package `StockGroDesignTokens`, library product `DesignTokens` |
| `build/ios.ts` | The whole SwiftUI generator: SD-input merge, leaf collection, Swift naming, `ds/swift/color` + `ds/swift/line-height` + `ds/swift/duration` transforms, the `ds/swift` format, `buildIos()`, CLI guard |
| `packages/ios/Sources/DesignTokens/DesignTokens.swift` | GENERATED Swift |
| `build/__tests__/ios.test.ts` | Build + structural assertions + golden snapshot |
| `build/__tests__/golden/DesignTokens.swift` | Committed golden snapshot |

---

## Task 1: Scaffold the Swift Package

**Files:**
- Create: `packages/ios/Package.swift`

- [ ] **Step 1: Create `packages/ios/Package.swift`**

```swift
// swift-tools-version:5.9
// Buildable Swift Package for the design tokens.
// NOTE: not compiled in the generator's CI environment (no Swift toolchain).
import PackageDescription

let package = Package(
    name: "StockGroDesignTokens",
    platforms: [
        .iOS(.v15),
        .macOS(.v12)
    ],
    products: [
        .library(name: "DesignTokens", targets: ["DesignTokens"])
    ],
    targets: [
        .target(name: "DesignTokens", path: "Sources/DesignTokens")
    ]
)
```

- [ ] **Step 2: Commit**

```bash
git add packages/ios/Package.swift
git commit -m "chore: scaffold StockGroDesignTokens Swift Package"
```

---

## Task 2: SwiftUI transforms (color, line-height, duration)

**Files:**
- Create: `build/ios.ts` (first portion)
- Test: `build/__tests__/ios.test.ts` (first portion)

- [ ] **Step 1: Write the failing test**

`build/__tests__/ios.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { swiftColor, swiftLineHeight, swiftDuration, toSdInput } from '../ios';
import { buildThemeTrees } from '../preprocess';

describe('toSdInput', () => {
  const input = toSdInput(buildThemeTrees('tokens/source.json')) as any;
  it('merges primitives + light semantic + dark colors; dark namespace is colors-only', () => {
    expect(input.primitive.colors).toBeDefined();
    expect(input.semantic.colors.bg.default.$value).toBe('#f9f9f9');
    expect(input.semanticDark.colors.bg.default.$value).not.toBe('#f9f9f9');
    expect(Object.keys(input.semanticDark)).toEqual(['colors']);
  });
});

describe('swiftColor transform', () => {
  it('turns a hex string into a SwiftUI Color literal with 3-decimal channels', () => {
    expect(swiftColor.transform({ $value: '#411edd' } as any, {} as any, {} as any)).toBe(
      'Color(red: 0.255, green: 0.118, blue: 0.867, opacity: 1)',
    );
  });
  it('matches only color tokens', () => {
    expect(swiftColor.filter!({ $type: 'color', path: ['x'] } as any, {} as any)).toBe(true);
    expect(swiftColor.filter!({ $type: 'number', path: ['x'] } as any, {} as any)).toBe(false);
  });
  it('throws on a non-6-digit hex', () => {
    expect(() => swiftColor.transform({ $value: '#FFFFFFFF' } as any, {} as any, {} as any)).toThrow(/6-digit/);
  });
});

describe('swiftLineHeight transform', () => {
  it('converts percent to a multiplier', () => {
    expect(swiftLineHeight.transform({ $value: 150 } as any, {} as any, {} as any)).toBe(1.5);
  });
});

describe('swiftDuration transform', () => {
  it('converts ms to seconds', () => {
    expect(swiftDuration.transform({ $value: 100 } as any, {} as any, {} as any)).toBe(0.1);
    expect(swiftDuration.transform({ $value: 0 } as any, {} as any, {} as any)).toBe(0);
  });
  it('matches only duration tokens', () => {
    expect(swiftDuration.filter!({ path: ['primitive', 'motion', 'duration', 'fast'] } as any, {} as any)).toBe(true);
    expect(swiftDuration.filter!({ path: ['primitive', 'motion', 'easing', 'linear'] } as any, {} as any)).toBe(false);
  });
});
```

Note on the expected color: `0x41=65 → 65/255 = 0.2549… → 0.255`; `0x1e=30 → 30/255 = 0.1176… → 0.118`; `0xdd=221 → 221/255 = 0.8666… → 0.867`.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run build/__tests__/ios.test.ts`
Expected: FAIL — cannot find module `../ios`.

- [ ] **Step 3: Implement the first portion of `build/ios.ts`**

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
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run build/__tests__/ios.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add build/ios.ts build/__tests__/ios.test.ts
git commit -m "feat(ios): add SwiftUI color, line-height, and duration transforms"
```

---

## Task 3: Swift naming + value helpers

**Files:**
- Modify: `build/ios.ts` (add leaf collection, naming, value formatting)
- Modify: `build/__tests__/ios.test.ts` (add helper tests)

- [ ] **Step 1: Add the failing helper tests**

Append to `build/__tests__/ios.test.ts`:
```ts
import { swiftType_, swiftLet, swiftLeaf } from '../ios';

describe('swift naming', () => {
  it('PascalCases type names and camelCases static-let names', () => {
    expect(swiftType_('font-size')).toBe('FontSize');
    expect(swiftLet('line-height')).toBe('lineHeight');
  });
  it('prefixes digit-leading names', () => {
    expect(swiftLet('600')).toBe('v600');
    expect(swiftType_('2xl')).toBe('_2xl');
  });
  it('backtick-escapes Swift reserved keywords', () => {
    expect(swiftLet('default')).toBe('`default`');
  });
});

describe('swiftLeaf', () => {
  const leaf = (value: number, path: string[]) => swiftLeaf({ value, type: 'number', path });
  it('annotates CGFloat dimensions and bare numbers for others', () => {
    expect(leaf(4, ['primitive', 'spacing', 'spacing', 's1'])).toEqual({ type: 'CGFloat', value: '4' });
    expect(leaf(1.5, ['x', 'line-height'])).toEqual({ type: 'Double', value: '1.5' });
    expect(leaf(-1, ['x', 'effects', 'z-index', 'hide'])).toEqual({ type: 'Int', value: '-1' });
    // The `Body.Weight` group uses a `Weight` path segment, not `font-weight`.
    expect(leaf(400, ['semantic', 'typography', 'Body', 'Weight', 'Regular'])).toEqual({ type: 'Int', value: '400' });
  });
  it('passes color and text through as inferred types', () => {
    expect(swiftLeaf({ value: 'Color(red: 0, green: 0, blue: 0, opacity: 1)', type: 'color', path: ['c'] })).toEqual({
      type: undefined,
      value: 'Color(red: 0, green: 0, blue: 0, opacity: 1)',
    });
    expect(swiftLeaf({ value: 'Inter', type: 'text', path: ['f'] })).toEqual({ type: undefined, value: '"Inter"' });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run build/__tests__/ios.test.ts`
Expected: FAIL — `swiftType_` / `swiftLet` / `swiftLeaf` not exported.

- [ ] **Step 3: Add helpers to `build/ios.ts`**

Append to `build/ios.ts`:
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
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run build/__tests__/ios.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add build/ios.ts build/__tests__/ios.test.ts
git commit -m "feat(ios): add Swift naming and value formatting"
```

---

## Task 4: The `ds/swift` format + `buildIos`

**Files:**
- Modify: `build/ios.ts` (add the format, `buildIos`, CLI guard)
- Modify: `build/__tests__/ios.test.ts` (add build tests + golden)

- [ ] **Step 1: Add the failing build tests**

Append to `build/__tests__/ios.test.ts`:
```ts
import { beforeAll } from 'vitest';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { buildIos } from '../ios';

const SWIFT = 'packages/ios/Sources/DesignTokens/DesignTokens.swift';

describe('buildIos → DesignTokens.swift', () => {
  let src = '';
  beforeAll(async () => {
    rmSync('packages/ios/Sources', { recursive: true, force: true });
    await buildIos();
    src = readFileSync(SWIFT, 'utf8');
  });

  it('writes the file with import + auto-generated header', () => {
    expect(existsSync(SWIFT)).toBe(true);
    expect(src).toMatch(/AUTO-GENERATED/);
    expect(src).toContain('import SwiftUI');
  });

  it('emits a Primitives enum with Color literals', () => {
    expect(src).toContain('public enum Primitives');
    expect(src).toMatch(/Color\(red: 0\.255, green: 0\.118, blue: 0\.867, opacity: 1\)/);
  });

  it('emits SemanticColors with light/dark instances that differ', () => {
    expect(src).toMatch(/public struct SemanticColors/);
    expect(src).toMatch(/public static let light = SemanticColors\(/);
    expect(src).toMatch(/public static let dark = SemanticColors\(/);
    const light = src.match(/static let light = SemanticColors\(([\s\S]*?)\n {4}\)/)?.[1] ?? 'L';
    const dark = src.match(/static let dark = SemanticColors\(([\s\S]*?)\n {4}\)/)?.[1] ?? 'D';
    expect(light).not.toBe(dark);
  });

  it('emits the Theme environment + stockGroTheme modifier', () => {
    expect(src).toContain('EnvironmentKey');
    expect(src).toContain('var stockGroColors: SemanticColors');
    expect(src).toContain('func stockGroTheme(');
  });

  it('emits Typography Font + line-spacing helper, and seconds for duration', () => {
    expect(src).toMatch(/public enum SemanticTypography \{/);
    expect(src).toMatch(/public enum SemanticSpacing \{/);
    expect(src).toMatch(/public enum SemanticShape \{/);
    expect(src).toMatch(/static let bodyMD = Font\.custom\("Inter", size: 16\)/); // camelCase('Body-MD') keeps the uppercase 'MD'
    expect(src).toMatch(/static let bodyMDLineSpacing: CGFloat = 8/); // 16 * (1.5 - 1)
    expect(src).toMatch(/static let fast: Double = 0\.1/); // duration ms → s
    // Title/Label composites carry a font-weight → baked into the Font as .weight(...)
    expect(src).toMatch(/static let titleL = Font\.custom\("Inter", size: \d+\)\.weight\(\.semibold\)/);
  });

  it('leaves zero unresolved references and backtick-escapes Swift keywords', () => {
    expect(src).not.toMatch(/\{[A-Za-z][\w.-]*\}/);
    expect(src).toMatch(/public static let `default`: CGFloat/); // border.default is a Swift keyword
  });

  it('matches the committed golden snapshot', async () => {
    await expect(src).toMatchFileSnapshot('./golden/DesignTokens.swift');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run build/__tests__/ios.test.ts`
Expected: FAIL — `buildIos` not exported.

- [ ] **Step 3: Add the format + build to `build/ios.ts`**

Append to `build/ios.ts`:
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

function emitFont(name: string, group: Nested): string {
  const get = (sub: string): LeafView | undefined => {
    const hit = group[sub];
    return hit && isLeaf(hit) ? hit : undefined;
  };
  const family = String(get('font-family')?.value ?? 'Inter');
  const fontSize = get('font-size')?.value as number | undefined;
  const fontWeight = get('font-weight')?.value as number | undefined;
  const lhMultiplier = get('line-height')?.value as number | undefined; // already ÷100
  const lines: string[] = [];
  if (fontSize !== undefined) {
    // Title/Label composites carry a font-weight (Body does not) → bake it into the Font.
    const weight = fontWeight !== undefined ? `.weight(${swiftFontWeight(fontWeight)})` : '';
    lines.push(`${INDENT}public static let ${swiftLet(name)} = Font.custom("${family}", size: ${fontSize})${weight}`);
    if (lhMultiplier !== undefined) {
      const extra = Math.round(fontSize * (lhMultiplier - 1) * 1000) / 1000;
      lines.push(`${INDENT}public static let ${swiftLet(name)}LineSpacing: CGFloat = ${extra}`);
    }
  }
  return lines.join('\n');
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

    // Top-level semantic enums are `Semantic*`-prefixed: a bare `Shape` would clash
    // with SwiftUI's `Shape` protocol in consumer files importing both modules.
    const spacing = semantic.spacing
      ? `public enum SemanticSpacing {\n${emitEnumBody(semantic.spacing as Nested, 1)}\n}`
      : '';
    const shape = semantic.shape ? `public enum SemanticShape {\n${emitEnumBody(semantic.shape as Nested, 1)}\n}` : '';
    const styles = typographyStyles((semantic.typography as Nested) ?? {});
    const typography =
      'public enum SemanticTypography {\n' + styles.map((s) => emitFont(s.name, s.group)).join('\n') + '\n}';

    return [
      HEADER,
      `public enum Primitives {\n${emitEnumBody(primitives, 1)}\n}`,
      struct,
      theme,
      spacing,
      shape,
      typography,
    ]
      .filter(Boolean)
      .join('\n\n') + '\n';
  },
};

export async function buildIos(): Promise<void> {
  registerIosHooks();
  StyleDictionary.registerFormat(swiftFormat);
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
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run build/__tests__/ios.test.ts`
Expected: PASS. Golden `build/__tests__/golden/DesignTokens.swift` created on first run. Review the generated Swift by eye (it is not compiled here).

- [ ] **Step 5: Commit**

```bash
git add build/ios.ts build/__tests__/ios.test.ts build/__tests__/golden/DesignTokens.swift
git commit -m "feat(ios): emit SwiftUI token library (Primitives, theme, typography)"
```

---

## Task 5: Build script + full suite

**Files:**
- Modify: `package.json` (root) — add `build:ios`

- [ ] **Step 1: Add the root `build:ios` script**

Modify `package.json` (root) `scripts` — add:
```json
    "build:ios": "tsx build/ios.ts",
```

- [ ] **Step 2: Run the script end-to-end**

Run: `npm run build:ios`
Expected: prints "Built iOS tokens." and rewrites `DesignTokens.swift`.

- [ ] **Step 3: Run the whole suite**

Run: `npm test`
Expected: all tests pass (core + any other platform plans + ios).

- [ ] **Step 4: Commit**

```bash
git add package.json packages/ios/Sources/DesignTokens/DesignTokens.swift
git commit -m "feat(ios): add build:ios script"
```

---

## Self-Review

- **Spec coverage:** §5 iOS (`Primitives` enum, `SemanticColors` struct + `.light`/`.dark`, `Theme` environment + `stockGroTheme()` modifier, `Spacing`/`Shape`/`Typography` enums, typography → `Font` + line-spacing helper) → Task 4. §6 transforms: color → `Color(red:green:blue:opacity:)`, line-height %→multiplier, **duration ms→seconds Double** (Task 2); `CGFloat` for dimensions, `Int` for z-index/weight, `Double` for line-height/duration/opacity (`swiftLeaf`, Task 3); line-spacing = `fontSize × (factor − 1)` (`emitFont`, Task 4). §4 package layout (Task 1). §7 golden snapshots (Task 4) + the explicit "Swift not compiled here" caveat (top of plan).
- **Placeholder scan:** none — every step has complete code or an exact command.
- **Type consistency:** `LeafView`, `Nested`, `toSdInput`, `channel`, `swiftColor`, `swiftLineHeight`, `swiftDuration`, `registerIosHooks`, `leaves`, `camel`, `swiftLet`, `swiftType_`, `swiftLeaf`, `nest`, `isLeaf`, `emitLet`, `emitEnumBody`, `colorFields`, `typographyStyles`, `emitFont`, `swiftFormat`, `buildIos` are each defined once and used consistently. `camel`/`channel`/`nest`/`isLeaf`/`emit*` are module-private; `leaves`/`swiftLet`/`swiftType_`/`swiftLeaf` and the transforms are exported for unit tests.

---

## Follow-ups (out of scope)

- Actual `swift build` verification once a Swift toolchain is available.
- SPM distribution (tagging/registry) — spec §8.
- Once all four plans land, wire an aggregate root `build` script (`build:model && build:web && build:android && build:ios`).
- **Known limitation:** `typographyStyles` only emits composite groups (those containing a `font-size`). Non-composite semantic typography tokens — the `Body.Weight.*` weight aliases and the top-level `semantic.typography.font-family` — are therefore NOT emitted, unlike the web package which renders every semantic leaf. `swiftLeaf` handles weight paths correctly if they are ever emitted; deciding whether to surface them (e.g. as a `Weights` enum) is deferred.
