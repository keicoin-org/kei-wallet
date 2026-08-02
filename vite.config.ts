// `vitest/config`, not `vite` — the `test` block below is not part of Vite's
// own config type, so `vite`'s `defineConfig` rejects it and `npm run build`
// dies in its typecheck step before ever reaching the bundler.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    restoreMocks: true,
  },
})
