export default {
  test: {
    coverage: {
      provider: 'v8',
      include: ['node-backend/src/**/*.ts', 'frontend/src/**/*.ts'],
      reporter: ['text', 'lcov'],
      thresholds: {
        lines: 95,
        branches: 95,
        functions: 95,
        statements: 95,
      },
    },
  },
};
