# Development guide

How to set up the generator, regenerate tokens, update the source, and extend the tool.

---

## Setup

**Prerequisites:** Node.js 20+ (developed on 26) and npm. No platform toolchains (Gradle/Swift) are required to *run the generator* — only to compile the generated Kotlin/Swift downstream.

```bash
npm install      # installs the generator's dev dependencies (Style Dictionary, tsx, vitest, typescript)
```

The generator is TypeScript run directly with [`tsx`](https://github.com/privatenumber/tsx) — there is no separate compile step for `build/*.ts`.

---

## Project structure

Two halves live in this repo:

- **The generator** — `build/*.ts` (source-controlled TypeScript) + `tokens/source.json` (the input).
- **The generated packages** — `packages/web|android|ios/` (the committed output artifacts that downstream apps consume).

`build/output/` (intermediate model JSON), `node_modules/`, `.build/`, `.gradle/`, `DerivedData/`, and `.DS_Store` are git-ignored. The generated package *sources* under `packages/*/` **are** committed (they are the publishable artifacts).

See [architecture.md](architecture.md) for what each `build/*.ts` module does.

---

## Regenerating tokens

```bash
npm run build            # everything: model → web → android → ios
# or individually:
npm run build:model      # build/output/{light,dark}.model.json (+ SD smoke build)
npm run build:web        # packages/web/src/tokens.css + tokens.ts
npm run build:android    # packages/android/.../Tokens.kt
npm run build:ios        # packages/ios/Sources/DesignTokens/DesignTokens.swift
```

The build is deterministic: re-running it against an unchanged source produces byte-identical output (so a clean working tree after `npm run build` means the committed artifacts are current).

---

## Updating the source tokens

When the Figma / Tokens Studio export changes:

1. Replace `tokens/source.json` with the new normalized export (keep the same shape: `$metadata.tokenSetOrder` + the 13 sets).
2. Run `npm run build`.
3. Run `npm test` and **review the golden snapshot diffs** under `build/__tests__/golden/` — these show exactly how each platform's output changed.
4. If the diffs are expected, update the goldens (see below) and commit the regenerated `packages/*/` artifacts together with the new source.

If a new token set or category appears, update `SET_META` in `build/load.ts` (an unknown set name throws by design).

---

## Testing

```bash
npm test            # full suite (unit + golden snapshots + Web tsc gate)
npm run test:watch  # watch mode
npx vitest run build/__tests__/web.test.ts    # a single file
```

### Golden snapshots

Each platform generator has a golden test using Vitest's `toMatchFileSnapshot`, comparing freshly generated output against a committed file in `build/__tests__/golden/`. On first run the golden is created; afterwards any difference fails the test.

When a change *intentionally* alters output, refresh the goldens:

```bash
npx vitest run -u build/__tests__/<platform>.test.ts   # update snapshots
npx vitest run    build/__tests__/<platform>.test.ts   # confirm a clean pass
```

Then commit both the regenerated `packages/*/` artifact **and** the updated golden — they must stay in lock-step. (Tip: also re-run `npm run build:<platform>` so the committed package artifact matches the golden; the test only writes the golden, not the package file.)

### The Web `tsc` gate

`npm test` compiles the generated `tokens.ts` with `tsc --noEmit -p packages/web/tsconfig.json` under `strict`. This is a genuine correctness check that the emitted TypeScript is valid — never relax `strict` to make it pass; fix the emitter instead.

### Kotlin / Swift are not compiled here

There is no Gradle or Swift toolchain in this environment, so `Tokens.kt` and `DesignTokens.swift` are **not** compiled by `npm test`. Their correctness rests on golden snapshots + structural review of the generated source. Reviews specifically watch for non-compiling patterns that golden tests can't catch, e.g.:

- a generated `object`/`enum` name **shadowing an imported type** (the Compose `FontWeight` import is aliased to `ComposeFontWeight` for this reason);
- **reserved keywords** as identifiers (Swift's `swiftLet` backtick-escapes keywords like `default`);
- top-level type-name **clashes** with platform types (iOS uses `SemanticShape` to avoid SwiftUI's `Shape` protocol).

If you have the toolchains locally, verify with `gradle build` (Android) / `swift build` (iOS) before publishing.

---

## Extending the tool

### Add or change a value transform

Transforms live in the relevant `build/<platform>.ts` and are matched by **category in the token path** (not just `$type`). Example (the Compose line-height transform):

```ts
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
```

Register it in that platform's `register*Hooks()` (which is idempotent) and add its `name` to the platform's `transforms: [...]` array. Add a unit test for the transform's `transform` and `filter` directly.

### Change how a value is rendered

Rendering (units, literals, object/enum shape) happens in the platform **format** (`ds/css`, `ds/ts`, `ds/compose`, `ds/swift`). Formats walk `dictionary.allTokens` by `path`. Keep the unit decision keyed on path category, mirroring the existing `cssValue` / `composeNumber` / `swiftLeaf` helpers. After editing, refresh the golden and review the diff.

### Add a new platform

1. Create `build/<platform>.ts` exporting `toSdInput`, the custom transforms, a `register<Platform>Hooks()` guard, a custom format, and an async `build<Platform>()` (+ a CLI guard).
2. Add `build/__tests__/<platform>.test.ts` with transform unit tests, a build test with structural assertions, and a golden snapshot.
3. Scaffold `packages/<platform>/` with the native package manifest.
4. Add a `build:<platform>` script to the root `package.json` and to the aggregate `build` script.

The detailed, task-by-task plans used to build the existing generators are in `docs/superpowers/plans/` — they are a good template.

---

## Publishing

Publishing is **scaffolded but not wired** (intentional — see the design spec §8). Current state and the remaining work:

| Platform | Scaffolded | To publish |
|---|---|---|
| Web (`@stockgro/design-tokens`) | `package.json` with `exports` + `publishConfig.access` | The package currently exports raw `.ts`; add a build step to emit `.js` + `.d.ts` before `npm publish`. |
| Android (`com.stockgro.design.tokens`) | `build.gradle.kts` with a `maven-publish` stub (`groupId com.stockgro.design`, `artifactId tokens`) | Wire repository + credentials, then `gradle publish`. |
| iOS (`StockGroDesignTokens`) | `Package.swift` (library `DesignTokens`, iOS 15 / macOS 12) | Tag a release / add to a registry; consumers can already use a Git/path dependency. |

---

## Conventions

- Generated files start with an `AUTO-GENERATED … do not edit` header. Never hand-edit them — change the source or the generator and re-run the build.
- Commits follow conventional prefixes (`feat`, `fix`, `chore`, `docs`, `refactor`, `build`).
- Keep generator modules focused; reuse the shared helpers rather than duplicating unit logic.
