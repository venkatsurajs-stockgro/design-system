# Token Pipeline — Web Generator (Plan 2 of 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate the `@stockgro/design-tokens` npm package — CSS custom properties (light default + `[data-theme="dark"]` + `prefers-color-scheme`) and typed TypeScript objects (`primitives`, `lightTheme`, `darkTheme`, `Tokens` type) — from the resolved trees produced by the core (`buildThemeTrees()`).

**Architecture:** Plain Style Dictionary v4 driven by **our own** custom value transforms + custom formats. `sd-transforms` is *not* used here: the core already resolved every reference, so there is nothing left to preprocess. We feed SD a single merged tree per build — `{ primitive, semantic (light), semanticDark: { colors } }` — so one build has both themes' data. Formats reconstruct nested objects from `dictionary.allTokens` by `path`, partitioning on `path[0]` (`primitive` / `semantic` / `semanticDark`). Units are decided by **category in the path** (the model only has `color` / `text` / `number` `$type`s), e.g. a `number` under `duration` is ms, under `line-height` is a percent, otherwise a px dimension.

**Tech Stack:** Node.js, TypeScript, `tsx`, Vitest (golden snapshots via `toMatchFileSnapshot`), Style Dictionary v4.4.

**Depends on:** Plan 1 (core). Independent of Plans 3 (Android) and 4 (iOS).

**Verified model facts** (from `build/output/light.model.json`): `$type`s are `color` (`#rrggbb`, 6-digit, no alpha), `text`, `number`. Light vs dark differ **only** in `semantic.colors`. Line-heights are percent (100–200 ⇒ ÷100 ⇒ 1.0–2.0). Durations are ms (0,100,200,300,500,700). Typography composites (`semantic.typography.Body.MD`, `Title.*`, `Label.*`) are groups of `font-family` / `font-size` / `line-height` / `letter-spacing`.

---

## File Structure

| File | Responsibility |
|---|---|
| `packages/web/package.json` | npm package `@stockgro/design-tokens` manifest |
| `packages/web/tsconfig.json` | Strict TS config used to compile the generated `tokens.ts` as a CI check |
| `build/web.ts` | The whole web generator: SD-input helper, leaf collection, naming helpers, the `ds/web/line-height` transform, the `ds/css` + `ds/ts` formats, `buildWeb()`, and a CLI guard |
| `packages/web/src/tokens.css` | GENERATED — CSS custom properties |
| `packages/web/src/tokens.ts` | GENERATED — typed token objects + `Tokens` type |
| `build/__tests__/web.test.ts` | Build + value assertions + golden snapshots + `tsc` compile check |
| `build/__tests__/golden/*` | Committed golden snapshots of generated output |

---

## Task 1: Scaffold the web package

**Files:**
- Create: `packages/web/package.json`, `packages/web/tsconfig.json`

- [ ] **Step 1: Create `packages/web/package.json`**

```json
{
  "name": "@stockgro/design-tokens",
  "version": "1.0.0",
  "description": "StockGro design tokens for web (CSS custom properties + typed TS).",
  "type": "module",
  "main": "src/tokens.ts",
  "types": "src/tokens.ts",
  "exports": {
    ".": "./src/tokens.ts",
    "./css": "./src/tokens.css"
  },
  "files": ["src"],
  "sideEffects": ["*.css"],
  "publishConfig": {
    "access": "public"
  }
}
```

- [ ] **Step 2: Create `packages/web/tsconfig.json`**

This config is used only to type-check the generated `tokens.ts` as a real CI gate (spec §7).

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true
  },
  "include": ["src/**/*.ts"]
}
```

- [ ] **Step 3: Commit**

```bash
git add packages/web/package.json packages/web/tsconfig.json
git commit -m "chore: scaffold @stockgro/design-tokens web package"
```

---

## Task 2: SD-input helper + line-height transform

**Files:**
- Create: `build/web.ts` (first portion)
- Test: `build/__tests__/web.test.ts` (first portion)

- [ ] **Step 1: Write the failing test**

`build/__tests__/web.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { toSdInput, webLineHeight } from '../web';
import { buildThemeTrees } from '../preprocess';

describe('toSdInput', () => {
  const input = toSdInput(buildThemeTrees('tokens/source.json')) as any;

  it('merges primitives, light semantic, and dark colors under one root', () => {
    expect(input.primitive.colors).toBeDefined();
    expect(input.semantic.colors.bg.default.$value).toBe('#f9f9f9');
    expect(input.semanticDark.colors.bg.default.$value).not.toBe('#f9f9f9');
  });

  it('carries only colors in the dark namespace', () => {
    expect(Object.keys(input.semanticDark)).toEqual(['colors']);
  });
});

describe('webLineHeight transform', () => {
  it('converts a percent line-height to a unitless multiplier', () => {
    expect(webLineHeight.transform({ $value: 150 } as any, {} as any, {} as any)).toBe(1.5);
    expect(webLineHeight.transform({ $value: 100 } as any, {} as any, {} as any)).toBe(1);
  });

  it('matches only line-height tokens', () => {
    expect(webLineHeight.filter!({ path: ['semantic', 'typography', 'Body', 'MD', 'line-height'] } as any, {} as any)).toBe(true);
    expect(webLineHeight.filter!({ path: ['primitive', 'spacing', 'spacing', 's1'] } as any, {} as any)).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run build/__tests__/web.test.ts`
Expected: FAIL — cannot find module `../web`.

- [ ] **Step 3: Implement the first portion of `build/web.ts`**

```ts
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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run build/__tests__/web.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add build/web.ts build/__tests__/web.test.ts
git commit -m "feat(web): add SD-input merge and line-height transform"
```

---

## Task 3: CSS format + buildWeb (CSS portion)

**Files:**
- Modify: `build/web.ts` (add leaf collection, naming helpers, `ds/css` format, `buildWeb`)
- Modify: `build/__tests__/web.test.ts` (add CSS tests)

- [ ] **Step 1: Add the failing CSS tests**

Append to `build/__tests__/web.test.ts`:
```ts
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { buildWeb } from '../web';

describe('buildWeb → tokens.css', () => {
  let css = '';
  beforeAll(async () => {
    rmSync('packages/web/src', { recursive: true, force: true });
    await buildWeb();
    css = readFileSync('packages/web/src/tokens.css', 'utf8');
  });

  it('writes the file with the auto-generated header', () => {
    expect(existsSync('packages/web/src/tokens.css')).toBe(true);
    expect(css).toMatch(/AUTO-GENERATED/);
  });

  it('emits namespaced primitive and semantic vars under :root', () => {
    expect(css).toContain('--ds-primitive-colors-app-indigo-600: #411edd;');
    expect(css).toContain('--ds-semantic-colors-primary-default: #411edd;');
  });

  it('converts line-height to a unitless multiplier and adds px/ms units', () => {
    expect(css).toMatch(/--ds-semantic-typography-body-md-line-height: 1\.5;/);
    expect(css).toMatch(/--ds-primitive-typography-font-size-base: 16px;/);
    expect(css).toMatch(/--ds-primitive-motion-duration-fast: 100ms;/);
  });

  it('overrides only semantic colors in the dark blocks', () => {
    expect(css).toMatch(/\[data-theme="dark"\] \{/);
    expect(css).toMatch(/@media \(prefers-color-scheme: dark\)/);
    // dark block sets the semantic color var name (not a "semanticdark" name)
    expect(css).toMatch(/\[data-theme="dark"\] \{[^}]*--ds-semantic-colors-bg-default:/s);
  });

  it('leaves zero unresolved references', () => {
    expect(css).not.toMatch(/\{[A-Za-z]/);
  });

  it('matches the committed golden snapshot', async () => {
    await expect(css).toMatchFileSnapshot('./golden/tokens.css');
  });
});
```

Add `beforeAll` to the existing vitest import at the top of the file:
```ts
import { describe, it, expect, beforeAll } from 'vitest';
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run build/__tests__/web.test.ts`
Expected: FAIL — `buildWeb` is not exported.

- [ ] **Step 3: Add leaf collection, naming, CSS format, and `buildWeb` to `build/web.ts`**

Append to `build/web.ts`:
```ts
import type { Dictionary, TransformedToken } from 'style-dictionary/types';
import { fileURLToPath } from 'node:url';
import { buildThemeTrees } from './preprocess';

interface LeafView {
  path: string[];
  value: string | number;
  type: string;
}

function leaves(dictionary: Dictionary): LeafView[] {
  return dictionary.allTokens.map((t: TransformedToken) => ({
    path: t.path,
    value: (t.$value ?? t.value) as string | number,
    type: (t.$type ?? t.type) as string,
  }));
}

function kebab(s: string): string {
  return s
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[\s_]+/g, '-')
    .toLowerCase();
}

const HEADER = '/* AUTO-GENERATED by build/web.ts — do not edit. */\n';

function cssVarName(path: string[]): string {
  const segs = path[0] === 'semanticDark' ? ['semantic', ...path.slice(1)] : path;
  return '--ds-' + segs.map(kebab).join('-');
}

function cssValue(l: LeafView): string {
  if (l.type === 'color' || l.type === 'text') return String(l.value);
  if (l.path.includes('line-height')) return String(l.value); // already a multiplier
  if (l.path.includes('duration')) return `${l.value}ms`;
  if (l.path.includes('opacity') || l.path.includes('z-index') || l.path.includes('font-weight')) {
    return String(l.value);
  }
  return `${l.value}px`;
}

function cssBlock(selector: string, ls: LeafView[], indent = '  '): string {
  const body = ls.map((l) => `${indent}${cssVarName(l.path)}: ${cssValue(l)};`).join('\n');
  return `${selector} {\n${body}\n}`;
}

export const cssFormat = {
  name: 'ds/css',
  format: ({ dictionary }: { dictionary: Dictionary }): string => {
    const all = leaves(dictionary);
    const root = all.filter((l) => l.path[0] === 'primitive' || l.path[0] === 'semantic');
    const darkColors = all.filter((l) => l.path[0] === 'semanticDark');

    const rootBlock = cssBlock(':root', root);
    const dataThemeBlock = cssBlock('[data-theme="dark"]', darkColors);
    const mediaBlock =
      `@media (prefers-color-scheme: dark) {\n` +
      cssBlock('  :root:not([data-theme="light"])', darkColors, '    ') +
      `\n}`;

    return [HEADER, rootBlock, dataThemeBlock, mediaBlock].join('\n\n') + '\n';
  },
};

export async function buildWeb(): Promise<void> {
  registerWebHooks();
  StyleDictionary.registerFormat(cssFormat);
  const trees = buildThemeTrees('tokens/source.json');
  const sd = new StyleDictionary({
    tokens: toSdInput(trees) as unknown as DesignTokens,
    usesDtcg: true,
    log: { verbosity: 'silent' },
    platforms: {
      web: {
        transforms: ['ds/web/line-height'],
        buildPath: 'packages/web/src/',
        files: [{ destination: 'tokens.css', format: 'ds/css' }],
      },
    },
  });
  await sd.buildAllPlatforms();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  buildWeb()
    .then(() => console.log('Built web tokens.'))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
```

Note: register the format inside `buildWeb` (not only in `registerWebHooks`) so the format is available whenever a build runs.

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run build/__tests__/web.test.ts`
Expected: PASS. The golden test creates `build/__tests__/golden/tokens.css` on first run.

- [ ] **Step 5: Commit (include the new golden)**

```bash
git add build/web.ts build/__tests__/web.test.ts build/__tests__/golden/tokens.css
git commit -m "feat(web): emit CSS custom properties with light/dark theming"
```

---

## Task 4: TypeScript format

**Files:**
- Modify: `build/web.ts` (add TS key/value helpers, nested emitter, `ds/ts` format, second file entry)
- Modify: `build/__tests__/web.test.ts` (add TS tests)

- [ ] **Step 1: Add the failing TS tests**

Append to `build/__tests__/web.test.ts`:
```ts
describe('buildWeb → tokens.ts', () => {
  let ts = '';
  beforeAll(async () => {
    await buildWeb();
    ts = readFileSync('packages/web/src/tokens.ts', 'utf8');
  });

  it('exports primitives, lightTheme, darkTheme and a Tokens type', () => {
    expect(ts).toMatch(/export const primitives = \{/);
    expect(ts).toMatch(/export const lightTheme = \{/);
    expect(ts).toMatch(/export const darkTheme = \{/);
    expect(ts).toMatch(/export type Tokens = typeof lightTheme;/);
  });

  it('camelCases keys, quotes hex strings, keeps dimensions numeric', () => {
    expect(ts).toMatch(/primary: \{\s*default: "#411edd"/);
    expect(ts).toMatch(/fontSize: 16/);
    expect(ts).toMatch(/lineHeight: 1\.5/);
  });

  it('gives light and dark different semantic colors', () => {
    const light = ts.match(/lightTheme = (\{[\s\S]*?\}) as const;/)?.[1] ?? '';
    const dark = ts.match(/darkTheme = (\{[\s\S]*?\}) as const;/)?.[1] ?? '';
    expect(light).not.toBe(dark);
  });

  it('matches the committed golden snapshot', async () => {
    await expect(ts).toMatchFileSnapshot('./golden/tokens.ts');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run build/__tests__/web.test.ts`
Expected: FAIL — `tokens.ts` does not exist / `ds/ts` format unknown.

- [ ] **Step 3: Add the TS emitter + format to `build/web.ts`**

Append to `build/web.ts`:
```ts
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

function camel(s: string): string {
  return s
    .replace(/[-_\s]+(.)?/g, (_m, c: string | undefined) => (c ? c.toUpperCase() : ''))
    .replace(/^([A-Z])/, (m) => m.toLowerCase());
}

function tsKey(raw: string): string {
  const c = camel(raw);
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(c) ? c : JSON.stringify(raw);
}

function tsValue(l: LeafView): string {
  return l.type === 'color' || l.type === 'text' ? JSON.stringify(String(l.value)) : String(l.value);
}

function emitTs(node: Nested, indent: string): string {
  const lines = ['{'];
  for (const [key, value] of Object.entries(node)) {
    const k = tsKey(key);
    lines.push(
      isLeaf(value)
        ? `${indent}  ${k}: ${tsValue(value)},`
        : `${indent}  ${k}: ${emitTs(value, indent + '  ')},`,
    );
  }
  lines.push(`${indent}}`);
  return lines.join('\n');
}

export const tsFormat = {
  name: 'ds/ts',
  format: ({ dictionary }: { dictionary: Dictionary }): string => {
    const all = leaves(dictionary);
    const primitives = nest(all.filter((l) => l.path[0] === 'primitive'), 1);
    const lightSemantic = nest(all.filter((l) => l.path[0] === 'semantic'), 1);
    const darkSemantic: Nested = { ...lightSemantic };
    darkSemantic.colors = (nest(all.filter((l) => l.path[0] === 'semanticDark'), 1).colors as Nested) ?? {};

    return (
      '// AUTO-GENERATED by build/web.ts — do not edit.\n\n' +
      `export const primitives = ${emitTs(primitives, '')} as const;\n\n` +
      `export const lightTheme = ${emitTs(lightSemantic, '')} as const;\n\n` +
      `export const darkTheme = ${emitTs(darkSemantic, '')} as const;\n\n` +
      'export type Tokens = typeof lightTheme;\n' +
      'export type ThemeName = "light" | "dark";\n'
    );
  },
};
```

Register the TS format and add its file entry. In `buildWeb`, change the format registration and the `files` array:
```ts
  StyleDictionary.registerFormat(cssFormat);
  StyleDictionary.registerFormat(tsFormat);
```
and
```ts
        files: [
          { destination: 'tokens.css', format: 'ds/css' },
          { destination: 'tokens.ts', format: 'ds/ts' },
        ],
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run build/__tests__/web.test.ts`
Expected: PASS. Golden `build/__tests__/golden/tokens.ts` is created on first run.

- [ ] **Step 5: Commit**

```bash
git add build/web.ts build/__tests__/web.test.ts build/__tests__/golden/tokens.ts
git commit -m "feat(web): emit typed TypeScript token objects"
```

---

## Task 5: tsc compile gate + build script

**Files:**
- Modify: `build/__tests__/web.test.ts` (add a `tsc` compile check)
- Modify: `package.json` (root) — add `build:web`

- [ ] **Step 1: Add the failing compile test**

Append to `build/__tests__/web.test.ts`:
```ts
import { execSync } from 'node:child_process';

describe('generated tokens.ts compiles', () => {
  it('passes tsc --noEmit under strict mode', async () => {
    await buildWeb();
    expect(() =>
      execSync('npx tsc --noEmit -p packages/web/tsconfig.json', { stdio: 'pipe' }),
    ).not.toThrow();
  });
});
```

- [ ] **Step 2: Run to verify current state**

Run: `npx vitest run build/__tests__/web.test.ts`
Expected: PASS if the generated TS is valid. If `tsc` reports errors, fix the emitter (`emitTs`/`tsKey`/`tsValue`) until it compiles — do not relax `strict`.

- [ ] **Step 3: Add the root `build:web` script**

Modify `package.json` (root) `scripts` — add:
```json
    "build:web": "tsx build/web.ts",
```

- [ ] **Step 4: Run the script end-to-end**

Run: `npm run build:web`
Expected: prints "Built web tokens." and rewrites `packages/web/src/tokens.css` + `tokens.ts`.

- [ ] **Step 5: Run the whole suite**

Run: `npm test`
Expected: all tests pass (core + web).

- [ ] **Step 6: Commit**

```bash
git add package.json build/__tests__/web.test.ts packages/web/src/tokens.css packages/web/src/tokens.ts
git commit -m "feat(web): add build:web script and generated CI compile gate"
```

---

## Self-Review

- **Spec coverage:** §5 Web (CSS `:root` + `[data-theme="dark"]` + `prefers-color-scheme`; TS `primitives`/`lightTheme`/`darkTheme`/`Tokens`) → Tasks 3–4. §6 transforms: line-height %→multiplier (Task 2 transform), font-size/spacing→px and duration→ms (`cssValue`, Task 3). §7: golden snapshots (Tasks 3–4), `tsc` compile gate (Task 5), zero-unresolved assertion (Task 3). Auto-generated header (Tasks 3–4). §4 package layout `packages/web/` (Task 1).
- **Placeholder scan:** none — every step has complete code or an exact command.
- **Type consistency:** `LeafView`, `Nested`, `toSdInput`, `webLineHeight`, `registerWebHooks`, `leaves`, `kebab`, `camel`, `tsKey`, `tsValue`, `cssVarName`, `cssValue`, `cssBlock`, `cssFormat`, `tsFormat`, `emitTs`, `nest`, `isLeaf`, `buildWeb` are each defined once and referenced consistently.
- **Note on theming:** dark output reuses the *light* semantic color variable names (the `semanticDark` namespace is renamed back to `semantic` in `cssVarName` and overwrites `darkTheme.colors`), so consumers toggle `data-theme` / OS preference without new names.

---

## Follow-ups (out of scope for this plan)

- An aggregate root `build` script (`build:model && build:web && build:android && build:ios`) should be wired once all four plans land — left out here to keep the three platform plans independent.
- npm publish wiring/credentials (`publishConfig` is stubbed) — documented follow-up per spec §8.
