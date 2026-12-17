import { describe, expect, it } from 'vitest';
import { inputGlobMatches, isCheckableInputGlob } from './input-globs';

const tracked = ['README.md', 'package.json', 'posts/2026-01-01-a.md', 'posts/a/b.md', 'src/lib/a.ts', 'src/lib/deep/b.ts', 'src/x.tsx', 'tsconfig.json', 'web/.eslintrc.json', 'web/src/main.ts', 'web/package.json'];

describe('inputGlobMatches in the root package', () => {
  it.each([
    ['*.md', true],
    ['**/*.md', true],
    ['posts/*.md', true],
    ['posts/**/*.md', true],
    ['src/**', true],
    ['src/lib', true],
    ['src/**/*.{ts,tsx}', true],
    ['src/lib/?.ts', true],
    ['src/lib/[ab].ts', true],
    ['src/lib/[!a].ts', false],
    ['./tsconfig.json', true],
    ['$TURBO_ROOT$/package.json', true],
    ['{README,package}.{md,json}', true],
    ['package.json.bak', false],
    ['pack.json', false],
    ['src/**/*.mts', false],
    ['lib/**', false],
  ])('%s', (glob, expected) => {
    expect(inputGlobMatches({ glob, packageDir: '', tracked })).toBe(expected);
  });
});

describe('inputGlobMatches in a package', () => {
  it.each([
    ['src/**', 'web', true],
    ['package.json', 'web', true],
    ['.eslintrc.*', 'web', true],
    ['*.json', 'web', true],
    ['**/*.ts', 'web', true],
    ['./src/main.ts', 'web', true],
    ['src/lib/**', 'web', false],
    ['README.md', 'web', false],
    ['$TURBO_ROOT$/README.md', 'web', true],
    ['$TURBO_ROOT$/src/**', 'web', true],
    ['$TURBO_ROOT$/main.ts', 'web', false],
    ['src/**', 'we', false],
  ])('%s in %s', (glob, packageDir, expected) => {
    expect(inputGlobMatches({ glob, packageDir, tracked })).toBe(expected);
  });
});

describe('isCheckableInputGlob', () => {
  it.each([
    ['src/**', true],
    ['$TURBO_ROOT$/src/**', true],
    ['!src/**', false],
    ['$TURBO_DEFAULT$', false],
    ['$TURBO_EXTENDS$', false],
  ])('%s', (entry, expected) => {
    expect(isCheckableInputGlob(entry)).toBe(expected);
  });
});
