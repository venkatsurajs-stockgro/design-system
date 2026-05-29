# Component Pipeline — Design

Date: 2026-05-29
Status: Approved (pending spec review)

## 1. Goal

Extend the existing design-token pipeline to also build **primitive component style tables**
(Button now; TextField, Label, etc. later) from Figma-exported component JSON, emitting
per-platform outputs that **reference the existing token layer** rather than duplicating values.

This is the same shape of problem the token pipeline already solves — resolve references, then
emit per platform — one layer up: components reference *semantic tokens*.

### Non-goals
- Generating component *source* (the actual `Button.tsx` / `@Composable` widget / SwiftUI `View`
  with rendering and interaction). We emit **style tables**; the consuming app writes each widget
  once, reading these tables.
- Parsing arbitrary Figma node trees (frames, auto-layout, layers). Input is a structured
  component-token JSON, described below.
- A new platform set. We target the existing three: web, Android, iOS.

## 2. Input format

One JSON file per component under `tokens/components/*.json` (the provided
`buttons-tokens.json` becomes `tokens/components/button.json`). Each file's top-level key is the
component name. Below the name is **arbitrary axis nesting** (any depth), bottoming out in a
**slot dict** whose values are string references to semantic tokens, or `null`.

Example (Button): `Button → Variant → Size → State → slots`.

```jsonc
{
  "Button": {
    "Primary": { "Small": { "Default": {
      "background": "primary/default",
      "label": "primary/fg",
      "border": "border/default",
      "focusRing": null,
      "paddingX": "padding/16",
      "paddingY": "padding/8",
      "gap": "margin/6",
      "radius": "radius/4",
      "fontSize": "Label/M/font-size",
      "lineHeight": "Label/M/line-height",
      "letterSpacing": "Label/M/letter-spacing"
    }, "Hover": { /* … */ } } }
  }
}
```

Key properties of the reference notation (verified against the real sample):
- References are **slash-paths without a category prefix** (e.g. `primary/default`, `padding/16`).
  The category is **implied by the slot name**, not the reference.
- Every reference in the sample resolves against the existing `Semantic/*` tokens — including
  `error/bg/pressed`, `neutral/bg/disabled`, and `Label/M|L`.
- Slots may be `null` (e.g. `focusRing`, some `background`) — meaning "no value".
- Axis *values* are present (`Primary`, `Small`, `Default`) but axis *names* (variant/size/state)
  are **not** in the JSON.
- The three typography slots within one state may reference **different scales**: Button's
  Medium/Large states use `Label/L` for `fontSize`/`lineHeight` but `Label/M` for
  `letterSpacing`. Typography slots must therefore be resolved **independently**, not as one bundle.

## 3. Architecture

A sibling pipeline under `build/components/`, mirroring the existing token core/emitter split.
The core does the semantic work once (resolve + validate into a platform-neutral model); thin
emitters render per platform.

```
build/components/
  types.ts      ComponentModel + ResolvedSlot types
  load.ts       glob tokens/components/*.json  (drop-in: filename ⇒ component)
  slots.ts      SLOT_CATEGORY map + per-component axis-name config
  resolve.ts    raw JSON → ComponentModel (resolve refs vs semantic trees, validate)
  refs.ts       per-platform tokenRef(category, path) → accessor expression string
  web.ts        ComponentModel → packages/web/src/components/<name>.ts
  android.ts    ComponentModel → packages/android/.../components/<Name>.kt
  ios.ts        ComponentModel → packages/ios/Sources/DesignTokens/Components/<Name>.swift
  index.ts      build all components × all platforms
build/__tests__/components/...
```

Components depend on token outputs existing, so component build steps run after token build steps.

## 4. Data model (platform-neutral)

```ts
type SlotCategory = 'colors' | 'spacing' | 'shape' | 'typography';

interface ResolvedSlot {
  slot: string;            // 'background'
  category: SlotCategory;  // from SLOT_CATEGORY
  path: string[];          // semantic source path, e.g. ['primary','default']
  themeDependent: boolean; // category === 'colors'
}

// Tree mirrors the JSON nesting verbatim (any depth).
// A node is a LEAF (a state's slots) when all its values are string|null; else an axis level.
type StyleTree = { [key: string]: StyleTree } | ResolvedSlot[];

interface ComponentModel {
  name: string;     // 'Button'
  axes: string[];   // axis names from config, e.g. ['variant','size','state']; [] if unconfigured
  tree: StyleTree;
}
```

The verbatim-nesting model is what makes the engine generic across components with different
axes and slots.

## 5. Resolver and validation

1. Resolve the semantic trees **once** via the existing `buildThemeTrees('tokens/source.json')`.
   Flatten `light.semantic.{colors,spacing,shape,typography}` (reuse `flattenLeaves`) into
   `validPaths: Record<SlotCategory, Set<string>>`. (Light vs dark differ only in color *values*,
   not in which paths exist, so light is sufficient for path validation.)
2. Walk each component's nesting. A node whose values are all string/null is a slot dict (leaf);
   otherwise recurse. For every `(slot, ref)` in a leaf:
   - `ref === null` → omit the slot.
   - `category = SLOT_CATEGORY[slot]` — **throw** if unmapped:
     `Unknown slot '<slot>' in '<component>' — add it to SLOT_CATEGORY`.
   - `path = ref.split('/')`; **throw** if `validPaths[category]` lacks `path.join('/')`:
     `Unresolved component reference: <component> … <slot>='<ref>' (not in semantic <category>)`.
   - emit `ResolvedSlot { slot, category, path, themeDependent: category === 'colors' }`.

This is the same fail-loud contract as the token pipeline's `assertNoUnresolved`, and it catches
Figma drift (renamed/removed semantic tokens) at build time rather than producing broken output.

### SLOT_CATEGORY (initial, from the Button sample)

```ts
const SLOT_CATEGORY: Record<string, SlotCategory> = {
  background: 'colors', label: 'colors', border: 'colors', focusRing: 'colors',
  paddingX: 'spacing', paddingY: 'spacing', gap: 'spacing',
  radius: 'shape',
  fontSize: 'typography', lineHeight: 'typography', letterSpacing: 'typography',
};
```

New components add their slots here (one line each). An unmapped slot fails loudly — intentional.

## 6. Per-platform reference mapping (`refs.ts`)

The token emitters structure each category differently, so `tokenRef(category, path)` is
per-platform and **reuses the token emitters' name-mangling** so generated references resolve to
real emitted symbols. To guarantee this stays in lockstep, the currently module-private
name-mangling helpers in `build/web.ts`, `build/android.ts`, `build/ios.ts` are **extracted and
exported** (or moved to small shared helpers) and imported by both the token and component emitters.

| Category | Web (CSS var) | Android | iOS |
|---|---|---|---|
| colors (theme-dependent) | `var(--ds-semantic-colors-primary-default)` | `colors.primaryDefault` (from `LocalSemanticColors.current`) | `colors.primaryDefault` (from a `SemanticColors` instance) |
| spacing | `var(--ds-semantic-spacing-padding-16)` | `SemanticSpacing.Padding._16` | `SemanticSpacing.Padding.v16` |
| shape | `var(--ds-semantic-shape-radius-4)` | `SemanticShape.Radius._4` | `SemanticShape.Radius.v4` |
| typography | separate vars `…-label-m-font-size`, `…-line-height`, `…-letter-spacing` | `SemanticTypography.labelM.fontSize` / `.lineHeight` / `.letterSpacing` (Compose `TextStyle` props) | `SemanticTypography.labelM.fontSize` / `.lineHeight` / `.letterSpacing` (after the enhancement in §7) |

Notes:
- Web colors and spacing/shape/typography all self-theme via CSS vars — no theme parameter needed.
- Android colors require composition context (`LocalSemanticColors.current`), so the Android
  accessor is a `@Composable` function (see §8).
- iOS colors come from a `SemanticColors` instance; a free function cannot read `@Environment`, so
  the iOS accessor takes the theme as a parameter (see §8).

## 7. iOS token-emitter enhancement (granular typography)

**Problem.** The iOS token emitter currently collapses typography into an opaque
`Font` (`SemanticTypography.labelM = Font.custom("Inter", size: 12).weight(.semibold)`) plus a
separate `labelMLineSpacing: CGFloat`, and **drops letter-spacing entirely**. There is no numeric
`fontSize` or `letterSpacing` to reference, and the opaque `Font` cannot be recombined to express
Button's mixed-scale states (L size + M tracking). Web already exposes granular vars; Android's
`TextStyle` already exposes `.fontSize`/`.lineHeight`/`.letterSpacing`.

**Decision (chosen): enhance the iOS token typography output to expose granular numeric leaves**,
so component references are by-reference and uniform across all three platforms, and the
previously-dropped letter-spacing is recovered.

**Shape.** Expose each scale as a value with member access mirroring Android:
`SemanticTypography.labelM.fontSize`, `.lineHeight`, `.letterSpacing` (all `CGFloat`), plus
`.font` (the existing `Font`) and `.lineSpacing` for existing consumers. Concretely, a small
`TypographyStyle` struct per scale:

```swift
public struct TypographyStyle {
  public let font: Font
  public let fontSize: CGFloat
  public let lineHeight: CGFloat     // unitless multiplier, consistent with web's value
  public let letterSpacing: CGFloat  // points
  public let lineSpacing: CGFloat    // derived; retained for existing call sites
}
public enum SemanticTypography {
  public static let labelM = TypographyStyle(font: Font.custom("Inter", size: 12).weight(.semibold),
    fontSize: 12, lineHeight: 1.2, letterSpacing: 1, lineSpacing: 2.4)
  // … all scales
}
```

This changes the iOS typography surface (it was a flat `Font` + `*LineSpacing`). Since the iOS
package was just generated and has no external consumers, the breaking change is acceptable; the
existing `.font`/`.lineSpacing` data is preserved on the struct to ease any migration. The iOS
token generator's golden tests are updated accordingly. `lineHeight` is emitted as the same value
web uses (unitless multiplier) to keep cross-platform token semantics aligned; how a consumer
applies it is up to the consumer.

## 8. Emitter outputs (concrete)

### Web — `packages/web/src/components/button.ts`
Static nested `as const` object; fully typed; no theme parameter (CSS vars self-theme).

```ts
// AUTO-GENERATED by build/components/web.ts — do not edit.
export const button = { primary: { medium: { default: {
  background: "var(--ds-semantic-colors-primary-default)",
  label:      "var(--ds-semantic-colors-primary-fg)",
  border:     "var(--ds-semantic-colors-border-default)",
  paddingX:   "var(--ds-semantic-spacing-padding-20)",
  paddingY:   "var(--ds-semantic-spacing-padding-12)",
  gap:        "var(--ds-semantic-spacing-margin-6)",
  radius:     "var(--ds-semantic-shape-radius-4)",
  fontSize:   "var(--ds-semantic-typography-label-l-font-size)",
  lineHeight: "var(--ds-semantic-typography-label-l-line-height)",
  letterSpacing: "var(--ds-semantic-typography-label-m-letter-spacing)",
}, hover: { /* … */ } } } } as const;

export type ButtonStyle = (typeof button)['primary']['medium']['default'];
```
Null slots are omitted (optional in the derived type).

### Android — `packages/android/.../components/Button.kt`
Colors need composition context, so a `@Composable` accessor + typed enums. Non-color slots use
static refs.

```kotlin
// AUTO-GENERATED by build/components/android.ts — do not edit.
data class ButtonStyle(
  val background: Color?, val label: Color?, val border: Color?, val focusRing: Color?,
  val paddingX: Dp, val paddingY: Dp, val gap: Dp, val radius: Dp,
  val fontSize: TextUnit, val lineHeight: TextUnit, val letterSpacing: TextUnit,
)
enum class ButtonVariant { Primary, Secondary, Tertiary, Destructive }
enum class ButtonSize { Small, Medium, Large }
enum class ButtonState { Default, Hover, Pressed, Focus, Disabled }

@Composable
fun buttonStyle(variant: ButtonVariant, size: ButtonSize, state: ButtonState): ButtonStyle {
  val colors = LocalSemanticColors.current
  return when (variant) {
    ButtonVariant.Primary -> when (size) {
      ButtonSize.Medium -> when (state) {
        ButtonState.Default -> ButtonStyle(
          background = colors.primaryDefault, label = colors.primaryFg,
          border = colors.borderDefault, focusRing = null,
          paddingX = SemanticSpacing.Padding._20, paddingY = SemanticSpacing.Padding._12,
          gap = SemanticSpacing.Margin._6, radius = SemanticShape.Radius._4,
          fontSize = SemanticTypography.labelL.fontSize,
          lineHeight = SemanticTypography.labelL.lineHeight,
          letterSpacing = SemanticTypography.labelM.letterSpacing,
        )
        /* … */
      } /* … */
    } /* … */
  }
}
```
Null color slots → `null`. (Non-color slots are never null in the sample.)

### iOS — `packages/ios/Sources/DesignTokens/Components/Button.swift`
Free functions can't read `@Environment`, so the accessor takes the theme as a parameter.

```swift
// AUTO-GENERATED by build/components/ios.ts — do not edit.
public struct ButtonStyle {
  public let background: Color?; public let label: Color?
  public let border: Color?; public let focusRing: Color?
  public let paddingX: CGFloat; public let paddingY: CGFloat
  public let gap: CGFloat; public let radius: CGFloat
  public let fontSize: CGFloat; public let lineHeight: CGFloat; public let letterSpacing: CGFloat
}
public enum Button {
  public enum Variant { case primary, secondary, tertiary, destructive }
  public enum Size { case small, medium, large }
  public enum State { case `default`, hover, pressed, focus, disabled }

  public static func style(_ colors: SemanticColors,
                           variant: Variant, size: Size, state: State) -> ButtonStyle {
    switch (variant, size, state) {
    case (.primary, .medium, .default):
      return ButtonStyle(
        background: colors.primaryDefault, label: colors.primaryFg,
        border: colors.borderDefault, focusRing: nil,
        paddingX: SemanticSpacing.Padding.v20, paddingY: SemanticSpacing.Padding.v12,
        gap: SemanticSpacing.Margin.v6, radius: SemanticShape.Radius.v4,
        fontSize: SemanticTypography.labelL.fontSize,
        lineHeight: SemanticTypography.labelL.lineHeight,
        letterSpacing: SemanticTypography.labelM.letterSpacing)
    /* … */
    }
  }
}
// consumer: @Environment(\.stockGroColors) var colors
//           let s = Button.style(colors, variant: .primary, size: .medium, state: .default)
```

## 9. Axis names (config)

The JSON has axis values but not axis names, which native typed enums need. A one-line-per-component
entry in `slots.ts` supplies them:

```ts
const AXIS_NAMES: Record<string, string[]> = { button: ['variant', 'size', 'state'] };
```

The engine stays generic (any nesting depth); adding a component is: drop its JSON in
`tokens/components/`, add its slots to `SLOT_CATEGORY`, and add one `AXIS_NAMES` line. Web doesn't
require axis names (string-key `as const`) but uses them for nicer key casing when present.

## 10. Build wiring

- New scripts: `build:components:web`, `build:components:android`, `build:components:ios`, each
  `tsx build/components/<platform>.ts`.
- `npm run build` runs token builds first, then the component builds (components reference token
  outputs / symbols).
- Outputs land in a `components/` folder inside each existing package; no new packages or modules.

## 11. Testing strategy (vitest, matching existing golden-file style)

- **Resolver unit tests:** slot→category mapping; null-slot omission; **throws** on unknown slot;
  **throws** on unresolved reference; correct `themeDependent` flagging; arbitrary nesting depth.
- **Golden output tests:** full generated `button.ts` / `Button.kt` / `Button.swift` for the real
  sample, compared against committed golden files.
- **Cross-file integration check (key safety net):** every token symbol referenced by a component
  output must exist in the corresponding generated token file. Implemented by enumerating the
  emitted token symbols per platform (we generate them) and asserting the component's referenced
  set is a subset. This fails CI on component/token drift.
- **Web type check:** `tsc` over `button.ts` together with `tokens.ts` to prove the references
  type-check against the real token module.
- **iOS enhancement tests:** update the iOS token generator golden tests for the new granular
  `TypographyStyle` shape.

## 12. Scope

- **Build now:** the generic engine end-to-end, wired and golden-tested for **Button** (the only
  real sample), plus the iOS granular-typography token enhancement it depends on.
- **Later (no engine changes):** TextField, Label, etc. — each is: add JSON + `SLOT_CATEGORY`
  slots + one `AXIS_NAMES` line.

## 13. Risks / notes

- **Emitter/token coupling:** the component emitters must mirror each platform token emitter's
  naming *and* structure. Mitigated by extracting/sharing the name-mangling helpers and by the
  cross-file integration check (§11).
- **iOS typography breaking change:** acceptable now (freshly generated, no external consumers);
  existing `.font`/`.lineSpacing` retained on the new struct.
- **Multi-component-per-file:** supported (top-level keys = component names) but unused by the
  current sample; default expectation is one component per file.
