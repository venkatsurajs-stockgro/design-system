import { describe, it, expect } from 'vitest';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';

describe('build:model CLI', () => {
  it('writes both theme models and SD smoke output', () => {
    rmSync('build/output', { recursive: true, force: true });
    execSync('npx tsx build/index.ts', { stdio: 'pipe' });

    expect(existsSync('build/output/light.model.json')).toBe(true);
    expect(existsSync('build/output/dark.model.json')).toBe(true);

    const light = JSON.parse(readFileSync('build/output/light.model.json', 'utf8'));
    expect(light.primitive).toBeDefined();
    expect(light.semantic.colors).toBeDefined();
  });
});
