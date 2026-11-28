import js from '@eslint/js'
import globals from 'globals'

export default [
  { ignores: ['e2e/.library/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
    },
    rules: {
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'prefer-const': 'error',
    },
  },
  {
    files: ['web/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['web/**/*.test.js', 'e2e/**/*.{js,mjs}', '*.config.js'],
    languageOptions: { globals: globals.node },
  },
]
