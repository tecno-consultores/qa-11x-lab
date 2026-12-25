export default {
  test: {
    coverage: {
      include: ["src/**/*.{ts,tsx}"],
      thresholds: { lines: 95, branches: 95, functions: 95, statements: 95 }
    }
  }
};
