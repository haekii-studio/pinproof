import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import { BRAND } from '../../packages/shared/src/brand.mjs';

export default defineConfig({
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      routesDirectory: './src/pages',
      generatedRouteTree: './src/app/router/routeTree.gen.ts',
      indexToken: 'page',
      routeFileIgnorePattern: '^(ui|api|model|lib|config|index\\.ts)$',
    }),
    react(),
    tailwindcss(),
    // index.html 의 %BRAND% 를 제품 이름으로 바꾼다(정본: packages/shared/src/brand.mjs)
    {
      name: 'brand-html',
      transformIndexHtml: (html) => html.replaceAll('%BRAND%', BRAND),
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
