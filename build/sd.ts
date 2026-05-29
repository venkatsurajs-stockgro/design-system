import StyleDictionary from 'style-dictionary';
import type { DesignTokens } from 'style-dictionary/types';
import { register } from '@tokens-studio/sd-transforms';
import type { ThemeTree } from './types';

let registered = false;
function ensureRegistered(): void {
  if (registered) return;
  register(StyleDictionary);
  registered = true;
}

/**
 * Build a flat JSON dump of a resolved theme tree via Style Dictionary.
 * Proves SD ingests our namespaced DTCG model; later plans add real platforms.
 */
export async function smokeBuild(tree: ThemeTree, destination: string): Promise<void> {
  ensureRegistered();
  const sd = new StyleDictionary({
    tokens: tree as unknown as DesignTokens,
    usesDtcg: true,
    log: { verbosity: 'silent' },
    platforms: {
      json: {
        transforms: ['attribute/cti', 'name/kebab'],
        buildPath: 'build/output/',
        files: [{ destination, format: 'json' }],
      },
    },
  });
  await sd.buildAllPlatforms();
}
