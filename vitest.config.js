import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      // 100% coverage is enforced on the pure-logic modules only. DOM/canvas
      // glue (renderer, diagrams, physics Matter.js wrapper, app orchestrator)
      // is validated in-browser, not counted here.
      include: [
        'src/js/config.js',
        'src/js/content.js',
        'src/js/ai-service.js',
        'src/js/physics-core.js',
        'src/js/challenge-logic.js',
      ],
      exclude: ['src/js/**/*.test.js'],
      thresholds: {
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100,
      },
    },
  },
});
