import { describe, it, expect } from 'vitest';
import { loadComponents } from '../../components/load';

describe('loadComponents', () => {
  it('reads tokens/components/button.json with Button at the top level', () => {
    const loaded = loadComponents('tokens/components');
    expect(loaded.length).toBeGreaterThan(0);
    const button = loaded.find((c) => c.fileName === 'button.json');
    expect(button).toBeDefined();
    expect(button!.data.Button).toBeDefined();
  });

  it('returns files in sorted order', () => {
    const names = loadComponents('tokens/components').map((c) => c.fileName);
    expect(names).toEqual([...names].sort());
  });
});
