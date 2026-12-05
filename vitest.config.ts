import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    clearMocks: true,
    restoreMocks: true,
    include: ['tests/**/*.{test,spec}.{ts,tsx}'],
    environment: 'node',
    testTimeout: 10_000,
  },
});
