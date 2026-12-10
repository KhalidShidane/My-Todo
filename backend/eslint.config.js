import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules', 'coverage', '.mongo-data'] },
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node } },
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-console': ['error', { allow: ['error'] }],
      // Layer boundaries (docs/BACKEND-ARCHITECTURE.md §3)
      'no-restricted-imports': 'off',
    },
  },
  {
    files: ['src/controllers/**/*.js'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['../models/*'], message: 'Controllers must not access models; use a service.' }] }] },
  },
  {
    files: ['scripts/**/*.js'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['tests/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.vitest } },
  },
];
