// swift-tools-version:5.9
// Buildable Swift Package for the design tokens.
// NOTE: not compiled in the generator's CI environment (no Swift toolchain).
import PackageDescription

let package = Package(
    name: "StockGroDesignTokens",
    platforms: [
        .iOS(.v15),
        .macOS(.v12)
    ],
    products: [
        .library(name: "DesignTokens", targets: ["DesignTokens"])
    ],
    targets: [
        .target(name: "DesignTokens", path: "Sources/DesignTokens")
    ]
)
