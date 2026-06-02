import { buildComponentsWeb } from './web';
import { buildComponentsAndroid } from './android';
import { buildComponentsIos } from './ios';

async function main(): Promise<void> {
  await buildComponentsWeb();
  await buildComponentsAndroid();
  await buildComponentsIos();
  console.log('Built components (web, Android, iOS).');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
