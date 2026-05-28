# Design: Multi-Platform Design Token Pipeline

**Date:** 2026-05-28
**Status:** Approved design — pending implementation plan
**Source of truth:** `TOKENS V1.0.0.json` (Tokens Studio / DTCG export)

## 1. Goal & Scope

Build a **repeatable pipeline** that consumes the Figma design-token JSON and generates **idiomatic, versioned token packages** for three platforms, to be shared as a design library across StockGro apps:

- **Web** — TypeScript constants + CSS custom properties → npm package `@stockgro/design-tokens`
- **Android** — Kotlin / Jetpack Compose → Gradle module, package `com.stockgro.design.tokens` (Maven/AAR-publishable)
- **iOS** — Swift / SwiftUI → Swift Package `StockGroDesignTokens` (product/library `DesignTokens`)

**In scope:** design tokens only. **Out of scope:** UI components, Figma live sync, legacy targets (Android XML / UIKit), docs site, release automation (see §8).

**Engine:** Style Dictionary v4 + `@tokens-studio/sd-transforms`.

Re-running the pipeline when the Figma tokens change is a first-class workflow. All generated files carry an `AUTO-GENERATED — do not edit` header.

## 2. Input Analysis (verified against the file)

- **Format:** Tokens Studio export — leaf nodes use `$value` / `$type` / `$extensions`.
- **Size:** 13 token sets, **767 leaf tokens** — `color` (420), `number` (307), `text` (40).
- **References:** **503 total, all resolve** (verified, 0 unresolved). Reference syntax **drops the set-name prefix**, e.g. `{App.Indigo.600}`, `{font-size.base}`, `{spacing.s1}`.
- **Collisions:** 168 leaf-path collisions across sets (e.g. `font-family.primary`, `z-index.*`, `radius.full` exist in both Primitive and Semantic; `bg.default` exists in both Light and Dark). These are **deliberate** and resolved by token-set precedence + theme selection.
- **Layering:** Primitive sets (Colors, Typography, Motion, Spacing, Shape, Effects) are referenced by Semantic sets.
- **Theming:** `$themes` is empty; theme is encoded by set name — `Semantic/Colors/Light` and `Semantic/Colors/Dark` are parallel sets with identical paths and different values.
- **Composite typography:** `Body/MD`, `Title/L`, `Label/M`, etc. are **groups** of four sub-tokens (`font-family`, `font-size`, `line-height`, `letter-spacing`) each with its own `$type` — NOT a single `$type: typography` composite.
- **`$metadata.tokenSetOrder`** defines the 13 sets in precedence order (Primitive first, then Semantic).

## 3. The Core Problem

Style Dictionary needs a **single merged token tree per build**, but the input is one file with 13 sets and references that omit the set prefix. The pipeline must therefore:

1. **Strip the set-name wrapper** and merge each set's *contents* at the tree root, so `{App.Indigo.600}` and `{font-size.base}` resolve.
2. **Apply `tokenSetOrder` precedence** so Semantic overrides Primitive on collisions (intended Tokens Studio behavior).
3. **Produce two build permutations:**
   - `light` = all primitives + `Semantic/Colors/Light` + the remaining (theme-neutral) semantic sets
   - `dark`  = all primitives + `Semantic/Colors/Dark`  + the remaining (theme-neutral) semantic sets
   - Primitives resolve identically in both; only semantic colors differ.

`sd-transforms`' `tokens-studio` preprocessor handles `$value`/`$type`/ref/math normalization; our **custom preprocessor** sits on top to do the set-splitting and theme permutation.

## 4. Architecture & Repo Layout

Monorepo that emits publishable packages:

```
design-system/
  tokens/source.json                 # normalized copy of the source of truth
  build/                             # the generator (TypeScript)
    config.ts                        # Style Dictionary config per platform/theme
    preprocess.ts                    # split sets, apply order, build light/dark permutations
    register.ts                      # register sd-transforms + our custom transforms/formats
    transforms/                      # unit transforms (see §6)
    formats/
      css.ts
      typescript.ts
      compose.ts
      swiftui.ts
    __tests__/                       # preprocessor + reference-integrity tests
  packages/
    web/        # npm: @stockgro/design-tokens
      package.json, tsconfig.json
      src/                           # GENERATED: tokens.ts, themes, *.css
    android/    # package com.stockgro.design.tokens
      build.gradle.kts
      src/main/kotlin/com/stockgro/design/tokens/   # GENERATED
    ios/        # Swift Package StockGroDesignTokens
      Package.swift
      Sources/DesignTokens/          # GENERATED
  docs/superpowers/specs/2026-05-28-design-token-pipeline-design.md
  package.json                       # root scripts: build, test, clean, lint
```

`npm run build` runs the generator once and writes generated sources into all three packages. Each package is then independently buildable/publishable with its native toolchain.

## 5. Per-Platform Output Shape & Theming

Semantic tokens are resolved to **literal values per theme** at build time; primitives are identical across the two builds.

### Web (`@stockgro/design-tokens`)
- **CSS:** `:root { --ds-... }` (light default) + `[data-theme="dark"] { ... }` overrides + a `@media (prefers-color-scheme: dark)` block.
- **TS:** typed `primitives`, `lightTheme`, `darkTheme` objects and an exported `Tokens` type. Composite typography → `TextStyle` objects + CSS shorthand vars.

### Android (Jetpack Compose, `com.stockgro.design.tokens`)
- `Primitives` object (theme-independent).
- `SemanticColors` data class + `lightColors()` / `darkColors()` factories.
- `LocalSemanticColors` CompositionLocal and a `StockGroTheme { }` composable that selects light/dark.
- `Spacing`, `Shape`, `Typography` objects; typography → `androidx.compose.ui.text.TextStyle`.

### iOS (SwiftUI, `StockGroDesignTokens`)
- `Primitives` enum (theme-independent).
- `SemanticColors` struct with `.light` / `.dark` instances.
- A `Theme` environment provider + `stockGroTheme()` view modifier.
- `Spacing`, `Shape`, `Typography` enums; typography → `Font` + a line-spacing helper.

### Naming conventions
- CSS: `--ds-color-primary-default` (kebab, `ds` prefix)
- TS: nested camelCase objects
- Compose: PascalCase objects / camelCase vals
- Swift: camelCase static members within enums/structs

## 6. Type → Unit Transform Rules

| Token | Raw value | Web | Compose | SwiftUI |
|---|---|---|---|---|
| color | `#rrggbb` | hex / CSS var | `Color(0xFFRRGGBB)` | `Color(red:green:blue:opacity:)` |
| font-size | `16` (px) | `16px` / rem | `16.sp` | `16` (CGFloat) |
| **line-height** | `150` (**percent**) | `1.5` (unitless) | `lineHeight = fontSize × 1.5` (sp) | derived `lineSpacing` |
| letter-spacing | `0` (px) | `0px` / em | `.sp` | tracking (CGFloat) |
| font-weight | `700` | `700` | `FontWeight(700)` | `.weight(700)` |
| font-family | `"Inter"` (text) | `"Inter"` | `FontFamily(...)` | `Font.custom("Inter", ...)` |
| spacing / radius / border | px int | `px` | `.dp` | CGFloat |
| **duration** | `100` (**ms**) | `100ms` | `100` (ms Int) | `0.1` (sec Double) |
| easing | `cubic-bezier(...)` (text) | direct | `CubicBezierEasing(...)` | `.timingCurve(...)` |
| opacity | `0..1` float | float | Float | Double |
| z-index | int | int | Int | Int |

**Non-obvious conversions** (each gets a dedicated custom transform):
- **line-height** is a percentage (`150` = 1.5×); convert to a unitless multiplier on web and to an absolute `sp` line height (`fontSize × factor`) on Compose / line-spacing on SwiftUI.
- **duration** is milliseconds; keep ms on web/Compose, convert to seconds (Double) for SwiftUI.

## 7. Testing & Verification

- **Unit tests** for the preprocessor: set-splitting, `tokenSetOrder` precedence, light/dark permutation correctness, and a **"zero unresolved references"** assertion (no leftover `{...}` in any generated output).
- **Golden / snapshot tests** of generated output per platform, so a token change produces a reviewable diff.
- **Web:** `tsc` compiles the generated TypeScript as a real CI check.
- **Android / iOS:** formatting/lint checks always run. Full `gradle build` / `swift build` compilation requires those toolchains; the pipeline scaffolds buildable configs but **Kotlin/Swift cannot be compiled in the current environment** — this limitation is called out explicitly rather than claimed as passing.

## 8. Out of Scope (YAGNI)

- UI components (Button, Card, etc.) — follow-up project.
- Figma API / live token sync.
- Non-modern targets: Android XML resources, UIKit/UIColor.
- Documentation / Storybook site.
- **Release automation:** packages are fully structured and locally buildable/installable, with publish config stubbed; wiring npm/Maven/SPM release pipelines and credentials is a documented follow-up.

## 9. Key Decisions (resolved during brainstorming)

1. Scope: **tokens only**.
2. Targets: **modern stacks only** (TS+CSS / Jetpack Compose / SwiftUI).
3. Distribution: **publishable packages** in a **monorepo**.
4. Engine: **Style Dictionary + `@tokens-studio/sd-transforms`**.
5. Namespaces: `@stockgro/design-tokens`, `com.stockgro.design.tokens`, `StockGroDesignTokens`.
6. Publishing: **buildable, not auto-published**.
