# Token Pipeline — Core Implementation Plan (Plan 1 of 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the shared core that loads `TOKENS V1.0.0.json`, resolves every reference into the primitive layer, and emits two fully-resolved, namespaced token trees (light + dark) that downstream platform generators consume.

**Architecture:** A small TypeScript pipeline: `load → build primitive map → resolve → assemble per-theme trees`. Primitives are self-contained and resolved first; semantic tokens resolve **against the primitive map** (never a flattened merge — that would make colliding paths like `font-family.primary` self-referential). Output trees are namespaced `primitive.*` / `semantic.*` so the 168 cross-layer path collisions cannot clash, and are fed to Style Dictionary (registered with `@tokens-studio/sd-transforms`) for a smoke build proving ingestion.

**Tech Stack:** Node.js, TypeScript, `tsx` (runner), Vitest (tests), Style Dictionary v4, `@tokens-studio/sd-transforms`.

**Scope note:** This is plan 1 of 4. Plans 2–4 (Web, Android, iOS generators) depend on the trees this plan produces and are independent of each other. See "Downstream Plans" at the end.

---

## File Structure

| File | Responsibility |
|---|---|
| `package.json` | Root workspace, deps, scripts (`build:model`, `test`) |
| `tsconfig.json` | TS config for the generator |
| `vitest.config.ts` | Test config |
| `tokens/source.json` | Normalized copy of `TOKENS V1.0.0.json` (source of truth) |
| `build/types.ts` | Shared types: `Leaf`, `ThemeTree`, set metadata |
| `build/load.ts` | Read file, split sets, map each set → `{layer, category, theme?}` |
| `build/resolve.ts` | Flatten leaves, build resolved primitive map, resolve a tree against it |
| `build/preprocess.ts` | Assemble `{ light, dark }` namespaced, fully-resolved trees |
| `build/sd.ts` | Register sd-transforms + Style Dictionary smoke build |
| `build/index.ts` | CLI entry: load → preprocess → write model JSON → smoke build |
| `build/__tests__/*.test.ts` | Unit tests per module |

---

## Task 1: Repo & tooling scaffold

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`
- Create: `tokens/source.json` (copy of the existing root JSON)
- Create: `build/__tests__/smoke.test.ts`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "@stockgro/design-tokens-workspace",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "build:model": "tsx build/index.ts",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "devDependencies": {
    "@tokens-studio/sd-transforms": "^1.2.11",
    "@types/node": "^22.10.0",
    "style-dictionary": "^4.3.0",
    "tsx": "^4.19.0",
    "typescript": "^5.7.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "esModuleInterop": true,
    "strict": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "noEmit": true,
    "types": ["node"]
  },
  "include": ["build/**/*.ts"]
}
```

- [ ] **Step 3: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['build/**/*.test.ts'],
    environment: 'node',
  },
});
```

- [ ] **Step 4: Normalize the source token file**

Run: `mkdir -p tokens && cp "TOKENS V1.0.0.json" tokens/source.json`
Expected: `tokens/source.json` exists.

- [ ] **Step 5: Install dependencies**

Run: `npm install`
Expected: `node_modules/` populated, no errors. (`node_modules/` and `build/output/` are already in `.gitignore`.)

- [ ] **Step 6: Write a smoke test to prove the toolchain runs**

`build/__tests__/smoke.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('toolchain', () => {
  it('can read the normalized source token file', () => {
    const raw = JSON.parse(readFileSync('tokens/source.json', 'utf8'));
    expect(Object.keys(raw)).toContain('$metadata');
    expect(raw['$metadata'].tokenSetOrder).toHaveLength(13);
  });
});
```

- [ ] **Step 7: Run the smoke test**

Run: `npm test`
Expected: 1 passing test.

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts tokens/source.json build/__tests__/smoke.test.ts
git commit -m "chore: scaffold token pipeline workspace and tooling"
```

---

## Task 2: Shared types

**Files:**
- Create: `build/types.ts`

- [ ] **Step 1: Write the types**

`build/types.ts`:
```ts
export type TokenType = 'color' | 'number' | 'text';

/** A resolved DTCG leaf — no `{...}` references remain in `$value`. */
export interface ResolvedLeaf {
  $value: string | number;
  $type: TokenType;
}

/** A nested DTCG tree of resolved leaves. */
export type TokenTree = { [key: string]: TokenTree | ResolvedLeaf };

/** Flattened internal representation used during resolution. */
export interface Leaf {
  value: string | number;
  type: TokenType;
}

export type Layer = 'primitive' | 'semantic';
export type Category =
  | 'colors' | 'typography' | 'motion' | 'spacing' | 'shape' | 'effects';
export type ThemeName = 'light' | 'dark';

/** One theme's fully-resolved, namespaced token tree. */
export interface ThemeTree {
  primitive: Partial<Record<Category, TokenTree>>;
  semantic: Partial<Record<Category, TokenTree>>;
}

export interface ThemeTrees {
  light: ThemeTree;
  dark: ThemeTree;
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add build/types.ts
git commit -m "feat: add shared token pipeline types"
```

---

## Task 3: Loader + set classification

**Files:**
- Create: `build/load.ts`
- Test: `build/__tests__/load.test.ts`

- [ ] **Step 1: Write the failing test**

`build/__tests__/load.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { loadTokens, SET_META } from '../load';

describe('loadTokens', () => {
  const loaded = loadTokens('tokens/source.json');

  it('returns the 13 token sets without the $ keys', () => {
    expect(Object.keys(loaded.sets)).toHaveLength(13);
    expect(Object.keys(loaded.sets).some(k => k.startsWith('$'))).toBe(false);
  });

  it('classifies a primitive color set', () => {
    expect(SET_META['Primitive/Colors/Value']).toEqual({
      layer: 'primitive', category: 'colors',
    });
  });

  it('classifies the light/dark semantic color sets with a theme', () => {
    expect(SET_META['Semantic/Colors/Light'].theme).toBe('light');
    expect(SET_META['Semantic/Colors/Dark'].theme).toBe('dark');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/load.test.ts`
Expected: FAIL — cannot find module `../load`.

- [ ] **Step 3: Implement `build/load.ts`**

```ts
import { readFileSync } from 'node:fs';
import type { Layer, Category, ThemeName } from './types';

export interface SetMeta {
  layer: Layer;
  category: Category;
  theme?: ThemeName;
}

/** Static map of every token-set name to its layer/category/theme. */
export const SET_META: Record<string, SetMeta> = {
  'Primitive/Colors/Value': { layer: 'primitive', category: 'colors' },
  'Primitive/Typography/Value': { layer: 'primitive', category: 'typography' },
  'Primitive/Motion/Value': { layer: 'primitive', category: 'motion' },
  'Primitive/Spacing/Value': { layer: 'primitive', category: 'spacing' },
  'Primitive/Shape/Value': { layer: 'primitive', category: 'shape' },
  'Primitive/Effects/Value': { layer: 'primitive', category: 'effects' },
  'Semantic/Colors/Light': { layer: 'semantic', category: 'colors', theme: 'light' },
  'Semantic/Colors/Dark': { layer: 'semantic', category: 'colors', theme: 'dark' },
  'Semantic/Typography/Value': { layer: 'semantic', category: 'typography' },
  'Semantic/Motion/Value': { layer: 'semantic', category: 'motion' },
  'Semantic/Effects/Value': { layer: 'semantic', category: 'effects' },
  'Semantic/Shape/Value': { layer: 'semantic', category: 'shape' },
  'Semantic/Spacing/Value': { layer: 'semantic', category: 'spacing' },
};

export interface LoadedSets {
  order: string[];
  sets: Record<string, unknown>;
}

export function loadTokens(path: string): LoadedSets {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  const order =
    (raw['$metadata'] as { tokenSetOrder?: string[] } | undefined)?.tokenSetOrder ??
    Object.keys(raw).filter((k) => !k.startsWith('$'));

  const sets: Record<string, unknown> = {};
  for (const key of Object.keys(raw)) {
    if (key.startsWith('$')) continue;
    if (!SET_META[key]) throw new Error(`Unknown token set: ${key}`);
    sets[key] = raw[key];
  }
  return { order, sets };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run build/__tests__/load.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add build/load.ts build/__tests__/load.test.ts
git commit -m "feat: load and classify token sets"
```

---

## Task 4: Flatten + resolved primitive map

**Files:**
- Create: `build/resolve.ts`
- Test: `build/__tests__/resolve.test.ts`

- [ ] **Step 1: Write the failing test**

`build/__tests__/resolve.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { flattenLeaves, buildPrimitiveMap } from '../resolve';
import { loadTokens } from '../load';

const { sets } = loadTokens('tokens/source.json');

describe('flattenLeaves', () => {
  it('flattens a nested tree to dotted paths, ignoring $ keys', () => {
    const tree = {
      App: { Indigo: { '600': { $value: '#5a3df0', $type: 'color' } } },
    };
    expect(flattenLeaves(tree)).toEqual({
      'App.Indigo.600': { value: '#5a3df0', type: 'color' },
    });
  });
});

describe('buildPrimitiveMap', () => {
  const map = buildPrimitiveMap(sets);

  it('resolves a literal primitive', () => {
    expect(map['font-size.base']).toEqual({ value: 16, type: 'number' });
  });

  it('contains primitive colors as concrete hex', () => {
    expect(typeof map['App.Indigo.600'].value).toBe('string');
    expect(String(map['App.Indigo.600'].value)).toMatch(/^#/);
  });

  it('resolves radius.full primitive to 9999', () => {
    expect(map['radius.full'].value).toBe(9999);
  });

  it('throws on a duplicate primitive path', () => {
    const dup = {
      'Primitive/Colors/Value': { A: { $value: '#000', $type: 'color' } },
      'Primitive/Shape/Value': { A: { $value: '#fff', $type: 'color' } },
    };
    expect(() => buildPrimitiveMap(dup)).toThrow(/Duplicate primitive path: A/);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/resolve.test.ts`
Expected: FAIL — cannot find module `../resolve`.

- [ ] **Step 3: Implement the flatten + primitive map portion of `build/resolve.ts`**

```ts
import type { Leaf, TokenType } from './types';
import { SET_META } from './load';

const PURE_REF = /^\{([^}]+)\}$/;
const ANY_REF = /\{([^}]+)\}/g;

export function flattenLeaves(
  tree: unknown,
  prefix: string[] = [],
  out: Record<string, Leaf> = {},
): Record<string, Leaf> {
  if (!tree || typeof tree !== 'object') return out;
  for (const [key, value] of Object.entries(tree as Record<string, unknown>)) {
    if (key.startsWith('$')) continue;
    if (value && typeof value === 'object' && '$value' in (value as object)) {
      const leaf = value as { $value: string | number; $type: TokenType };
      out[[...prefix, key].join('.')] = { value: leaf.$value, type: leaf.$type };
    } else if (value && typeof value === 'object') {
      flattenLeaves(value, [...prefix, key], out);
    }
  }
  return out;
}

/** Resolve a single leaf's value using `lookup` for any `{...}` references. */
export function resolveLeaf(leaf: Leaf, lookup: (path: string) => Leaf): Leaf {
  if (typeof leaf.value !== 'string') return { ...leaf };
  const pure = leaf.value.match(PURE_REF);
  if (pure) {
    const target = lookup(pure[1]);
    return { value: target.value, type: leaf.type };
  }
  if (/\{[^}]+\}/.test(leaf.value)) {
    const replaced = leaf.value.replace(ANY_REF, (_m, p: string) =>
      String(lookup(p).value),
    );
    return { value: replaced, type: leaf.type };
  }
  return { ...leaf };
}

/** Build a fully-resolved flat map of every primitive token. */
export function buildPrimitiveMap(
  sets: Record<string, unknown>,
): Record<string, Leaf> {
  const raw: Record<string, Leaf> = {};
  for (const [name, tree] of Object.entries(sets)) {
    if (SET_META[name]?.layer !== 'primitive') continue;
    for (const [path, leaf] of Object.entries(flattenLeaves(tree))) {
      if (path in raw) throw new Error(`Duplicate primitive path: ${path}`);
      raw[path] = leaf;
    }
  }
  return resolveMap(raw);
}

/** Resolve every entry in a flat map, supporting intra-map references. */
function resolveMap(raw: Record<string, Leaf>): Record<string, Leaf> {
  const resolved: Record<string, Leaf> = {};
  const inProgress = new Set<string>();

  function resolvePath(path: string): Leaf {
    if (path in resolved) return resolved[path];
    if (!(path in raw)) throw new Error(`Unresolved reference: {${path}}`);
    if (inProgress.has(path)) throw new Error(`Circular reference at {${path}}`);
    inProgress.add(path);
    const out = resolveLeaf(raw[path], resolvePath);
    inProgress.delete(path);
    resolved[path] = out;
    return out;
  }

  for (const path of Object.keys(raw)) resolvePath(path);
  return resolved;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run build/__tests__/resolve.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add build/resolve.ts build/__tests__/resolve.test.ts
git commit -m "feat: flatten leaves and build resolved primitive map"
```

---

## Task 5: Resolve a tree against the primitive map

**Files:**
- Modify: `build/resolve.ts` (add `resolveTreeAgainstPrimitives`)
- Test: `build/__tests__/resolve-tree.test.ts`

- [ ] **Step 1: Write the failing test**

`build/__tests__/resolve-tree.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { buildPrimitiveMap, resolveTreeAgainstPrimitives } from '../resolve';
import { loadTokens } from '../load';

const { sets } = loadTokens('tokens/source.json');
const primitiveMap = buildPrimitiveMap(sets);

describe('resolveTreeAgainstPrimitives', () => {
  it('resolves the colliding font-family.primary to the primitive (not circular)', () => {
    const tree = sets['Semantic/Typography/Value'] as Record<string, unknown>;
    const resolved = resolveTreeAgainstPrimitives(tree, primitiveMap) as any;
    expect(resolved['font-family'].primary.$value).toBe('Inter');
  });

  it('resolves a semantic color to a concrete hex matching its primitive', () => {
    const tree = sets['Semantic/Colors/Light'] as Record<string, unknown>;
    const resolved = resolveTreeAgainstPrimitives(tree, primitiveMap) as any;
    expect(resolved.primary.default.$value).toBe(primitiveMap['App.Indigo.600'].value);
  });

  it('throws if a reference targets something not in the primitive map', () => {
    const tree = { x: { $value: '{not.a.primitive}', $type: 'number' } };
    expect(() => resolveTreeAgainstPrimitives(tree, primitiveMap)).toThrow(
      /not a primitive/,
    );
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/resolve-tree.test.ts`
Expected: FAIL — `resolveTreeAgainstPrimitives` is not exported.

- [ ] **Step 3: Add `resolveTreeAgainstPrimitives` to `build/resolve.ts`**

Append to `build/resolve.ts`:
```ts
import type { TokenTree, ResolvedLeaf } from './types';

/**
 * Walk a token tree and resolve every leaf's references against the
 * primitive map. Semantic tokens only ever reference primitives, so this
 * cannot be circular even for colliding paths like `font-family.primary`.
 */
export function resolveTreeAgainstPrimitives(
  tree: unknown,
  primitiveMap: Record<string, Leaf>,
): TokenTree {
  const lookup = (path: string): Leaf => {
    const hit = primitiveMap[path];
    if (!hit) throw new Error(`Reference {${path}} is not a primitive`);
    return hit;
  };

  function walk(node: unknown): TokenTree | ResolvedLeaf {
    if (node && typeof node === 'object' && '$value' in (node as object)) {
      const leaf = node as { $value: string | number; $type: TokenType };
      const resolved = resolveLeaf({ value: leaf.$value, type: leaf.$type }, lookup);
      return { $value: resolved.value, $type: leaf.$type };
    }
    const out: TokenTree = {};
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key.startsWith('$')) continue;
      out[key] = walk(value);
    }
    return out;
  }

  return walk(tree) as TokenTree;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run build/__tests__/resolve-tree.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add build/resolve.ts build/__tests__/resolve-tree.test.ts
git commit -m "feat: resolve semantic trees against the primitive map"
```

---

## Task 6: Assemble per-theme trees

**Files:**
- Create: `build/preprocess.ts`
- Test: `build/__tests__/preprocess.test.ts`

- [ ] **Step 1: Write the failing test**

`build/__tests__/preprocess.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { buildThemeTrees, assertNoUnresolved } from '../preprocess';

const trees = buildThemeTrees('tokens/source.json');

describe('buildThemeTrees', () => {
  it('produces identical primitive layers for light and dark', () => {
    expect(trees.light.primitive).toEqual(trees.dark.primitive);
  });

  it('produces different semantic colors per theme', () => {
    const light = (trees.light.semantic.colors as any).bg.default.$value;
    const dark = (trees.dark.semantic.colors as any).bg.default.$value;
    expect(light).not.toBe(dark);
  });

  it('omits the inactive theme color set from each tree', () => {
    // semantic.colors exists, but no nested "Light"/"Dark" wrapper leaks through
    expect((trees.light.semantic.colors as any).Light).toBeUndefined();
    expect((trees.light.semantic.colors as any).Dark).toBeUndefined();
  });

  it('leaves zero unresolved references in either theme', () => {
    expect(() => assertNoUnresolved(trees.light)).not.toThrow();
    expect(() => assertNoUnresolved(trees.dark)).not.toThrow();
  });

  it('keeps composite typography groups intact', () => {
    const md = (trees.light.semantic.typography as any).Body.MD;
    expect(md['font-size'].$value).toBe(16);
    expect(md['line-height'].$value).toBe(150);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/preprocess.test.ts`
Expected: FAIL — cannot find module `../preprocess`.

- [ ] **Step 3: Implement `build/preprocess.ts`**

```ts
import { loadTokens, SET_META } from './load';
import { buildPrimitiveMap, resolveTreeAgainstPrimitives, flattenLeaves } from './resolve';
import type { ThemeTree, ThemeTrees, ThemeName, TokenTree } from './types';

export function buildThemeTrees(path: string): ThemeTrees {
  const { sets } = loadTokens(path);
  const primitiveMap = buildPrimitiveMap(sets);

  // Primitive layer is theme-independent; resolve each primitive set in place.
  const primitive: ThemeTree['primitive'] = {};
  for (const [name, tree] of Object.entries(sets)) {
    const meta = SET_META[name];
    if (meta?.layer !== 'primitive') continue;
    primitive[meta.category] = resolveTreeAgainstPrimitives(tree, primitiveMap);
  }

  const semanticFor = (theme: ThemeName): ThemeTree['semantic'] => {
    const semantic: ThemeTree['semantic'] = {};
    for (const [name, tree] of Object.entries(sets)) {
      const meta = SET_META[name];
      if (meta?.layer !== 'semantic') continue;
      if (meta.theme && meta.theme !== theme) continue; // drop the other theme's colors
      semantic[meta.category] = resolveTreeAgainstPrimitives(tree, primitiveMap);
    }
    return semantic;
  };

  return {
    light: { primitive, semantic: semanticFor('light') },
    dark: { primitive, semantic: semanticFor('dark') },
  };
}

/** Throw if any resolved leaf still contains a `{...}` reference. */
export function assertNoUnresolved(tree: ThemeTree): void {
  for (const layer of [tree.primitive, tree.semantic]) {
    for (const category of Object.values(layer)) {
      const leaves = flattenLeaves(category as TokenTree);
      for (const [path, leaf] of Object.entries(leaves)) {
        if (typeof leaf.value === 'string' && /\{[^}]+\}/.test(leaf.value)) {
          throw new Error(`Unresolved reference at ${path}: ${leaf.value}`);
        }
      }
    }
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run build/__tests__/preprocess.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add build/preprocess.ts build/__tests__/preprocess.test.ts
git commit -m "feat: assemble fully-resolved per-theme token trees"
```

---

## Task 7: Style Dictionary smoke build

**Files:**
- Create: `build/sd.ts`
- Test: `build/__tests__/sd.test.ts`

- [ ] **Step 1: Write the failing test**

`build/__tests__/sd.test.ts`:
```ts
import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { buildThemeTrees } from '../preprocess';
import { smokeBuild } from '../sd';

describe('smokeBuild', () => {
  beforeAll(async () => {
    rmSync('build/output', { recursive: true, force: true });
    const trees = buildThemeTrees('tokens/source.json');
    await smokeBuild(trees.light, 'light.sd.json');
  });

  it('writes a JSON file Style Dictionary could ingest', () => {
    expect(existsSync('build/output/light.sd.json')).toBe(true);
  });

  it('contains resolved values and no leftover references', () => {
    const text = readFileSync('build/output/light.sd.json', 'utf8');
    expect(text).not.toMatch(/\{[A-Za-z]/); // no `{App...}` style refs
    expect(text).toContain('#'); // at least one resolved hex color
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/sd.test.ts`
Expected: FAIL — cannot find module `../sd`.

- [ ] **Step 3: Implement `build/sd.ts`**

```ts
import StyleDictionary from 'style-dictionary';
import { register } from '@tokens-studio/sd-transforms';
import type { ThemeTree } from './types';

let registered = false;
function ensureRegistered(): void {
  if (registered) return;
  register(StyleDictionary);
  registered = true;
}

/**
 * Build a flat JSON dump of a resolved theme tree via Style Dictionary.
 * Proves SD ingests our namespaced DTCG model; later plans add real platforms.
 */
export async function smokeBuild(tree: ThemeTree, destination: string): Promise<void> {
  ensureRegistered();
  const sd = new StyleDictionary({
    tokens: tree as unknown as Record<string, unknown>,
    usesDtcg: true,
    log: { verbosity: 'silent' },
    platforms: {
      json: {
        transforms: ['attribute/cti', 'name/kebab'],
        buildPath: 'build/output/',
        files: [{ destination, format: 'json' }],
      },
    },
  });
  await sd.buildAllPlatforms();
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run build/__tests__/sd.test.ts`
Expected: PASS (2 tests). If `format: 'json'` is unavailable in the installed SD version, use `'json/nested'` — both are built-in dump formats.

- [ ] **Step 5: Commit**

```bash
git add build/sd.ts build/__tests__/sd.test.ts
git commit -m "feat: add Style Dictionary smoke build over resolved trees"
```

---

## Task 8: CLI entry + build script

**Files:**
- Create: `build/index.ts`
- Test: `build/__tests__/index.test.ts`

- [ ] **Step 1: Write the failing test**

`build/__tests__/index.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';

describe('build:model CLI', () => {
  it('writes both theme models and SD smoke output', () => {
    rmSync('build/output', { recursive: true, force: true });
    execSync('npx tsx build/index.ts', { stdio: 'pipe' });

    expect(existsSync('build/output/light.model.json')).toBe(true);
    expect(existsSync('build/output/dark.model.json')).toBe(true);

    const light = JSON.parse(readFileSync('build/output/light.model.json', 'utf8'));
    expect(light.primitive).toBeDefined();
    expect(light.semantic.colors).toBeDefined();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/index.test.ts`
Expected: FAIL — `build/index.ts` does not exist.

- [ ] **Step 3: Implement `build/index.ts`**

```ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildThemeTrees, assertNoUnresolved } from './preprocess';
import { smokeBuild } from './sd';

async function main(): Promise<void> {
  const trees = buildThemeTrees('tokens/source.json');
  assertNoUnresolved(trees.light);
  assertNoUnresolved(trees.dark);

  mkdirSync('build/output', { recursive: true });
  writeFileSync('build/output/light.model.json', JSON.stringify(trees.light, null, 2));
  writeFileSync('build/output/dark.model.json', JSON.stringify(trees.dark, null, 2));

  await smokeBuild(trees.light, 'light.sd.json');
  await smokeBuild(trees.dark, 'dark.sd.json');

  console.log('Built resolved token model (light + dark) and SD smoke output.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run build/__tests__/index.test.ts`
Expected: PASS (1 test).

- [ ] **Step 5: Run the full suite + the build**

Run: `npm test && npm run build:model`
Expected: all tests pass; console prints "Built resolved token model…".

- [ ] **Step 6: Commit**

```bash
git add build/index.ts build/__tests__/index.test.ts
git commit -m "feat: add token model build CLI entrypoint"
```

---

## Self-Review

- **Spec coverage (core portions):** §2 input analysis → Tasks 3–6; §3 core problem (layer-aware resolution, theme permutation, namespacing to avoid the 168 collisions) → Tasks 4–6; engine = Style Dictionary + sd-transforms → Task 7. Per-platform output (§5), transform table (§6), packaging (§4 packages, §8) are intentionally deferred to Plans 2–4.
- **Placeholder scan:** none — every step contains complete code or an exact command.
- **Type consistency:** `Leaf`, `ResolvedLeaf`, `TokenTree`, `ThemeTree`, `ThemeTrees`, `SET_META`, `flattenLeaves`, `resolveLeaf`, `buildPrimitiveMap`, `resolveTreeAgainstPrimitives`, `buildThemeTrees`, `assertNoUnresolved`, `smokeBuild` are defined once and referenced consistently across tasks.

---

## Downstream Plans (to be written next)

Each consumes `buildThemeTrees()` from this core and is independent of the others. Each adds custom Style Dictionary transforms (per the §6 transform table) + a custom format + a buildable package, with golden-snapshot tests.

- **Plan 2 — Web** (`@stockgro/design-tokens`): CSS custom properties (`:root` + `[data-theme="dark"]` + `prefers-color-scheme`) and typed TS objects (`primitives`, `lightTheme`, `darkTheme`, `Tokens` type); typography composites → `TextStyle` objects; `tsc` compile check in CI.
- **Plan 3 — Android** (`com.stockgro.design.tokens`, Jetpack Compose): `Primitives` object, `SemanticColors` data class + `lightColors()`/`darkColors()`, `LocalSemanticColors` + `StockGroTheme {}`, `Spacing`/`Shape`/`Typography` objects, typography → `TextStyle`; Gradle module (Maven-publishable). Compile only if a Gradle toolchain is present.
- **Plan 4 — iOS** (`StockGroDesignTokens`, SwiftUI): `Primitives` enum, `SemanticColors` struct with `.light`/`.dark`, `Theme` environment + `stockGroTheme()` modifier, `Spacing`/`Shape`/`Typography` enums, typography → `Font` + line-spacing helper; Swift Package. Compile only if a Swift toolchain is present.

**Cross-platform transform notes carried into Plans 2–4:**
- line-height is a **percentage** (150 ⇒ 1.5×): unitless multiplier on web; absolute `sp` (`fontSize × factor`) computed in the typography format on Compose; `lineSpacing` on SwiftUI.
- duration is **ms**: keep ms on web/Compose, convert to **seconds (Double)** on SwiftUI.
- color hex ⇒ `Color(0xFFRRGGBB)` (Compose) / `Color(red:green:blue:opacity:)` (SwiftUI).
