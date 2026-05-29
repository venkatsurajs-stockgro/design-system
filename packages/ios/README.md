# StockGroDesignTokens

StockGro design tokens for **iOS / SwiftUI** — primitives, themed semantic colors, and a `Theme` environment, as a Swift Package.

> Generated from `tokens/source.json` by `build/ios.ts` into `Sources/DesignTokens/DesignTokens.swift`. Do not edit by hand — see the [repo README](../../README.md) and [architecture](../../docs/architecture.md).
>
> **Note:** this Swift is not compiled in the generator's CI (no Swift toolchain). It is verified by golden snapshots + review; run `swift build` locally before publishing.

## What's inside `DesignTokens.swift`

| Symbol | Purpose |
|---|---|
| `enum Primitives` | Theme-independent raw values (`Primitives.Colors.App.Indigo.…`, `Primitives.Typography.FontSize.…`, etc.) |
| `struct SemanticColors` + `.light` / `.dark` | Semantic colors as `Color` fields, with the two theme instances |
| `EnvironmentValues.stockGroColors` | The active `SemanticColors` in the environment |
| `View.stockGroTheme(_:)` | Inject a `SemanticColors` into the environment |
| `enum SemanticSpacing` / `SemanticShape` / `SemanticTypography` | Semantic spacing, shape, and `Font`s (+ line-spacing helpers) |

Package: `StockGroDesignTokens` · library product: **`DesignTokens`** · platforms: iOS 15+, macOS 12+.

> The top-level semantic enums are `Semantic*`-prefixed so `SemanticShape` does not clash with SwiftUI's `Shape` protocol.

## Setup

Swift Package Manager. Point at the package directory (`packages/ios/`) or a Git URL:

```swift
// Package.swift
dependencies: [
    .package(path: "../design-system/packages/ios"),
    // or: .package(url: "https://…/StockGroDesignTokens.git", from: "1.0.0")
],
targets: [
    .target(name: "MyApp", dependencies: [
        .product(name: "DesignTokens", package: "StockGroDesignTokens"),
    ]),
]
```

In Xcode: **File → Add Package Dependencies…** and add the local/remote package, then add the `DesignTokens` library to your target.

---

## Usage

Inject the theme near your root view, then read semantic colors from the environment:

```swift
import SwiftUI
import DesignTokens

struct RootView: View {
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        ContentView()
            .stockGroTheme(scheme == .dark ? .dark : .light)   // SemanticColors.dark / .light
    }
}

struct ContentView: View {
    @Environment(\.stockGroColors) private var colors
    var body: some View {
        Text("Hello")
            .foregroundStyle(colors.textPrimary)
            .font(SemanticTypography.titleL)                    // Font.custom("Inter", size: 18).weight(.semibold)
            .lineSpacing(SemanticTypography.titleLLineSpacing)  // CGFloat helper
            .padding(SemanticSpacing.Padding.v12)               // 12 (padding/margin keys are numeric, `v`-prefixed)
    }
}
```

Reference tokens directly where you don't need theming:

```swift
Primitives.Colors.App.Indigo.v600     // Color(red: 0.255, green: 0.118, blue: 0.867, opacity: 1)
SemanticShape.Radius.full             // CGFloat (e.g. 9999)
SemanticColors.light.primaryDefault   // a specific theme's color
```

### Value conventions

- **Colors** → `Color(red:green:blue:opacity:)` with 3-decimal channels.
- **Dimensions** (spacing, radius, border, font-size, letter-spacing) → `CGFloat`.
- **Typography** composites → `Font.custom("Inter", size:)`, with `.weight(.semibold)` etc. on `Title`/`Label` (not `Body`), plus a `<name>LineSpacing: CGFloat` helper (apply with `.lineSpacing(...)`).
- **duration** → `Double` **seconds** (`100ms` → `0.1`). **opacity / line-height** → `Double`. **z-index / font-weight** → `Int`.
- Identifiers that start with a digit are `v`-prefixed (`Indigo.v600`); Swift reserved words are backtick-escaped (e.g. `` SemanticShape.Border.`default` ``).
