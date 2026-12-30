/**
 * End-to-end tests. These need a disposable Postgres database and WIPE it.
 *   E2E_DB_PORT=5544 E2E_DB_NAME=workera_e2e npm run test:e2e
 */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: '.',
  testMatch: ['**/test/e2e/**/*.e2e.ts'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.json', diagnostics: false, isolatedModules: true }],
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'json'],
  testTimeout: 30000,
  maxWorkers: 3,
};
