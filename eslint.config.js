// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'src/api/schema.d.ts', '**/*.generated.js'],
  },
  {
    // Using the outer database inside a transaction waits forever (see src/db/types.ts).
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'CallExpression[callee.property.name="withTransactionAsync"] > :function Identifier[name=/^(db|getDb)$/]',
          message:
            'Inside a transaction use only its `tx`: the outer database waits for the transaction to end, so this would hang.',
        },
      ],
    },
  },
]);
