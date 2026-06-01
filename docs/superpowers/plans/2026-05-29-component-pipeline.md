# Component Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend the existing token pipeline to generate per-platform **component style tables** (starting with Button) from Figma-exported component JSON, with every value referencing — never duplicating — the existing semantic tokens.

**Architecture:** A sibling pipeline under `build/components/` mirroring the existing token core/emitter split. The core (`load.ts`, `slots.ts`, `resolve.ts`) parses + validates a platform-neutral `ComponentModel` once; thin per-platform emitters (`web.ts`, `android.ts`, `ios.ts`) render it. References into the token layer are produced by `refs.ts`, which reuses name-mangling helpers exported from the existing token emitters so component outputs stay in lockstep with the generated token files.

**Tech Stack:** TypeScript (`tsx`), vitest with `toMatchFileSnapshot` golden files, existing Style Dictionary token pipeline (used unchanged except for one §7 enhancement to iOS typography).

---

## File structure (what each file owns)

| File | Responsibility |
|---|---|
| `tokens/components/button.json` | Sample input (copy of the Figma export). |
| `build/components/types.ts` | `SlotCategory`, `ResolvedSlot`, `StyleTree`, `ComponentModel`, raw-input types. |
| `build/components/load.ts` | Glob `tokens/components/*.json` → `{ fileName, data }[]`. |
| `build/components/slots.ts` | `SLOT_CATEGORY` map, `AXIS_NAMES` config, `slotCategory()` helper (fail-loud). |
| `build/components/resolve.ts` | `buildValidPaths()`, `resolveComponent()` → `ComponentModel`. |
| `build/components/refs.ts` | `webRef`, `androidRef`, `iosRef` — per-platform accessor expressions. |
| `build/components/web.ts` | `emitWebComponent`, `buildComponentsWeb` → `packages/web/src/components/<name>.ts`. |
| `build/components/android.ts` | `emitAndroidComponent`, `buildComponentsAndroid` → `packages/android/.../components/<Name>.kt`. |
| `build/components/ios.ts` | `emitIosComponent`, `buildComponentsIos` → `packages/ios/.../Components/<Name>.swift`. |
| `build/components/index.ts` | Orchestrator: web → android → ios. |
| `build/ios.ts` (modified) | §7 enhancement: granular `TypographyStyle` struct (replaces opaque `Font` + `*LineSpacing`). |
| `build/web.ts`, `build/android.ts`, `build/ios.ts` (modified) | Export the existing name-mangling helpers so `refs.ts` can reuse them. |
| `build/__tests__/components/*.test.ts` | Per-module vitest specs. |
| `build/__tests__/golden/components/{button.ts, Button.kt, Button.swift}` | Committed golden outputs. |

---

## Task 1: Sample fixture, types, and loader

**Files:**
- Copy: `/Users/venkatsurajs/Downloads/buttons-tokens.json` → `tokens/components/button.json`
- Create: `build/components/types.ts`
- Create: `build/components/load.ts`
- Create: `build/__tests__/components/load.test.ts`

- [ ] **Step 1: Stage the input fixture**

```bash
mkdir -p tokens/components build/components build/__tests__/components
cp /Users/venkatsurajs/Downloads/buttons-tokens.json tokens/components/button.json
```

Verify: `test -f tokens/components/button.json && node -e "console.log(Object.keys(JSON.parse(require('fs').readFileSync('tokens/components/button.json','utf8'))).join(','))"` prints `Button` (or `Button,$metadata`-style — we only care that `Button` is a top-level key).

- [ ] **Step 2: Write the types file**

Create `build/components/types.ts`:

```ts
import type { Category } from '../types';

/** The four semantic categories component slots can target. */
export type SlotCategory = Extract<Category, 'colors' | 'spacing' | 'shape' | 'typography'>;

/** One resolved slot from a leaf — the unit the per-platform emitters consume. */
export interface ResolvedSlot {
  slot: string;            // e.g. 'background'
  category: SlotCategory;  // from SLOT_CATEGORY
  path: string[];          // semantic source path, e.g. ['primary','default']
  themeDependent: boolean; // true iff category === 'colors'
}

/**
 * Resolved tree: mirrors the JSON nesting verbatim (any depth).
 * A node is a LEAF (state's slots) when it's an array of ResolvedSlot;
 * else it's a `key → subtree` branch.
 */
export type StyleTree = { [key: string]: StyleTree } | ResolvedSlot[];

/** Platform-neutral component model emitters consume. */
export interface ComponentModel {
  name: string;     // 'Button'
  axes: string[];   // e.g. ['variant','size','state']; [] if unconfigured
  tree: StyleTree;
}

/** Raw input shape: arbitrary axis nesting, bottoming in a slot dict (string|null values). */
export type RawSlotDict = Record<string, string | null>;
export type RawNode = RawSlotDict | { [key: string]: RawNode };
export type RawComponent = { [name: string]: RawNode };
```

- [ ] **Step 3: Write the loader file**

Create `build/components/load.ts`:

```ts
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RawComponent } from './types';

export interface LoadedComponent {
  fileName: string;     // 'button.json'
  data: RawComponent;
}

/** Load all component JSONs from a directory, sorted by filename for determinism. */
export function loadComponents(dir: string): LoadedComponent[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({
      fileName: f,
      data: JSON.parse(readFileSync(join(dir, f), 'utf8')) as RawComponent,
    }));
}
```

- [ ] **Step 4: Write failing test for the loader**

Create `build/__tests__/components/load.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { loadComponents } from '../../components/load';

describe('loadComponents', () => {
  it('reads tokens/components/button.json with Button at the top level', () => {
    const loaded = loadComponents('tokens/components');
    expect(loaded.length).toBeGreaterThan(0);
    const button = loaded.find((c) => c.fileName === 'button.json');
    expect(button).toBeDefined();
    expect(button!.data.Button).toBeDefined();
  });

  it('returns files in sorted order', () => {
    const names = loadComponents('tokens/components').map((c) => c.fileName);
    expect(names).toEqual([...names].sort());
  });
});
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run build/__tests__/components/load.test.ts`
Expected: 2/2 PASS.

- [ ] **Step 6: Commit**

```bash
git add tokens/components/button.json build/components/types.ts build/components/load.ts build/__tests__/components/load.test.ts
git commit -m "$(cat <<'EOF'
feat(components): add sample fixture, neutral types, and loader

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Slot config (SLOT_CATEGORY + AXIS_NAMES)

**Files:**
- Create: `build/components/slots.ts`
- Create: `build/__tests__/components/slots.test.ts`

- [ ] **Step 1: Write the failing tests first**

Create `build/__tests__/components/slots.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { slotCategory, SLOT_CATEGORY, AXIS_NAMES } from '../../components/slots';

describe('SLOT_CATEGORY', () => {
  it('covers every slot the Button sample uses', () => {
    const used = ['background', 'label', 'border', 'focusRing',
      'paddingX', 'paddingY', 'gap', 'radius',
      'fontSize', 'lineHeight', 'letterSpacing'];
    for (const s of used) expect(SLOT_CATEGORY[s]).toBeDefined();
  });
});

describe('slotCategory', () => {
  it('maps color slots', () => {
    expect(slotCategory('Button', 'background')).toBe('colors');
    expect(slotCategory('Button', 'focusRing')).toBe('colors');
  });
  it('maps spacing slots', () => {
    expect(slotCategory('Button', 'paddingX')).toBe('spacing');
    expect(slotCategory('Button', 'gap')).toBe('spacing');
  });
  it('maps shape slots', () => {
    expect(slotCategory('Button', 'radius')).toBe('shape');
  });
  it('maps typography slots', () => {
    expect(slotCategory('Button', 'fontSize')).toBe('typography');
    expect(slotCategory('Button', 'letterSpacing')).toBe('typography');
  });
  it('throws on an unknown slot, naming the component and slot', () => {
    expect(() => slotCategory('Button', 'shadowColor')).toThrow(
      "Unknown slot 'shadowColor' in 'Button' — add it to SLOT_CATEGORY",
    );
  });
});

describe('AXIS_NAMES', () => {
  it('defines Button axes as variant, size, state', () => {
    expect(AXIS_NAMES.button).toEqual(['variant', 'size', 'state']);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/components/slots.test.ts`
Expected: FAIL — `Cannot find module '../../components/slots'`.

- [ ] **Step 3: Write the implementation**

Create `build/components/slots.ts`:

```ts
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run build/__tests__/components/slots.test.ts`
Expected: 7/7 PASS.

- [ ] **Step 5: Commit**

```bash
git add build/components/slots.ts build/__tests__/components/slots.test.ts
git commit -m "$(cat <<'EOF'
feat(components): add SLOT_CATEGORY map and AXIS_NAMES config

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Resolver (raw JSON → ComponentModel)

**Files:**
- Create: `build/components/resolve.ts`
- Create: `build/__tests__/components/resolve.test.ts`

- [ ] **Step 1: Write the failing tests first**

Create `build/__tests__/components/resolve.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolveComponent, buildValidPaths } from '../../components/resolve';
import type { RawComponent, ResolvedSlot } from '../../components/types';

const valid = buildValidPaths();

describe('buildValidPaths', () => {
  it('includes the four slot categories', () => {
    for (const cat of ['colors', 'spacing', 'shape', 'typography'] as const) {
      expect(valid[cat]).toBeDefined();
    }
  });
  it('contains the references the Button sample uses', () => {
    expect(valid.colors.has('primary.default')).toBe(true);
    expect(valid.colors.has('error.bg.pressed')).toBe(true);
    expect(valid.spacing.has('padding.16')).toBe(true);
    expect(valid.shape.has('radius.4')).toBe(true);
    expect(valid.typography.has('Label.M.font-size')).toBe(true);
  });
});

describe('resolveComponent', () => {
  it('omits null slots from the resolved leaf', () => {
    const raw: RawComponent = {
      Button: { Primary: { Small: { Default: {
        background: 'primary/default', focusRing: null,
      } } } },
    };
    const model = resolveComponent(raw, valid);
    const leaf = (model.tree as any).Primary.Small.Default as ResolvedSlot[];
    expect(leaf.map((s) => s.slot)).toEqual(['background']);
  });

  it('flags color slots as themeDependent and non-color slots as not', () => {
    const raw: RawComponent = {
      Button: { Primary: { Small: { Default: {
        background: 'primary/default', paddingX: 'padding/16',
      } } } },
    };
    const model = resolveComponent(raw, valid);
    const leaf = (model.tree as any).Primary.Small.Default as ResolvedSlot[];
    expect(leaf.find((s) => s.slot === 'background')!.themeDependent).toBe(true);
    expect(leaf.find((s) => s.slot === 'paddingX')!.themeDependent).toBe(false);
  });

  it('throws on an unknown slot, naming the component', () => {
    const raw: RawComponent = {
      Button: { Primary: { Small: { Default: { shadowColor: 'primary/default' } } } },
    };
    expect(() => resolveComponent(raw, valid)).toThrow(
      /Unknown slot 'shadowColor' in 'Button'/,
    );
  });

  it('throws on an unresolved reference, naming the slot and ref', () => {
    const raw: RawComponent = {
      Button: { Primary: { Small: { Default: { background: 'primary/does-not-exist' } } } },
    };
    expect(() => resolveComponent(raw, valid)).toThrow(
      /Unresolved component reference: Button → background='primary\/does-not-exist'/,
    );
  });

  it('handles arbitrary nesting depth (component with no axes)', () => {
    const raw: RawComponent = { Label: { fontSize: 'Label/M/font-size' } };
    const model = resolveComponent(raw, valid);
    expect(model.name).toBe('Label');
    expect(model.axes).toEqual([]);
    expect((model.tree as ResolvedSlot[])[0].slot).toBe('fontSize');
  });

  it('throws when a component file has 0 or >1 top-level keys', () => {
    expect(() => resolveComponent({} as RawComponent, valid)).toThrow(/exactly one top-level key/);
    expect(() =>
      resolveComponent({ A: { x: null }, B: { y: null } } as any, valid),
    ).toThrow(/exactly one top-level key/);
  });

  it('resolves the real button.json end-to-end with the correct shape', () => {
    const raw = JSON.parse(readFileSync('tokens/components/button.json', 'utf8')) as RawComponent;
    const model = resolveComponent(raw, valid);
    expect(model.name).toBe('Button');
    expect(model.axes).toEqual(['variant', 'size', 'state']);
    // Spot-check: Primary/Medium/Default exists and has at least one resolved color slot.
    const leaf = (model.tree as any).Primary.Medium.Default as ResolvedSlot[];
    expect(leaf.length).toBeGreaterThan(0);
    const bg = leaf.find((s) => s.slot === 'background');
    expect(bg?.category).toBe('colors');
    expect(bg?.themeDependent).toBe(true);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/components/resolve.test.ts`
Expected: FAIL — `Cannot find module '../../components/resolve'`.

- [ ] **Step 3: Write the implementation**

Create `build/components/resolve.ts`:

```ts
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
  return Object.values(node).every((v) => v === null || typeof v === 'string');
}

function resolveSlots(component: string, dict: RawSlotDict, valid: ValidPaths): ResolvedSlot[] {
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run build/__tests__/components/resolve.test.ts`
Expected: 8/8 PASS.

- [ ] **Step 5: Commit**

```bash
git add build/components/resolve.ts build/__tests__/components/resolve.test.ts
git commit -m "$(cat <<'EOF'
feat(components): add resolver with validation against semantic token paths

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: iOS typography §7 enhancement (TypographyStyle struct)

The component pipeline needs granular `fontSize`/`lineHeight`/`letterSpacing` on iOS to mirror what Android and Web already expose. The current `emitFont` collapses typography into an opaque `Font` + a separate `*LineSpacing: CGFloat` and drops `letter-spacing` entirely. Replace it with a `TypographyStyle` struct.

**Files:**
- Modify: `build/ios.ts` (replace `emitFont` with `emitTypographyStyle`; add struct definition)
- Modify: `build/__tests__/ios.test.ts` (rewrite the typography substring assertions)
- Regenerate: `build/__tests__/golden/DesignTokens.swift`

- [ ] **Step 1: Update the typography substring assertions to describe the new shape**

In `build/__tests__/ios.test.ts`, replace the test at lines 119-128 with:

```ts
  it('emits granular TypographyStyle scales and seconds for duration', () => {
    expect(src).toMatch(/public struct TypographyStyle \{/);
    expect(src).toMatch(/public let font: Font/);
    expect(src).toMatch(/public let fontSize: CGFloat/);
    expect(src).toMatch(/public let lineHeight: CGFloat/);
    expect(src).toMatch(/public let letterSpacing: CGFloat/);
    expect(src).toMatch(/public let lineSpacing: CGFloat/);
    expect(src).toMatch(/public enum SemanticTypography \{/);
    expect(src).toMatch(/static let bodyMD = TypographyStyle\(/);
    expect(src).toMatch(/font: Font\.custom\("Inter", size: 16\)/);
    expect(src).toMatch(/fontSize: 16/);
    // Title/Label composites carry font-weight → baked into the Font.
    expect(src).toMatch(/static let titleL = TypographyStyle\(/);
    expect(src).toMatch(/font: Font\.custom\("Inter", size: \d+\)\.weight\(\.semibold\)/);
    expect(src).toMatch(/static let fast: Double = 0\.1/); // duration ms → s
    expect(src).toMatch(/public enum SemanticSpacing \{/);
    expect(src).toMatch(/public enum SemanticShape \{/);
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/ios.test.ts -t "granular TypographyStyle"`
Expected: FAIL — output still uses the old `Font.custom(...)` + `*LineSpacing` shape.

- [ ] **Step 3: Replace `emitFont` with `emitTypographyStyle` in `build/ios.ts`**

In `build/ios.ts`, replace the entire `emitFont` function (lines ~201-220) with:

```ts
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
```

- [ ] **Step 4: Add the struct definition and update the format to emit it**

Still in `build/ios.ts`, update the `swiftFormat.format` function (around line 226-286). Find the typography section that reads:

```ts
    const styles = typographyStyles((semantic.typography as Nested) ?? {});
    const typography =
      'public enum SemanticTypography {\n' + styles.map((s) => emitFont(s.name, s.group)).join('\n') + '\n}';
```

Replace it with:

```ts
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
```

Then in the final return array (which currently lists `[HEADER, primitives, struct, theme, spacing, shape, typography]`), insert `typographyStyleStruct` just before `typography`:

```ts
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
```

- [ ] **Step 5: Regenerate the golden snapshot**

Run: `npx vitest run build/__tests__/ios.test.ts -u`
Expected: All tests PASS. `build/__tests__/golden/DesignTokens.swift` is rewritten with `TypographyStyle(...)` blocks.

- [ ] **Step 6: Re-run tests without `-u` to confirm the golden matches**

Run: `npx vitest run build/__tests__/ios.test.ts`
Expected: All tests PASS (no snapshot mismatch).

Spot-check the regenerated file:

```bash
grep -n "TypographyStyle" build/__tests__/golden/DesignTokens.swift | head -5
grep -n "labelM = TypographyStyle" build/__tests__/golden/DesignTokens.swift
```
Expected: shows the struct definition + at least one `labelM = TypographyStyle(` line.

- [ ] **Step 7: Re-run the iOS build and verify the emitted package file matches**

Run: `npm run build:ios && diff build/__tests__/golden/DesignTokens.swift packages/ios/Sources/DesignTokens/DesignTokens.swift`
Expected: no diff.

- [ ] **Step 8: Commit**

```bash
git add build/ios.ts build/__tests__/ios.test.ts build/__tests__/golden/DesignTokens.swift packages/ios/Sources/DesignTokens/DesignTokens.swift
git commit -m "$(cat <<'EOF'
feat(ios): expose granular TypographyStyle (fontSize, lineHeight, letterSpacing)

Components need to reference these fields independently — a Button state
can use Label/L for font-size+line-height but Label/M for letter-spacing.
The previous opaque Font + *LineSpacing surface dropped letter-spacing
entirely and couldn't be recombined; the new struct preserves the existing
.font/.lineSpacing data for migrating consumers.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: Export name-manglers + build `refs.ts`

The component emitters must produce the *exact* identifier names the token emitters generate. Export the existing helpers from each token emitter, then build a thin `refs.ts` that reuses them.

**Files:**
- Modify: `build/web.ts` (export `cssVarName`)
- Modify: `build/android.ts` (export `camel`)
- Modify: `build/ios.ts` (export `camel`)
- Create: `build/components/refs.ts`
- Create: `build/__tests__/components/refs.test.ts`

- [ ] **Step 1: Export `cssVarName` from `build/web.ts`**

Change line 61: `function cssVarName(path: string[]): string {` → `export function cssVarName(path: string[]): string {`.

- [ ] **Step 2: Export `camel` from `build/android.ts`**

Change line 65: `function camel(s: string): string {` → `export function camel(s: string): string {`.

- [ ] **Step 3: Export `camel` from `build/ios.ts`**

Change line 88: `function camel(s: string): string {` → `export function camel(s: string): string {`.

- [ ] **Step 4: Quick smoke check that existing tests still pass**

Run: `npx vitest run`
Expected: All existing tests still pass (the exports are additive — no behavior change).

- [ ] **Step 5: Write failing tests for `refs.ts`**

Create `build/__tests__/components/refs.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { webRef, androidRef, iosRef } from '../../components/refs';

describe('webRef → var(--ds-…)', () => {
  it('colors', () => {
    expect(webRef('colors', ['primary', 'default']))
      .toBe('var(--ds-semantic-colors-primary-default)');
    expect(webRef('colors', ['error', 'bg', 'pressed']))
      .toBe('var(--ds-semantic-colors-error-bg-pressed)');
  });
  it('spacing', () => {
    expect(webRef('spacing', ['padding', '16']))
      .toBe('var(--ds-semantic-spacing-padding-16)');
  });
  it('shape', () => {
    expect(webRef('shape', ['radius', '4']))
      .toBe('var(--ds-semantic-shape-radius-4)');
  });
  it('typography', () => {
    expect(webRef('typography', ['Label', 'M', 'font-size']))
      .toBe('var(--ds-semantic-typography-label-m-font-size)');
    expect(webRef('typography', ['Label', 'L', 'letter-spacing']))
      .toBe('var(--ds-semantic-typography-label-l-letter-spacing)');
  });
});

describe('androidRef', () => {
  it('colors come from the in-scope `colors` value (LocalSemanticColors.current)', () => {
    expect(androidRef('colors', ['primary', 'default'])).toBe('colors.primaryDefault');
    expect(androidRef('colors', ['error', 'bg', 'pressed'])).toBe('colors.errorBgPressed');
  });
  it('spacing nests through PascalCase containers, leaf is kotlinVal', () => {
    expect(androidRef('spacing', ['padding', '16'])).toBe('SemanticSpacing.Padding._16');
    expect(androidRef('spacing', ['margin', '6'])).toBe('SemanticSpacing.Margin._6');
  });
  it('shape nests like spacing', () => {
    expect(androidRef('shape', ['radius', '4'])).toBe('SemanticShape.Radius._4');
  });
  it('typography references SemanticTypography.<scale>.<field>', () => {
    expect(androidRef('typography', ['Label', 'M', 'font-size']))
      .toBe('SemanticTypography.labelM.fontSize');
    expect(androidRef('typography', ['Label', 'L', 'letter-spacing']))
      .toBe('SemanticTypography.labelL.letterSpacing');
  });
});

describe('iosRef', () => {
  it('colors come from the `colors: SemanticColors` parameter', () => {
    expect(iosRef('colors', ['primary', 'default'])).toBe('colors.primaryDefault');
  });
  it('spacing nests through PascalCase enums, leaf is swiftLet', () => {
    expect(iosRef('spacing', ['padding', '16'])).toBe('SemanticSpacing.Padding.v16');
    expect(iosRef('spacing', ['margin', '6'])).toBe('SemanticSpacing.Margin.v6');
  });
  it('shape nests like spacing', () => {
    expect(iosRef('shape', ['radius', '4'])).toBe('SemanticShape.Radius.v4');
  });
  it('typography references SemanticTypography.<scale>.<field>', () => {
    expect(iosRef('typography', ['Label', 'M', 'font-size']))
      .toBe('SemanticTypography.labelM.fontSize');
    expect(iosRef('typography', ['Label', 'L', 'letter-spacing']))
      .toBe('SemanticTypography.labelL.letterSpacing');
  });
});
```

- [ ] **Step 6: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/components/refs.test.ts`
Expected: FAIL — `Cannot find module '../../components/refs'`.

- [ ] **Step 7: Implement `refs.ts`**

Create `build/components/refs.ts`:

```ts
import { cssVarName } from '../web';
import { kotlinObj, kotlinVal, camel as androidCamel } from '../android';
import { swiftType_, swiftLet, camel as iosCamel } from '../ios';
import type { SlotCategory } from './types';

/** Web: a CSS var() expression. CSS vars self-theme — no theme parameter needed. */
export function webRef(category: SlotCategory, path: string[]): string {
  return `var(${cssVarName(['semantic', category, ...path])})`;
}

/**
 * Android accessor expression for a semantic token. Caller assumes the
 * emitted file has `val colors = LocalSemanticColors.current` in scope.
 */
export function androidRef(category: SlotCategory, path: string[]): string {
  if (category === 'colors') {
    return `colors.${androidCamel(path.join('-'))}`;
  }
  if (category === 'typography') {
    const scale = androidCamel(path.slice(0, -1).join('-'));
    const field = androidCamel(path[path.length - 1]);
    return `SemanticTypography.${scale}.${field}`;
  }
  const root = category === 'spacing' ? 'SemanticSpacing' : 'SemanticShape';
  const containers = path.slice(0, -1).map(kotlinObj).join('.');
  const leaf = kotlinVal(path[path.length - 1]);
  return `${root}.${containers}.${leaf}`;
}

/**
 * iOS accessor expression for a semantic token. Caller assumes `colors`
 * (a `SemanticColors` instance) is a parameter in scope.
 */
export function iosRef(category: SlotCategory, path: string[]): string {
  if (category === 'colors') {
    return `colors.${iosCamel(path.join('-'))}`;
  }
  if (category === 'typography') {
    const scale = iosCamel(path.slice(0, -1).join('-'));
    const field = iosCamel(path[path.length - 1]);
    return `SemanticTypography.${scale}.${field}`;
  }
  const root = category === 'spacing' ? 'SemanticSpacing' : 'SemanticShape';
  const containers = path.slice(0, -1).map(swiftType_).join('.');
  const leaf = swiftLet(path[path.length - 1]);
  return `${root}.${containers}.${leaf}`;
}
```

- [ ] **Step 8: Run tests to verify they pass**

Run: `npx vitest run build/__tests__/components/refs.test.ts`
Expected: 12/12 PASS.

- [ ] **Step 9: Commit**

```bash
git add build/web.ts build/android.ts build/ios.ts build/components/refs.ts build/__tests__/components/refs.test.ts
git commit -m "$(cat <<'EOF'
feat(components): add per-platform tokenRef builder reusing token name-mangling

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 6: Web emitter (`button.ts`)

**Files:**
- Create: `build/components/web.ts`
- Create: `build/__tests__/components/web.test.ts`
- Create: `build/__tests__/golden/components/button.ts` (regenerated by test)

- [ ] **Step 1: Write failing tests**

Create `build/__tests__/components/web.test.ts`:

```ts
import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { buildComponentsWeb, emitWebComponent } from '../../components/web';
import { resolveComponent, buildValidPaths } from '../../components/resolve';
import { buildWeb } from '../../web';
import type { RawComponent } from '../../components/types';

const valid = buildValidPaths();

describe('emitWebComponent', () => {
  it('emits header + const + style alias for a minimal model', () => {
    const raw: RawComponent = {
      Button: { Primary: { Small: { Default: { background: 'primary/default' } } } },
    };
    const model = resolveComponent(raw, valid);
    const src = emitWebComponent(model);
    expect(src).toContain('AUTO-GENERATED by build/components/web.ts');
    expect(src).toContain('export const button = {');
    expect(src).toContain('primary: {');
    expect(src).toContain('small: {');
    expect(src).toContain('default: {');
    expect(src).toContain('background: "var(--ds-semantic-colors-primary-default)"');
    expect(src).toContain('} as const;');
    expect(src).toContain("export type ButtonStyle = (typeof button)[\"primary\"][\"small\"][\"default\"];");
  });
});

const OUT = 'packages/web/src/components/button.ts';
const TOKENS_CSS = 'packages/web/src/tokens.css';

describe('buildComponentsWeb → button.ts', () => {
  let src = '';
  beforeAll(async () => {
    rmSync('packages/web/src/components', { recursive: true, force: true });
    await buildComponentsWeb();
    src = readFileSync(OUT, 'utf8');
  });

  it('writes the file with header + typed export', () => {
    expect(existsSync(OUT)).toBe(true);
    expect(src).toMatch(/AUTO-GENERATED/);
    expect(src).toContain('export const button');
    expect(src).toContain('export type ButtonStyle');
  });

  it('every var(--ds-…) it references is defined in tokens.css', async () => {
    await buildWeb(); // make sure tokens.css is up to date
    const css = readFileSync(TOKENS_CSS, 'utf8');
    const defined = new Set(Array.from(css.matchAll(/(--ds-[\w-]+):/g)).map((m) => m[1]));
    const referenced = Array.from(src.matchAll(/var\((--ds-[\w-]+)\)/g)).map((m) => m[1]);
    expect(referenced.length).toBeGreaterThan(0);
    const missing = referenced.filter((v) => !defined.has(v));
    expect(missing).toEqual([]);
  });

  it('matches the committed golden snapshot', async () => {
    await expect(src).toMatchFileSnapshot('../golden/components/button.ts');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/components/web.test.ts`
Expected: FAIL — `Cannot find module '../../components/web'`.

- [ ] **Step 3: Implement the web emitter**

Create `build/components/web.ts`:

```ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadComponents } from './load';
import { resolveComponent, buildValidPaths } from './resolve';
import { webRef } from './refs';
import type { ComponentModel, ResolvedSlot, StyleTree } from './types';

const INDENT = '  ';

function axisKey(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function emitTree(tree: StyleTree, axes: string[], depth: number): string {
  const pad = INDENT.repeat(depth);
  const inner = INDENT.repeat(depth + 1);
  if (Array.isArray(tree)) {
    if (tree.length === 0) return '{}';
    const body = (tree as ResolvedSlot[])
      .map((s) => `${inner}${s.slot}: "${webRef(s.category, s.path)}",`)
      .join('\n');
    return `{\n${body}\n${pad}}`;
  }
  const entries = Object.entries(tree);
  if (entries.length === 0) return '{}';
  const isAxis = depth < axes.length;
  const body = entries
    .map(([key, child]) => {
      const k = isAxis ? axisKey(key) : key;
      return `${inner}${k}: ${emitTree(child, axes, depth + 1)},`;
    })
    .join('\n');
  return `{\n${body}\n${pad}}`;
}

/** Build `(typeof const)["primary"]["small"]["default"]` from the first-key path. */
function styleTypeExpr(tree: StyleTree, axes: string[], constName: string): string {
  let expr = `(typeof ${constName})`;
  let cur: StyleTree = tree;
  let depth = 0;
  while (!Array.isArray(cur)) {
    const firstKey = Object.keys(cur)[0];
    if (firstKey === undefined) return expr;
    const k = depth < axes.length ? axisKey(firstKey) : firstKey;
    expr += `[${JSON.stringify(k)}]`;
    cur = cur[firstKey];
    depth++;
  }
  return expr;
}

export function emitWebComponent(model: ComponentModel): string {
  const constName = model.name.charAt(0).toLowerCase() + model.name.slice(1);
  const styleName = `${model.name}Style`;
  return (
    '// AUTO-GENERATED by build/components/web.ts — do not edit.\n\n' +
    `export const ${constName} = ${emitTree(model.tree, model.axes, 0)} as const;\n\n` +
    `export type ${styleName} = ${styleTypeExpr(model.tree, model.axes, constName)};\n`
  );
}

export async function buildComponentsWeb(): Promise<void> {
  const valid = buildValidPaths();
  for (const { fileName, data } of loadComponents('tokens/components')) {
    const model = resolveComponent(data, valid);
    const out = `packages/web/src/components/${fileName.replace(/\.json$/, '.ts')}`;
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, emitWebComponent(model));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  buildComponentsWeb()
    .then(() => console.log('Built web components.'))
    .catch((err) => { console.error(err); process.exit(1); });
}
```

- [ ] **Step 4: Generate the golden snapshot**

Run: `npx vitest run build/__tests__/components/web.test.ts -u`
Expected: PASS. The file `build/__tests__/golden/components/button.ts` is created.

- [ ] **Step 5: Re-run without `-u` to confirm the test is stable**

Run: `npx vitest run build/__tests__/components/web.test.ts`
Expected: All tests PASS.

- [ ] **Step 6: Type-check the emitted output against tokens.ts**

Run: `npx tsc --noEmit --target es2020 --module esnext --moduleResolution bundler packages/web/src/tokens.ts packages/web/src/components/button.ts`
Expected: no output (success). Confirms the generated `button.ts` is valid TypeScript and that `as const` plus the type alias work as the spec describes.

- [ ] **Step 7: Commit**

```bash
git add build/components/web.ts build/__tests__/components/web.test.ts build/__tests__/golden/components/button.ts packages/web/src/components/button.ts
git commit -m "$(cat <<'EOF'
feat(components): web emitter — button.ts as const with CSS-var references

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 7: Android emitter (`Button.kt`)

**Files:**
- Create: `build/components/android.ts`
- Create: `build/__tests__/components/android.test.ts`
- Create: `build/__tests__/golden/components/Button.kt` (regenerated by test)

- [ ] **Step 1: Write failing tests**

Create `build/__tests__/components/android.test.ts`:

```ts
import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { buildComponentsAndroid } from '../../components/android';

const OUT = 'packages/android/src/main/kotlin/com/stockgro/design/tokens/components/Button.kt';

describe('buildComponentsAndroid → Button.kt', () => {
  let src = '';
  beforeAll(async () => {
    rmSync('packages/android/src/main/kotlin/com/stockgro/design/tokens/components',
      { recursive: true, force: true });
    await buildComponentsAndroid();
    src = readFileSync(OUT, 'utf8');
  });

  it('writes the file with header + package + imports', () => {
    expect(existsSync(OUT)).toBe(true);
    expect(src).toMatch(/AUTO-GENERATED/);
    expect(src).toContain('package com.stockgro.design.tokens.components');
    expect(src).toContain('import com.stockgro.design.tokens.LocalSemanticColors');
    expect(src).toContain('import com.stockgro.design.tokens.SemanticShape');
    expect(src).toContain('import com.stockgro.design.tokens.SemanticSpacing');
    expect(src).toContain('import com.stockgro.design.tokens.SemanticTypography');
  });

  it('emits ButtonStyle data class with Color? for colors, Dp for spacing/shape, TextUnit for typography', () => {
    expect(src).toMatch(/data class ButtonStyle\(/);
    expect(src).toMatch(/val background: Color\?,/);
    expect(src).toMatch(/val focusRing: Color\?,/);
    expect(src).toMatch(/val paddingX: Dp,/);
    expect(src).toMatch(/val gap: Dp,/);
    expect(src).toMatch(/val radius: Dp,/);
    expect(src).toMatch(/val fontSize: TextUnit,/);
    expect(src).toMatch(/val letterSpacing: TextUnit,?/);
  });

  it('emits axis enums for Variant, Size, State', () => {
    expect(src).toMatch(/enum class ButtonVariant \{ Primary, Secondary, Tertiary, Destructive \}/);
    expect(src).toMatch(/enum class ButtonSize \{ Small, Medium, Large \}/);
    expect(src).toMatch(/enum class ButtonState \{ Default, Hover, Pressed, Focus, Disabled \}/);
  });

  it('emits @Composable buttonStyle(variant, size, state) accessor', () => {
    expect(src).toMatch(/@Composable\nfun buttonStyle\(\n\s+variant: ButtonVariant,\n\s+size: ButtonSize,\n\s+state: ButtonState,\n\): ButtonStyle/);
    expect(src).toContain('val colors = LocalSemanticColors.current');
    expect(src).toContain('background = colors.primaryDefault');
    expect(src).toContain('paddingX = SemanticSpacing.Padding._20');
    expect(src).toContain('radius = SemanticShape.Radius._4');
    expect(src).toContain('fontSize = SemanticTypography.labelL.fontSize');
    expect(src).toContain('letterSpacing = SemanticTypography.labelM.letterSpacing');
    expect(src).toContain('focusRing = null'); // sample has null focusRing in some states
  });

  it('matches the committed golden snapshot', async () => {
    await expect(src).toMatchFileSnapshot('../golden/components/Button.kt');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/components/android.test.ts`
Expected: FAIL — `Cannot find module '../../components/android'`.

- [ ] **Step 3: Implement the Android emitter**

Create `build/components/android.ts`:

```ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kotlinObj } from '../android';
import { loadComponents } from './load';
import { resolveComponent, buildValidPaths } from './resolve';
import { androidRef } from './refs';
import { slotCategory } from './slots';
import type { ComponentModel, ResolvedSlot, StyleTree } from './types';

const INDENT = '    ';

function pascal(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function ktTypeForSlot(component: string, slot: string): string {
  const cat = slotCategory(component, slot);
  if (cat === 'colors') return 'Color?';
  if (cat === 'typography') return 'TextUnit';
  return 'Dp'; // spacing | shape
}

function allSlots(tree: StyleTree, into = new Set<string>()): Set<string> {
  if (Array.isArray(tree)) {
    for (const s of tree as ResolvedSlot[]) into.add(s.slot);
  } else {
    for (const v of Object.values(tree)) allSlots(v, into);
  }
  return into;
}

function axisValues(tree: StyleTree, depth: number, out: Set<string>[]): void {
  if (Array.isArray(tree)) return;
  out[depth] ??= new Set();
  for (const [key, child] of Object.entries(tree)) {
    out[depth].add(key);
    axisValues(child, depth + 1, out);
  }
}

function emitDataClass(component: string, slots: string[]): string {
  const fields = slots
    .map((s) => `${INDENT}val ${s}: ${ktTypeForSlot(component, s)},`)
    .join('\n');
  return `data class ${component}Style(\n${fields}\n)`;
}

function emitEnum(component: string, axis: string, values: Set<string>): string {
  const cases = Array.from(values).map(kotlinObj).join(', ');
  return `enum class ${component}${pascal(axis)} { ${cases} }`;
}

function emitLeaf(
  component: string,
  slots: ResolvedSlot[],
  slotList: string[],
  depth: number,
): string {
  const indent = INDENT.repeat(depth);
  const inner = INDENT.repeat(depth + 1);
  const present = new Map(slots.map((s) => [s.slot, s] as const));
  const args = slotList
    .map((slot) => {
      const s = present.get(slot);
      if (s) return `${inner}${slot} = ${androidRef(s.category, s.path)},`;
      if (slotCategory(component, slot) !== 'colors') {
        throw new Error(`Required non-color slot '${slot}' is missing from a ${component} leaf`);
      }
      return `${inner}${slot} = null,`;
    })
    .join('\n');
  return `${component}Style(\n${args}\n${indent})`;
}

function emitWhen(
  tree: StyleTree,
  axes: string[],
  component: string,
  slotList: string[],
  depth: number,
  axisIdx: number,
): string {
  const indent = INDENT.repeat(depth);
  const inner = INDENT.repeat(depth + 1);
  if (Array.isArray(tree)) {
    return emitLeaf(component, tree as ResolvedSlot[], slotList, depth);
  }
  const axis = axes[axisIdx] ?? `axis${axisIdx}`;
  const enumName = `${component}${pascal(axis)}`;
  const branches = Object.entries(tree)
    .map(([key, child]) => {
      const body = emitWhen(child, axes, component, slotList, depth + 1, axisIdx + 1);
      return `${inner}${enumName}.${kotlinObj(key)} -> ${body}`;
    })
    .join('\n');
  return `when (${axis}) {\n${branches}\n${indent}}`;
}

const HEADER =
  '// AUTO-GENERATED by build/components/android.ts — do not edit.\n' +
  '@file:Suppress("unused", "MagicNumber", "MemberVisibilityCanBePrivate")\n\n' +
  'package com.stockgro.design.tokens.components\n\n' +
  'import androidx.compose.runtime.Composable\n' +
  'import androidx.compose.ui.graphics.Color\n' +
  'import androidx.compose.ui.unit.Dp\n' +
  'import androidx.compose.ui.unit.TextUnit\n' +
  'import com.stockgro.design.tokens.LocalSemanticColors\n' +
  'import com.stockgro.design.tokens.SemanticShape\n' +
  'import com.stockgro.design.tokens.SemanticSpacing\n' +
  'import com.stockgro.design.tokens.SemanticTypography\n';

export function emitAndroidComponent(model: ComponentModel): string {
  const slotList = Array.from(allSlots(model.tree));
  const axisVals: Set<string>[] = [];
  axisValues(model.tree, 0, axisVals);
  const enums = model.axes
    .map((axis, i) => emitEnum(model.name, axis, axisVals[i] ?? new Set()))
    .join('\n');
  const params = model.axes
    .map((axis) => `${INDENT}${axis}: ${model.name}${pascal(axis)},`)
    .join('\n');
  const body = emitWhen(model.tree, model.axes, model.name, slotList, 1, 0);
  const fnName = model.name.charAt(0).toLowerCase() + model.name.slice(1) + 'Style';
  const fn =
    `@Composable\n` +
    `fun ${fnName}(\n${params}\n): ${model.name}Style {\n` +
    `${INDENT}val colors = LocalSemanticColors.current\n` +
    `${INDENT}return ${body}\n` +
    `}`;
  return [HEADER, emitDataClass(model.name, slotList), enums, fn].join('\n\n') + '\n';
}

export async function buildComponentsAndroid(): Promise<void> {
  const valid = buildValidPaths();
  for (const { fileName, data } of loadComponents('tokens/components')) {
    const model = resolveComponent(data, valid);
    const base = fileName.replace(/\.json$/, '');
    const ktName = base.charAt(0).toUpperCase() + base.slice(1);
    const out = `packages/android/src/main/kotlin/com/stockgro/design/tokens/components/${ktName}.kt`;
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, emitAndroidComponent(model));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  buildComponentsAndroid()
    .then(() => console.log('Built Android components.'))
    .catch((err) => { console.error(err); process.exit(1); });
}
```

- [ ] **Step 4: Generate the golden snapshot**

Run: `npx vitest run build/__tests__/components/android.test.ts -u`
Expected: PASS. `build/__tests__/golden/components/Button.kt` is created.

- [ ] **Step 5: Re-run without `-u` to confirm**

Run: `npx vitest run build/__tests__/components/android.test.ts`
Expected: All tests PASS.

- [ ] **Step 6: Spot-check the file for sanity**

```bash
grep -E "data class ButtonStyle|enum class Button(Variant|Size|State)|fun buttonStyle" build/__tests__/golden/components/Button.kt
```
Expected: shows the data class, three enums, and the function.

- [ ] **Step 7: Commit**

```bash
git add build/components/android.ts build/__tests__/components/android.test.ts build/__tests__/golden/components/Button.kt packages/android/src/main/kotlin/com/stockgro/design/tokens/components/Button.kt
git commit -m "$(cat <<'EOF'
feat(components): android emitter — ButtonStyle data class + @Composable accessor

Colors flow through LocalSemanticColors.current inside the @Composable
accessor; non-color slots reference the existing SemanticSpacing/Shape/Typography
namespaces directly.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 8: iOS emitter (`Button.swift`)

**Files:**
- Create: `build/components/ios.ts`
- Create: `build/__tests__/components/ios.test.ts`
- Create: `build/__tests__/golden/components/Button.swift` (regenerated by test)

- [ ] **Step 1: Write failing tests**

Create `build/__tests__/components/ios.test.ts`:

```ts
import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { buildComponentsIos } from '../../components/ios';

const OUT = 'packages/ios/Sources/DesignTokens/Components/Button.swift';

describe('buildComponentsIos → Button.swift', () => {
  let src = '';
  beforeAll(async () => {
    rmSync('packages/ios/Sources/DesignTokens/Components', { recursive: true, force: true });
    await buildComponentsIos();
    src = readFileSync(OUT, 'utf8');
  });

  it('writes the file with header + SwiftUI import', () => {
    expect(existsSync(OUT)).toBe(true);
    expect(src).toMatch(/AUTO-GENERATED/);
    expect(src).toContain('import SwiftUI');
  });

  it('emits ButtonStyle struct with Color? for colors and CGFloat for others', () => {
    expect(src).toMatch(/public struct ButtonStyle \{/);
    expect(src).toMatch(/public let background: Color\?/);
    expect(src).toMatch(/public let focusRing: Color\?/);
    expect(src).toMatch(/public let paddingX: CGFloat/);
    expect(src).toMatch(/public let radius: CGFloat/);
    expect(src).toMatch(/public let fontSize: CGFloat/);
    expect(src).toMatch(/public let letterSpacing: CGFloat/);
  });

  it('emits nested Button enum with Variant, Size, State', () => {
    expect(src).toMatch(/public enum Button \{/);
    expect(src).toMatch(/public enum Variant \{ case primary, secondary, tertiary, destructive \}/);
    expect(src).toMatch(/public enum Size \{ case small, medium, large \}/);
    expect(src).toMatch(/public enum State \{ case `default`, hover, pressed, focus, disabled \}/);
  });

  it('emits Button.style(_ colors:, variant:, size:, state:) with switch cases', () => {
    expect(src).toMatch(/public static func style\(_ colors: SemanticColors, variant: Variant, size: Size, state: State\) -> ButtonStyle/);
    expect(src).toContain('background: colors.primaryDefault');
    expect(src).toContain('paddingX: SemanticSpacing.Padding.v20');
    expect(src).toContain('radius: SemanticShape.Radius.v4');
    expect(src).toContain('fontSize: SemanticTypography.labelL.fontSize');
    expect(src).toContain('letterSpacing: SemanticTypography.labelM.letterSpacing');
    expect(src).toContain('focusRing: nil');
  });

  it('matches the committed golden snapshot', async () => {
    await expect(src).toMatchFileSnapshot('../golden/components/Button.swift');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/components/ios.test.ts`
Expected: FAIL — `Cannot find module '../../components/ios'`.

- [ ] **Step 3: Implement the iOS emitter**

Create `build/components/ios.ts`:

```ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { swiftLet } from '../ios';
import { loadComponents } from './load';
import { resolveComponent, buildValidPaths } from './resolve';
import { iosRef } from './refs';
import { slotCategory } from './slots';
import type { ComponentModel, ResolvedSlot, StyleTree } from './types';

const INDENT = '    ';

function pascal(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function swiftTypeForSlot(component: string, slot: string): string {
  return slotCategory(component, slot) === 'colors' ? 'Color?' : 'CGFloat';
}

function allSlots(tree: StyleTree, into = new Set<string>()): Set<string> {
  if (Array.isArray(tree)) {
    for (const s of tree as ResolvedSlot[]) into.add(s.slot);
  } else {
    for (const v of Object.values(tree)) allSlots(v, into);
  }
  return into;
}

function axisValues(tree: StyleTree, depth: number, out: Set<string>[]): void {
  if (Array.isArray(tree)) return;
  out[depth] ??= new Set();
  for (const [key, child] of Object.entries(tree)) {
    out[depth].add(key);
    axisValues(child, depth + 1, out);
  }
}

function caseName(s: string): string {
  return swiftLet(s.charAt(0).toLowerCase() + s.slice(1));
}

function emitStruct(component: string, slots: string[]): string {
  const lines = [`public struct ${component}Style {`];
  for (const s of slots) {
    lines.push(`${INDENT}public let ${s}: ${swiftTypeForSlot(component, s)}`);
  }
  lines.push('}');
  return lines.join('\n');
}

function emitAxisEnum(axis: string, values: Set<string>): string {
  const cases = Array.from(values).map(caseName).join(', ');
  return `${INDENT}public enum ${pascal(axis)} { case ${cases} }`;
}

function collectLeaves(
  tree: StyleTree,
  pathSoFar: string[],
  out: { keys: string[]; slots: ResolvedSlot[] }[],
): void {
  if (Array.isArray(tree)) {
    out.push({ keys: pathSoFar, slots: tree as ResolvedSlot[] });
    return;
  }
  for (const [key, child] of Object.entries(tree)) {
    collectLeaves(child, [...pathSoFar, key], out);
  }
}

function emitLeafArgs(component: string, slots: ResolvedSlot[], slotList: string[]): string {
  const present = new Map(slots.map((s) => [s.slot, s] as const));
  return slotList
    .map((slot) => {
      const s = present.get(slot);
      if (s) return `${slot}: ${iosRef(s.category, s.path)}`;
      if (slotCategory(component, slot) !== 'colors') {
        throw new Error(`Required non-color slot '${slot}' is missing from a ${component} leaf`);
      }
      return `${slot}: nil`;
    })
    .join(', ');
}

const HEADER = '// AUTO-GENERATED by build/components/ios.ts — do not edit.\nimport SwiftUI\n';

export function emitIosComponent(model: ComponentModel): string {
  const slotList = Array.from(allSlots(model.tree));
  const axisVals: Set<string>[] = [];
  axisValues(model.tree, 0, axisVals);
  const enums = model.axes.map((axis, i) => emitAxisEnum(axis, axisVals[i] ?? new Set())).join('\n');
  const sigParams = model.axes.map((axis) => `${axis}: ${pascal(axis)}`).join(', ');
  const leaves: { keys: string[]; slots: ResolvedSlot[] }[] = [];
  collectLeaves(model.tree, [], leaves);
  const cases = leaves
    .map(({ keys, slots }) => {
      const pat = keys.map((k) => `.${caseName(k)}`).join(', ');
      const args = emitLeafArgs(model.name, slots, slotList);
      return `${INDENT}${INDENT}case (${pat}):\n${INDENT}${INDENT}${INDENT}return ${model.name}Style(${args})`;
    })
    .join('\n');
  const tupleArgs = model.axes.join(', ');
  const fn =
    `public enum ${model.name} {\n` +
    enums + '\n\n' +
    `${INDENT}public static func style(_ colors: SemanticColors, ${sigParams}) -> ${model.name}Style {\n` +
    `${INDENT}${INDENT}switch (${tupleArgs}) {\n` +
    cases + '\n' +
    `${INDENT}${INDENT}}\n` +
    `${INDENT}}\n` +
    `}`;
  return [HEADER, emitStruct(model.name, slotList), fn].join('\n\n') + '\n';
}

export async function buildComponentsIos(): Promise<void> {
  const valid = buildValidPaths();
  for (const { fileName, data } of loadComponents('tokens/components')) {
    const model = resolveComponent(data, valid);
    const base = fileName.replace(/\.json$/, '');
    const swiftName = base.charAt(0).toUpperCase() + base.slice(1);
    const out = `packages/ios/Sources/DesignTokens/Components/${swiftName}.swift`;
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, emitIosComponent(model));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  buildComponentsIos()
    .then(() => console.log('Built iOS components.'))
    .catch((err) => { console.error(err); process.exit(1); });
}
```

- [ ] **Step 4: Generate the golden snapshot**

Run: `npx vitest run build/__tests__/components/ios.test.ts -u`
Expected: PASS. `build/__tests__/golden/components/Button.swift` is created.

- [ ] **Step 5: Re-run without `-u` to confirm**

Run: `npx vitest run build/__tests__/components/ios.test.ts`
Expected: All tests PASS.

- [ ] **Step 6: Spot-check that the switch has one case per leaf**

```bash
grep -cE "^\s+case \(\." build/__tests__/golden/components/Button.swift
```
Expected: a positive count, one case per (variant, size, state) leaf in the source JSON (4 × 3 × 5 = 60 in the full grid; the Figma sample is expected to fill it).

- [ ] **Step 7: Commit**

```bash
git add build/components/ios.ts build/__tests__/components/ios.test.ts build/__tests__/golden/components/Button.swift packages/ios/Sources/DesignTokens/Components/Button.swift
git commit -m "$(cat <<'EOF'
feat(components): ios emitter — ButtonStyle struct + Button.style(_:variant:size:state:)

A free function can't read @Environment, so the accessor takes
SemanticColors as a parameter; consumers pass @Environment(\.stockGroColors).

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 9: Build wiring + end-to-end verification

**Files:**
- Create: `build/components/index.ts`
- Modify: `package.json` (add `build:components` script; chain it into `build`)

- [ ] **Step 1: Create the orchestrator**

Create `build/components/index.ts`:

```ts
import { buildComponentsWeb } from './web';
import { buildComponentsAndroid } from './android';
import { buildComponentsIos } from './ios';

async function main(): Promise<void> {
  await buildComponentsWeb();
  await buildComponentsAndroid();
  await buildComponentsIos();
  console.log('Built components (web, Android, iOS).');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 2: Wire the npm scripts**

In `package.json`, replace the `scripts` block with:

```json
  "scripts": {
    "build": "npm run build:model && npm run build:web && npm run build:android && npm run build:ios && npm run build:components",
    "build:model": "tsx build/index.ts",
    "build:web": "tsx build/web.ts",
    "build:android": "tsx build/android.ts",
    "build:ios": "tsx build/ios.ts",
    "build:components": "tsx build/components/index.ts",
    "test": "vitest run",
    "test:watch": "vitest"
  },
```

- [ ] **Step 3: Run the full build end-to-end**

Run: `npm run build`
Expected: succeeds; final line `Built components (web, Android, iOS).`

Verify the three component files exist:

```bash
ls -1 packages/web/src/components/button.ts \
      packages/android/src/main/kotlin/com/stockgro/design/tokens/components/Button.kt \
      packages/ios/Sources/DesignTokens/Components/Button.swift
```
Expected: all three paths print without error.

- [ ] **Step 4: Run the full test suite**

Run: `npm test`
Expected: all tests pass (existing token tests + new component tests + the §7 iOS update).

- [ ] **Step 5: Confirm generated component files match their goldens**

```bash
diff build/__tests__/golden/components/button.ts    packages/web/src/components/button.ts
diff build/__tests__/golden/components/Button.kt    packages/android/src/main/kotlin/com/stockgro/design/tokens/components/Button.kt
diff build/__tests__/golden/components/Button.swift packages/ios/Sources/DesignTokens/Components/Button.swift
```
Expected: all three diffs are empty.

- [ ] **Step 6: Commit**

```bash
git add build/components/index.ts package.json
git commit -m "$(cat <<'EOF'
feat(components): orchestrator + npm build:components script

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Spec coverage check (self-review notes)

- §1 goal — emit per-platform style tables that reference (not duplicate) semantic tokens → Tasks 6–8.
- §2 input format — `tokens/components/*.json`, arbitrary axis nesting, slot dict, `null` allowed, no category prefix → Tasks 1 (fixture), 3 (resolver).
- §3 architecture — `build/components/` mirroring token core/emitter split → Tasks 1–9.
- §4 data model — `SlotCategory`, `ResolvedSlot`, `StyleTree`, `ComponentModel` → Task 1.
- §5 resolver + validation — `buildValidPaths`, fail-loud on unknown slot AND unresolved ref → Task 3.
- §6 per-platform reference mapping — `webRef`/`androidRef`/`iosRef` reusing exported manglers → Task 5.
- §7 iOS typography enhancement — `TypographyStyle` struct → Task 4.
- §8 emitter outputs — web/android/ios concrete output → Tasks 6–8.
- §9 axis names — `AXIS_NAMES` config → Task 2.
- §10 build wiring — `build:components` script chained after `build:ios` → Task 9.
- §11 testing — resolver unit tests (Task 3), golden tests (Tasks 6/7/8), cross-file var-subset integration (Task 6), iOS golden regen (Task 4), web `tsc` check (Task 6).
- §12 scope — Button only, engine generic → all tasks.
- §13 risks — emitter/token coupling mitigated by shared manglers (Task 5) + cross-file check (Task 6); iOS breaking change documented and tested (Task 4).
