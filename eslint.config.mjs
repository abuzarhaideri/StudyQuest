// ESLint 9 flat config — TypeScript project linting (Requirements 13.2, 16.6).
// typescript-eslint provides TS parsing/rules; eslint-config-prettier
// disables stylistic rules that conflict with Prettier.
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/.wrangler/**',
      '**/out/**',
      '**/dist/**',
      'playwright-report/**',
      'test-results/**',
      '**/package-lock.json',
      '**/tsconfig.tsbuildinfo',
      '**/next-env.d.ts',
    ],
  },
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      // No `any` in committed code (AGENTS.md rule 3).
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['tests/**/*.{ts,tsx}'],
    rules: {
      // Test structure is intentionally flexible.
      '@typescript-eslint/no-unsafe-function-type': 'off',
    },
  },
  prettier,
);
