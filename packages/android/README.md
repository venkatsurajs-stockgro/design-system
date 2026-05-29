# com.stockgro.design.tokens

StockGro design tokens for **Android / Jetpack Compose** — primitives, themed semantic colors, and typed Compose objects.

> Generated from `tokens/source.json` by `build/android.ts` into `src/main/kotlin/com/stockgro/design/tokens/Tokens.kt`. Do not edit by hand — see the [repo README](../../README.md) and [architecture](../../docs/architecture.md).
>
> **Note:** this Kotlin is not compiled in the generator's CI (no Gradle/Kotlin toolchain). It is verified by golden snapshots + review; run `gradle build` locally before publishing.

## What's inside `Tokens.kt`

| Symbol | Purpose |
|---|---|
| `object Primitives` | Theme-independent raw values (`Primitives.Colors.App.Indigo.…`, `Primitives.Typography.FontSize.…`, etc.) |
| `data class SemanticColors` | All semantic colors as `Color` fields (e.g. `bgDefault`, `primaryDefault`) |
| `fun lightColors()` / `fun darkColors()` | Per-theme `SemanticColors` factories |
| `val LocalSemanticColors` | `CompositionLocal` holding the active `SemanticColors` |
| `@Composable fun StockGroTheme(darkTheme = isSystemInDarkTheme()) { … }` | Provides the right colors to its content |
| `object SemanticSpacing` / `object SemanticShape` / `object SemanticTypography` | Semantic spacing, shape, and `TextStyle`s (`Semantic*`-prefixed to avoid clashing with Compose's `Shape`) |

Package: `com.stockgro.design.tokens` · publish coordinates (stubbed): `com.stockgro.design:tokens:1.0.0`.

## Setup

The module lives at `packages/android/` with a `build.gradle.kts` (Compose library, `minSdk 24`, `compileSdk 34`). Until it's published to a Maven repo, include it as a local module:

```kotlin
// settings.gradle.kts
include(":design-tokens")
project(":design-tokens").projectDir = file("../design-system/packages/android")
```
```kotlin
// app/build.gradle.kts
dependencies { implementation(project(":design-tokens")) }
```

Once published (see [development.md → Publishing](../../docs/development.md#publishing)):

```kotlin
dependencies { implementation("com.stockgro.design:tokens:1.0.0") }
```

---

## Usage

Wrap your app in `StockGroTheme` (it picks light/dark from the system by default), then read semantic colors from the CompositionLocal:

```kotlin
import androidx.compose.runtime.Composable
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.ui.unit.dp
import com.stockgro.design.tokens.*

@Composable
fun App() {
    StockGroTheme {                // or StockGroTheme(darkTheme = true) { … }
        val colors = LocalSemanticColors.current
        Text(
            text = "Hello",
            color = colors.textPrimary,
            style = SemanticTypography.bodyMD,
        )
    }
}
```

Reference tokens directly where you don't need theming:

```kotlin
Primitives.Colors.App.Indigo._600        // Color(0xFF411EDD)   (digit-leading keys get a `_` prefix)
SemanticSpacing.Padding._12              // 12.dp                (padding/margin keys are numeric)
SemanticShape.Radius.full                // 9999.dp  (use RoundedCornerShape(SemanticShape.Radius._12))
SemanticTypography.titleL                // TextStyle(fontSize = 18.sp, fontWeight = ComposeFontWeight(600), lineHeight = 22.5.sp, …)
```

### Value conventions

- **Colors** → `Color(0xFFRRGGBB)`. The `FontWeight` import is aliased as `ComposeFontWeight` inside the file (to avoid shadowing the `Primitives.Typography.FontWeight` group) — you still consume normal `Color`/`TextStyle`.
- **Dimensions** (spacing, radius, border) → `.dp`; **font-size / letter-spacing** → `.sp`.
- **Typography** composites → `androidx.compose.ui.text.TextStyle` with absolute `lineHeight` (computed as `fontSize × multiplier`, rounded). `Title`/`Label` carry `fontWeight`; `Body` does not.
- **duration** → `Int` milliseconds; **opacity** → `Float`; **z-index** → `Int`.

> The semantic `Body.Weight.*` aliases and the top-level `semantic.typography.font-family` are not emitted as standalone Compose symbols (only composite `TextStyle`s are). See the plan's "Known limitation" note if you need them.
