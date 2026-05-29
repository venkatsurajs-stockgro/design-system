# Architecture

How the token pipeline turns one Tokens Studio export into three platform packages.

> For the original design rationale and decision log, see `docs/superpowers/specs/2026-05-28-design-token-pipeline-design.md`. This document describes the **implemented** system.

---

## 1. Pipeline overview

```
                         ┌───────────────────────── core (build/) ─────────────────────────┐
 tokens/source.json ──▶  load.ts  ──▶  resolve.ts  ──▶  preprocess.ts  ──▶  ThemeTrees       │
 (13 sets, refs that     classify     primitive map     assemble light/dark   { light, dark }│
  drop the set prefix)   each set      + resolve trees   namespaced trees                    │
                         └──────────────────────────────────────────────────────┬───────────┘
                                                                                 │ buildThemeTrees()
                        ┌────────────────────────────────────────────────────────┼────────────────────────┐
                        ▼                                ▼                          ▼
                  build/web.ts                    build/android.ts            build/ios.ts
              (Style Dictionary +             (Style Dictionary +         (Style Dictionary +
               custom transforms +             custom transforms +         custom transforms +
               ds/css + ds/ts formats)         ds/compose format)          ds/swift format)
                        │                                │                          │
                        ▼                                ▼                          ▼
            packages/web/src/                 packages/android/.../        packages/ios/Sources/
            tokens.css, tokens.ts             Tokens.kt                    DesignTokens/DesignTokens.swift
```

The split is deliberate: the **core** does all the hard semantic work (reference resolution, theme permutation, collision-safe namespacing) exactly once, and each **platform generator** only worries about *how to render already-resolved values* idiomatically.

---

## 2. Input analysis

The source is a **Tokens Studio / DTCG** export (`tokens/source.json`, a normalized copy of `TOKENS V1.0.0.json`). Verified properties:

- **13 token sets**, listed in precedence order under `$metadata.tokenSetOrder` (primitives first, then semantics).
- **767 leaf tokens** — `color` (420), `number` (307), `text` (40). Leaves use `$value` / `$type`.
- **503 references, all resolve** (0 unresolved). Reference syntax **drops the set-name prefix**: `{App.Indigo.600}`, `{font-size.base}`, `{spacing.s1}`.
- **168 leaf-path collisions** across sets — the *same* dotted path exists in more than one set (e.g. `font-family.primary`, `radius.full`, `z-index.*` exist in both Primitive and Semantic; `bg.default` exists in both Light and Dark). These are intentional and resolved by layer + theme selection.
- **Theming is encoded by set name**, not `$themes` (which is empty): `Semantic/Colors/Light` and `Semantic/Colors/Dark` are parallel sets with identical paths and different values.
- **Composite typography** (`Body/MD`, `Title/L`, `Label/M`, …) are *groups* of sub-tokens (`font-family`, `font-size`, `line-height`, `letter-spacing`, and — for Title/Label — `font-weight`), each with its own `$type`. They are **not** a single `$type: typography` composite.

### The 13 sets

| Layer | Sets |
|---|---|
| Primitive | Colors, Typography, Motion, Spacing, Shape, Effects (`Primitive/*/Value`) |
| Semantic | Colors **Light**, Colors **Dark**, Typography, Motion, Effects, Shape, Spacing |

`build/load.ts` holds the static `SET_META` map classifying every set as `{ layer, category, theme? }`.

---

## 3. The core problem & resolution model

References drop the set prefix, so `{App.Indigo.600}` must resolve against the *merged contents* of the primitive sets — but a naive flat merge would be wrong, because of the 168 collisions (e.g. `font-family.primary` exists in both a primitive and a semantic set, which would make it self-referential).

The core solves this with a **two-layer, layer-aware resolution**:

1. **Build a resolved primitive map** (`buildPrimitiveMap`, `build/resolve.ts`). Flatten every *primitive* set to dotted paths (`App.Indigo.600 → #411edd`), then resolve any intra-primitive references. Duplicate primitive paths throw; circular references throw. The result is a flat map of every primitive → concrete value.

2. **Resolve each semantic tree against the primitive map** (`resolveTreeAgainstPrimitives`). Semantic tokens only ever reference primitives, so resolving them against the *primitive map* (never a flattened merge of everything) means colliding paths like `font-family.primary` resolve to the primitive — no self-reference, no circularity.

3. **Assemble per-theme trees** (`buildThemeTrees`, `build/preprocess.ts`). Primitives are theme-independent and resolved once. For each theme, the theme-neutral semantic sets plus the matching `Semantic/Colors/{Light|Dark}` set are resolved and assembled. `assertNoUnresolved` then guarantees zero `{...}` references remain.

### Namespacing — why `primitive.*` / `semantic.*`

The output trees are namespaced by layer so the 168 cross-layer path collisions cannot clash downstream:

```jsonc
// build/output/light.model.json  (shape)
{
  "primitive": { "colors": {…}, "typography": {…}, "motion": {…}, "spacing": {…}, "shape": {…}, "effects": {…} },
  "semantic":  { "colors": {…}, "typography": {…}, "motion": {…}, "effects": {…}, "shape": {…}, "spacing": {…} }
}
```

A leaf looks like `{ "$value": "#411edd", "$type": "color" }` after resolution. `light` and `dark` differ **only** in `semantic.colors`; everything else is identical between the two trees.

### Core module map

| File | Responsibility |
|---|---|
| `build/types.ts` | `Leaf`, `ResolvedLeaf`, `TokenTree`, `ThemeTree`, `ThemeTrees`, `Layer`, `Category`, `ThemeName` |
| `build/load.ts` | `loadTokens(path)` + `SET_META` — read the file, drop `$`-keys, classify the 13 sets |
| `build/resolve.ts` | `flattenLeaves`, `resolveLeaf`, `buildPrimitiveMap`, `resolveTreeAgainstPrimitives` |
| `build/preprocess.ts` | `buildThemeTrees(path)` → `{ light, dark }`; `assertNoUnresolved(tree)` |
| `build/sd.ts` | `smokeBuild` — proves Style Dictionary ingests the namespaced DTCG model |
| `build/index.ts` | `build:model` CLI — writes `build/output/{light,dark}.model.json` + SD smoke output |

---

## 4. Platform generators

All three generators share one strategy:

1. **Plain Style Dictionary v4** with **our own** custom transforms + format. `@tokens-studio/sd-transforms` is *not* used downstream — the core already resolved every reference, so there is nothing left to preprocess.
2. **One merged SD input per build** (`toSdInput`): light vs dark differ only in semantic colors, so the input is
   ```js
   { primitive: light.primitive, semantic: light.semantic, semanticDark: { colors: dark.semantic.colors } }
   ```
   built with `usesDtcg: true`. A single build therefore carries both themes' data.
3. **Custom value transforms** convert the non-obvious cases (see §5). They are matched by **category in the token path** because the model's only `$type`s are `color` / `text` / `number` — the *unit* of a `number` depends on its category (a number under `duration` is ms; under `line-height` is a percent; otherwise a px dimension).
4. **A custom format** reconstructs nested structures from `dictionary.allTokens` by `path`, partitioning on `path[0]` (`primitive` / `semantic` / `semanticDark`), and emits idiomatic source.
5. **Golden snapshot tests** lock the output so any token change produces a reviewable diff.

### 5. Type → unit transform rules

| Token (raw) | Web | Compose (Android) | SwiftUI (iOS) |
|---|---|---|---|
| color `#rrggbb` | hex / CSS var | `Color(0xFFRRGGBB)` | `Color(red:green:blue:opacity:)` (3-dp) |
| font-size `16` | `16px` | `16.sp` | `16` (CGFloat) |
| **line-height `150` (percent)** | `1.5` (unitless) | absolute `(fontSize × 1.5).sp` in the `TextStyle` | `lineSpacing = fontSize × (1.5 − 1)` |
| letter-spacing | `px` | `.sp` | CGFloat |
| font-weight `700` | `700` | `ComposeFontWeight(700)` | `.weight(.bold)` (on the Font) |
| font-family `"Inter"` | `"Inter"` | (omitted from `TextStyle` — needs a `FontFamily` resource) | `Font.custom("Inter", …)` |
| spacing / radius / border (px) | `px` | `.dp` | CGFloat |
| **duration `100` (ms)** | `100ms` | `100` (Int ms) | `0.1` (seconds, Double) |
| opacity `0..1` | float | `Float` | Double |
| z-index (int) | int | Int | Int |

**Dedicated custom transforms** exist for the genuinely non-obvious conversions: percent **line-height** → unitless multiplier (all platforms), **duration** ms → seconds (SwiftUI only), and **color** hex → the platform color literal.

### Per-platform output & theming

- **Web** (`build/web.ts` → `ds/css`, `ds/ts`):
  - `tokens.css`: `:root { --ds-… }` (primitives + light semantic) + `[data-theme="dark"] { … }` overrides + a `@media (prefers-color-scheme: dark)` block. Dark vars **reuse the light variable names** (the `semanticDark` namespace is renamed back to `semantic`), so consumers toggle a `data-theme` attribute or rely on the OS preference.
  - `tokens.ts`: typed `primitives`, `lightTheme`, `darkTheme` `as const` objects + `Tokens` / `ThemeName` types. Compile-checked with `tsc` in CI.
- **Android** (`build/android.ts` → `ds/compose`): a `Primitives` object, a `SemanticColors` data class with `lightColors()` / `darkColors()` factories, a `LocalSemanticColors` CompositionLocal + `StockGroTheme { }` composable, and `SemanticSpacing` / `SemanticShape` / `SemanticTypography` objects (typography → `TextStyle`).
- **iOS** (`build/ios.ts` → `ds/swift`): a `Primitives` enum, a `SemanticColors` struct with `.light` / `.dark`, a `Theme` environment (`EnvironmentValues.stockGroColors` + a `stockGroTheme(_:)` `View` modifier), and `SemanticSpacing` / `SemanticShape` / `SemanticTypography` enums (typography → `Font` + a line-spacing helper).
- On both Android and iOS the top-level semantic groups are `Semantic*`-prefixed so they don't clash with the platform's own `Shape` type/protocol.

---

## 6. Testing strategy

- **Unit tests** for the core: set classification, leaf flattening, the resolved primitive map (incl. duplicate/circular detection), resolving colliding semantic paths, theme permutation, and a **zero-unresolved-references** assertion.
- **Golden snapshot tests** per platform (Vitest `toMatchFileSnapshot`, committed under `build/__tests__/golden/`). The build runs against the real source tokens, so a token change surfaces as a reviewable golden diff.
- **Targeted assertions** alongside the goldens lock specific behaviors (e.g. line-height becomes a unitless multiplier; dark colors differ from light; `font-weight` is emitted for Title/Label; Swift reserved words are backtick-escaped).
- **Web `tsc` gate**: `npm test` compiles the generated `tokens.ts` under `strict` mode (`packages/web/tsconfig.json`) — a real correctness check that the emitted TypeScript is valid.
- **Kotlin / Swift are not compiled here** (no toolchain). Their correctness rests on golden snapshots + structural review of the generated source. This is an explicit limitation, not a silent skip — see [development.md](development.md).

The full suite is **70 tests across 10 files**.
