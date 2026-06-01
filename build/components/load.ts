import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RawComponent } from './types';

export interface LoadedComponent {
  fileName: string;     // 'button.json'
  data: RawComponent;
}

/** Load all component JSONs from a directory, sorted by filename for determinism. */
export function loadComponents(dir: string): LoadedComponent[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({
      fileName: f,
      data: JSON.parse(readFileSync(join(dir, f), 'utf8')) as RawComponent,
    }));
}
