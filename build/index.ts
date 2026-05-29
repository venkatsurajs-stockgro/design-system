import { mkdirSync, writeFileSync } from 'node:fs';
import { buildThemeTrees, assertNoUnresolved } from './preprocess';
import { smokeBuild } from './sd';

async function main(): Promise<void> {
  const trees = buildThemeTrees('tokens/source.json');
  assertNoUnresolved(trees.light);
  assertNoUnresolved(trees.dark);

  mkdirSync('build/output', { recursive: true });
  writeFileSync('build/output/light.model.json', JSON.stringify(trees.light, null, 2));
  writeFileSync('build/output/dark.model.json', JSON.stringify(trees.dark, null, 2));

  await smokeBuild(trees.light, 'light.sd.json');
  await smokeBuild(trees.dark, 'dark.sd.json');

  console.log('Built resolved token model (light + dark) and SD smoke output.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
