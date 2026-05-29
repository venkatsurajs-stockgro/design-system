# StockGro Design Tokens

A repeatable pipeline that turns a single Figma / Tokens Studio export into **idiomatic, versioned design-token packages for three platforms** — Web, Android (Jetpack Compose), and iOS (SwiftUI).

One source of truth (`tokens/source.json`) → one command (`npm run build`) → three platform packages with light & dark themes, fully resolved to literal values.

```
tokens/source.json ──▶ core resolver ──▶ resolved light/dark trees ──┬──▶ @stockgro/design-tokens        (Web: CSS + TS)
   (Tokens Studio /                                                  ├──▶ com.stockgro.design.tokens     (Android: Compose)
    DTCG export)                                                     └──▶ StockGroDesignTokens           (iOS: SwiftUI)
```

---

## What's in the box

| Platform | Package | Output | Consumer guide |
|---|---|---|---|
| **Web** | `@stockgro/design-tokens` | `packages/web/src/tokens.css` + `tokens.ts` | [packages/web/README.md](packages/web/README.md) |
| **Android** | `com.stockgro.design.tokens` | `packages/android/.../Tokens.kt` (Gradle module) | [packages/android/README.md](packages/android/README.md) |
| **iOS** | `StockGroDesignTokens` | `packages/ios/Sources/DesignTokens/DesignTokens.swift` (SPM) | [packages/ios/README.md](packages/ios/README.md) |

Each package ships **primitives** (theme-independent) and **semantic** tokens resolved to concrete values for both **light** and **dark** themes.

---

## Quick start

**Prerequisites:** Node.js 20+ (developed on 26) and npm.

```bash
git clone <repo-url> design-system
cd design-system
npm install          # install the generator's dev dependencies
npm run build        # generate all three platform packages
npm test             # run the full test suite (unit + golden snapshots)
```

After `npm run build` the generated files under `packages/*/` are refreshed in place.

---

## Commands

| Command | What it does |
|---|---|
| `npm run build` | Run the whole pipeline: model → web → android → ios |
| `npm run build:model` | Resolve the source into `build/output/{light,dark}.model.json` (+ a Style Dictionary smoke build) |
| `npm run build:web` | Generate the Web package (`tokens.css`, `tokens.ts`) |
| `npm run build:android` | Generate the Android Compose `Tokens.kt` |
| `npm run build:ios` | Generate the iOS SwiftUI `DesignTokens.swift` |
| `npm test` | Run all Vitest tests (unit + golden snapshots + the Web `tsc` compile gate) |
| `npm run test:watch` | Vitest in watch mode |

---

## Repository layout

```
design-system/
├── tokens/source.json          # SOURCE OF TRUTH — normalized Tokens Studio / DTCG export
├── build/                      # the generator (TypeScript, run with tsx)
│   ├── load.ts                 # read the file, classify the 13 token sets
│   ├── resolve.ts              # flatten leaves, build the resolved primitive map, resolve trees
│   ├── preprocess.ts           # assemble fully-resolved light/dark trees (buildThemeTrees)
│   ├── types.ts                # shared types (Leaf, TokenTree, ThemeTree, …)
│   ├── sd.ts                   # Style Dictionary smoke build (proves SD ingestion)
│   ├── index.ts                # `build:model` entrypoint → build/output/*.model.json
│   ├── web.ts                  # `build:web`  — CSS + TS generator
│   ├── android.ts              # `build:android` — Jetpack Compose generator
│   ├── ios.ts                  # `build:ios`  — SwiftUI generator
│   └── __tests__/              # unit tests + golden snapshots (build/__tests__/golden/)
├── packages/                   # GENERATED, publishable packages (one per platform)
│   ├── web/                    # @stockgro/design-tokens
│   ├── android/                # com.stockgro.design.tokens (Gradle module)
│   └── ios/                    # StockGroDesignTokens (Swift Package)
├── docs/                       # documentation, design spec, and implementation plans
└── build/output/              # GENERATED model JSON (git-ignored)
```

---

## How it works (in one paragraph)

The input is one Tokens Studio file containing 13 token sets whose references drop the set-name prefix (e.g. `{App.Indigo.600}`). The **core** loads those sets, builds a fully-resolved map of every *primitive*, then resolves every *semantic* token against that map — producing two namespaced, fully-resolved trees (`light` and `dark`) where the only difference is semantic colors. Each **platform generator** feeds those trees into Style Dictionary with its own custom value transforms (units, color literals) and a custom format that emits idiomatic source for that platform. See **[docs/architecture.md](docs/architecture.md)** for the full design.

---

## Documentation

- **[docs/architecture.md](docs/architecture.md)** — how the pipeline works: input analysis, the resolution model, namespacing, the per-platform Style Dictionary approach, transforms, and the testing strategy.
- **[docs/development.md](docs/development.md)** — setup, regenerating tokens, updating the source, golden snapshots, and how to extend the tool (add a transform / format / platform).
- **Consumer guides:** [Web](packages/web/README.md) · [Android](packages/android/README.md) · [iOS](packages/ios/README.md)
- **Design spec & plans:** `docs/superpowers/specs/` and `docs/superpowers/plans/`.

---

## Status & caveats

- **Kotlin and Swift are not compiled in this repo's CI** (no Gradle/Swift toolchain). Their generators are verified by golden snapshots + structural review, and the generated files are reviewed for validity — but a real `gradle build` / `swift build` is a downstream step. The Web TypeScript **is** compile-checked (`tsc`) as part of `npm test`.
- **Publishing is scaffolded, not wired.** Packages are locally buildable/installable; npm/Maven/SPM release automation and credentials are a documented follow-up. See [docs/development.md](docs/development.md#publishing).
- Generated files carry an `AUTO-GENERATED — do not edit` header. Edit the source tokens or the generator, then re-run `npm run build`.
