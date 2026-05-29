export type TokenType = 'color' | 'number' | 'text';

/** A resolved DTCG leaf — no `{...}` references remain in `$value`. */
export interface ResolvedLeaf {
  $value: string | number;
  $type: TokenType;
}

/** A nested DTCG tree of resolved leaves. */
export type TokenTree = { [key: string]: TokenTree | ResolvedLeaf };

/** Flattened internal representation used during resolution. */
export interface Leaf {
  value: string | number;
  type: TokenType;
}

export type Layer = 'primitive' | 'semantic';
export type Category =
  | 'colors' | 'typography' | 'motion' | 'spacing' | 'shape' | 'effects';
export type ThemeName = 'light' | 'dark';

/** One theme's fully-resolved, namespaced token tree. */
export interface ThemeTree {
  primitive: Partial<Record<Category, TokenTree>>;
  semantic: Partial<Record<Category, TokenTree>>;
}

export interface ThemeTrees {
  light: ThemeTree;
  dark: ThemeTree;
}
