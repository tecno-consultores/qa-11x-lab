export default {
  test: {
    include: ['tests/**/*.unit.ts'],
    coverage: {
      provider: 'v8',
      all: true,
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
