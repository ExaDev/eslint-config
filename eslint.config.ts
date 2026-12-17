import { defineConfig } from 'eslint/config';
import js from '@eslint/js';
import markdown from '@eslint/markdown';
import { exadevConfig } from './src/index';

/**
 * defineConfig() over a plain array or the now-`@deprecated` tseslint.config(): exadevConfig()'s return type is PublicConfigArray (see src/config-types.ts), typed against `@eslint/core`'s own ConfigObject specifically so it satisfies defineConfig()'s parameter type directly -- this file is the first real proof of that, dogfooding the fix on the same repo that ships it.
 */
export default defineConfig(
  {
    // src/rules/__fixtures__/workspace is a committed fixture tree of synthetic package.json/pnpm-workspace.yaml files (see workspace-graph.unit.test.ts's own real-filesystem cases), and src/__fixtures__/tooling-wiring holds the equally synthetic repositories tooling-wiring.unit.test.ts lints with ESLint's own API. Neither holds real source or a real dependency manifest of this package's own, so both are excluded the same way dist/coverage are, rather than made to satisfy this repo's own json-canonical/package-json-key-order rules for content that exists purely as test input.
    ignores: ['dist', 'coverage', 'node_modules', '.turbo', 'src/rules/__fixtures__', 'src/__fixtures__'],
  },
  {
    languageOptions: {
      parserOptions: { project: './tsconfig.json', tsconfigRootDir: import.meta.dirname },
    },
  },
  // js.configs.recommended ships with no `files` key at all (see recommended-type-checked.ts's own comment on this exact shape). Scoped explicitly for the same reason as the trailing override block below: unscoped previously worked only because no earlier block ever gave ESLint a non-JS/TS file to compute a merged config for. Two independent features made that stop being true in the same window -- json-canonical.ts lints **/*.json under a different language, and packageJsonKeyOrder's own block gives package.json its first real lint target -- either alone is enough to crash `js.configs.recommended`'s `no-irregular-whitespace` (calls `sourceCode.getAllComments()`, a method the JSON language's own source-code object doesn't implement), the exact real incident recommended-type-checked.ts's own header comment already documents for `agent-comms`.
  { ...js.configs.recommended, files: ['**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'] },
  // Dogfooding this package's own factory export on itself, imported directly by relative path rather than as a dependency on itself -- the live proof that `exadevConfig(...)` (spread) typechecks and behaves correctly. `react: false, nextjs: false` forced explicitly: eslint-plugin-react/@next/eslint-plugin-next are real devDependencies of THIS repo (needed to test src/react.ts/src/nextjs.ts's own "package is resolvable" branch), so plain auto-detection would activate them here too -- and @next/eslint-plugin-next's own no-html-link-for-pages rule warns to the console about a missing pages/ directory on every lint run, since this repo obviously isn't a Next.js app despite the package being resolvable. This is exactly the scenario the factory's explicit tri-state exists for. The default export ships barrel-policy at mode 'banned', but this repo (like every published package in its consumer family) keeps src/index.ts as its package entry point, so it overrides to 'single' in the next block.
  ...exadevConfig({
    react: false,
    nextjs: false,
    turbo: {
      taskGraph: [{ task: '_test:mutation', dependsOn: ['_build'] }],
      requireInputs: true,
      requireMatchingInputs: true,
      requireWriterOutputs: true,
      requireTurboInvocation: true,
    },
    // The tooling this package ships under: publint and attw before publishing, husky wired from prepare, and the test runner and mutation configs held to their tool config rules. vitest-coverage-config is not applied: coverage here is a report, and the gate is the mutation break threshold. The root section is off because this repository has no knip or syncpack configuration.
    toolingWiring: { root: false },
  }),
  {
    // Scoped explicitly, not left unscoped: an unscoped block matches every file ESLint lints, including one linted under an entirely different `language` plugin in the same array -- exactly the failure mode recommended-type-checked.ts's own scopeToJsTs already guards against for the presets it composes. This block sat unscoped safely only because nothing in this array registered a non-JS/TS language, and nothing gave package.json a real lint target, before json-canonical.ts and packageJsonKeyOrder's own block started doing both in the same window; either alone is enough to demand the @typescript-eslint plugin for a file whose merged config never registers it (only recommendedTypeChecked's own JS/TS-scoped blocks do).
    files: ['**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      // This package's own src/index.ts is its public entry point (package.json exports), so it keeps one barrel: override the default 'banned' policy to 'single'.
      'exadev/barrel-policy': ['error', { mode: 'single' }],
    },
  },
  {
    // src/to-public-config-array.ts and src/to-public-plugin.ts each hold exactly one verified-necessary type assertion (see PublicConfigArray's and PublicPlugin's own comments in src/config-types.ts). noInlineConfig rules out an inline disable, so this scoped override is the only mechanism available, and isolating each cast into its own single-purpose file keeps the override's blast radius to exactly that one line rather than a whole file that does other things too.
    files: ['src/to-public-config-array.ts', 'src/to-public-plugin.ts'],
    rules: { '@typescript-eslint/consistent-type-assertions': 'off' },
  },
  {
    // src/consumer-compatibility.ts deliberately exercises tseslint.config() (now @deprecated) to prove this package's exported array still satisfies it, so existing consumers who haven't migrated to defineConfig() keep working; see that file's own comment. src/readme-examples.ts does the same for the one README example (the "lighter option" section's plugin.configs.recommended pattern) that documents tseslint.config() specifically, since that wrapper is README.md's own stated reason a consumer would still reach for it (string extends isn't accepted there).
    files: ['src/consumer-compatibility.ts', 'src/readme-examples.ts'],
    rules: { '@typescript-eslint/no-deprecated': 'off' },
  },
  {
    // The compiler options this package's own source relies on (exhaustive handler maps, indexed-access narrowing, exact optional properties), required of the lint program so that loosening tsconfig.json fails lint instead of silently disabling them. The lint program here is the build's own tsconfig.json, so the two agree.
    files: ['**/*.{ts,tsx,mts,cts}'],
    rules: {
      'exadev/require-compiler-options': [
        'error',
        {
          strict: true,
          noUncheckedIndexedAccess: true,
          exactOptionalPropertyTypes: true,
          noImplicitReturns: true,
          noImplicitOverride: true,
          noFallthroughCasesInSwitch: true,
          noPropertyAccessFromIndexSignature: true,
          noUncheckedSideEffectImports: true,
          noUnusedLocals: true,
          noUnusedParameters: true,
          verbatimModuleSyntax: true,
          isolatedModules: true,
          strictBuiltinIteratorReturn: true,
          forceConsistentCasingInFileNames: true,
          allowUnreachableCode: false,
          allowUnusedLabels: false,
        },
      ],
    },
  },
  // CHANGELOG.md is written by semantic-release, and AGENTS.md and CLAUDE.md are symlinks to README.md, which is linted once under its own name.
  {
    files: ['**/*.md'],
    ignores: ['CHANGELOG.md', 'AGENTS.md', 'CLAUDE.md'],
    plugins: { markdown },
    language: 'markdown/gfm',
    extends: ['markdown/recommended'],
  },
);
