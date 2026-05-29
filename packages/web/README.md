# @stockgro/design-tokens

StockGro design tokens for the web — **CSS custom properties** and **typed TypeScript objects**, with light & dark themes.

> Generated from `tokens/source.json` by `build/web.ts`. Do not edit `src/` by hand — see the [repo README](../../README.md) and [architecture](../../docs/architecture.md).

## What's inside

| File | Use |
|---|---|
| `src/tokens.css` | CSS custom properties (`--ds-*`) with light default + dark overrides |
| `src/tokens.ts` | Typed `primitives`, `lightTheme`, `darkTheme` objects + `Tokens` / `ThemeName` types |

## Install

```bash
npm install @stockgro/design-tokens
```

> Publishing is not yet wired (the package currently exports raw `.ts`). Until then, consume it from the monorepo or a Git dependency. See [development.md → Publishing](../../docs/development.md#publishing).

---

## CSS usage

Import the stylesheet once at your app root:

```ts
import '@stockgro/design-tokens/css';
```

It defines three layers:

```css
:root {
  --ds-primitive-colors-app-indigo-600: #411edd;
  --ds-semantic-colors-primary-default: #411edd;     /* light */
  --ds-semantic-typography-body-md-font-size: 16px;
  --ds-semantic-typography-body-md-line-height: 1.5;  /* unitless multiplier */
  --ds-primitive-motion-duration-fast: 100ms;
  /* …767 tokens… */
}

[data-theme="dark"] {
  --ds-semantic-colors-primary-default: #826af2;      /* dark override (same var name) */
  /* …only semantic colors change… */
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) { /* same dark overrides */ }
}
```

Then reference the variables in your styles:

```css
.button {
  background: var(--ds-semantic-colors-primary-default);
  padding: var(--ds-semantic-spacing-padding-12);
  border-radius: var(--ds-primitive-shape-radius-md);
  font-size: var(--ds-semantic-typography-body-md-font-size);
  line-height: var(--ds-semantic-typography-body-md-line-height);
}
```

**Theming:** dark mode applies automatically via `prefers-color-scheme`. To force a theme, set `data-theme="dark"` (or `"light"`) on a container — dark uses the *same* variable names, so nothing else changes.

**Naming:** `--ds-` + the full namespaced path in kebab-case, e.g. `semantic.colors.primary.default → --ds-semantic-colors-primary-default`. Primitives keep their `--ds-primitive-…` prefix so they never collide with semantics.

---

## TypeScript usage

```ts
import { primitives, lightTheme, darkTheme, type Tokens, type ThemeName } from '@stockgro/design-tokens';

lightTheme.colors.primary.default;        // "#411edd"
darkTheme.colors.primary.default;         // "#826af2"
primitives.colors.app.indigo['600'];      // "#411edd"
primitives.spacing.spacing.s4;            // 16   (px, numeric)
primitives.shape.radius.full;             // 9999

// Composite typography → a TextStyle-shaped object
lightTheme.typography.body.mD;            // { fontFamily: "Inter", fontSize: 16, lineHeight: 1.5, letterSpacing: 0 }
lightTheme.typography.body['4XL'];        // { fontFamily: "Inter", fontSize: 36, lineHeight: 1.12, letterSpacing: -0.5 }
```

Pick a theme at runtime:

```ts
import { lightTheme, darkTheme, type ThemeName } from '@stockgro/design-tokens';

const themes = { light: lightTheme, dark: darkTheme } as const;
function colors(theme: ThemeName) {
  return themes[theme].colors;
}
```

### Value conventions in TS

- **Colors / text** → strings (`"#411edd"`, `"Inter"`).
- **Dimensions** (font-size, spacing, radius, border, letter-spacing) → bare **numbers** in px. The CSS file adds units; the TS objects keep numbers so you can do math.
- **line-height** → a unitless **number** multiplier (`150%` → `1.5`).
- **duration** → a **number** in milliseconds. **opacity** → `0..1`. **z-index / font-weight** → numbers.
- Object **keys are camelCased**, and keys that aren't valid identifiers are quoted — note size codes: `Body.MD → body.mD`, `4XL → body["4XL"]`.

`Tokens` is `typeof lightTheme` (light and dark share the same shape). The generated file is compiled under `strict` mode in CI, so the types are sound.
