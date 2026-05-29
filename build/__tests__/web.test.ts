import { describe, it, expect, beforeAll } from 'vitest';
import { toSdInput, webLineHeight } from '../web';
import { buildThemeTrees } from '../preprocess';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { buildWeb } from '../web';
import { execSync } from 'node:child_process';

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
    expect(css).toMatch(/\[data-theme="dark"\] \{[^}]*--ds-semantic-colors-bg-default:/s);
  });

  it('emits font-weight tokens (incl. the Body.Weight group) as bare numbers', () => {
    expect(css).toMatch(/--ds-semantic-typography-body-weight-regular: 400;/);
    expect(css).toMatch(/--ds-primitive-typography-font-weight-bold: 700;/);
    expect(css).not.toMatch(/weight[\w-]*: \d+px;/i);
  });

  it('leaves zero unresolved references', () => {
    expect(css).not.toMatch(/\{[A-Za-z]/);
  });

  it('matches the committed golden snapshot', async () => {
    await expect(css).toMatchFileSnapshot('./golden/tokens.css');
  });
});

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

describe('generated tokens.ts compiles', () => {
  it('passes tsc --noEmit under strict mode', async () => {
    await buildWeb();
    expect(() =>
      execSync('npx tsc --noEmit -p packages/web/tsconfig.json', { stdio: 'pipe' }),
    ).not.toThrow();
  });
});
