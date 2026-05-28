import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('toolchain', () => {
  it('can read the normalized source token file', () => {
    const raw = JSON.parse(readFileSync('tokens/source.json', 'utf8'));
    expect(Object.keys(raw)).toContain('$metadata');
    expect(raw['$metadata'].tokenSetOrder).toHaveLength(13);
  });
});
