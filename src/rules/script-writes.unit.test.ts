import { describe, expect, it } from 'vitest';
import { expandScript, writesFiles } from './script-writes';

const scripts = new Map([
  ['build', 'pnpm fetch && next build --webpack'],
  ['fetch', 'jiti scripts/fetch.ts'],
  ['loop', 'pnpm loop'],
  ['lint', 'eslint . | tee lint.log'],
  ['viaNpm', 'npm run fetch; yarn fetch || bun run fetch'],
]);

describe('expandScript', () => {
  it('replaces each script a command calls by that script own commands, once, and stops at a cycle', () => {
    expect(expandScript('pnpm fetch && next build --webpack', scripts)).toEqual([
      { text: 'jiti scripts/fetch.ts', words: ['jiti', 'scripts/fetch.ts'] },
      { text: 'next build --webpack', words: ['next', 'build', '--webpack'] },
    ]);
    expect(expandScript('pnpm build', scripts).map((command) => command.text)).toEqual(['jiti scripts/fetch.ts', 'next build --webpack']);
    expect(expandScript('pnpm loop', scripts)).toEqual([]);
  });

  it('splits at every chaining operator and keeps each command as written', () => {
    expect(expandScript('a x && b y || c; d | e', new Map()).map((command) => command.text)).toEqual(['a x', 'b y', 'c', 'd', 'e']);
    expect(expandScript('eslint . --max-warnings=0', new Map())).toEqual([{ text: 'eslint . --max-warnings=0', words: ['eslint', '.', '--max-warnings', '0'] }]);
    expect(expandScript('  ', new Map())).toEqual([]);
  });

  it('follows every package manager', () => {
    expect(expandScript('pnpm viaNpm', scripts).map((command) => command.text)).toEqual(['jiti scripts/fetch.ts', 'jiti scripts/fetch.ts', 'jiti scripts/fetch.ts']);
  });
});

describe('writesFiles', () => {
  it.each([
    ['next build --webpack', true],
    ['vite build', true],
    ['vite dev', false],
    ['next dev', false],
    ['tsc --noEmit', false],
    ['tsc -p tsconfig.json', true],
    ['tsc', true],
    ['pnpm exec tsup src/index.ts', true],
    ['pnpm dlx esbuild a.ts', true],
    ['npm exec rollup -c', true],
    ['npx esbuild a.ts', true],
    ['CI=1 webpack', true],
    ['tsdown', true],
    ['cp a b', true],
    ['mkdir -p out', true],
    ['echo x > out.txt', true],
    ['echo x >out.txt', true],
    ['echo x >> out.txt', true],
    ['echo x 1> out.txt', true],
    ['echo x 2>&1', false],
    ['echo x > /dev/null', false],
    ['echo x 2>/dev/null', false],
    ['eslint .', false],
    ['vitest run', false],
    ['jiti scripts/fetch.ts', false],
    ['', false],
  ])('%s', (command, expected) => {
    expect(writesFiles(command.split(' ').filter((word) => word !== ''))).toBe(expected);
  });
});
