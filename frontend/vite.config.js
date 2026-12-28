import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const backendUrl = process.env.BACKEND_URL || 'http://127.0.0.1:3001';

const apiProxy = {
  '/api': {
    target: backendUrl,
    changeOrigin: true,
  },
};

export default defineConfig({
  base: './',
  plugins: [vue()],
  server: {
    host: '0.0.0.0',
    port: 8080,
    proxy: apiProxy,
  },
  preview: {
    host: '0.0.0.0',
    port: 8080,
    proxy: apiProxy,
  },
});
