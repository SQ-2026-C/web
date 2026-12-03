import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import { compilerOptions } from '../../vite.config.common.ts'

export default defineConfig({
  plugins: [vue({ template: { compilerOptions } })],
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/integration/**/*.spec.ts'],
    fileParallelism: false,
    testTimeout: 10 * 60 * 1000,
    hookTimeout: 10 * 60 * 1000
  }
})
