import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// GitHub Pagesのサブパスでも動くよう、相対パスで出力する
export default defineConfig({ root: 'web', base: './', plugins: [react()], build: { outDir: '../dist', emptyOutDir: true } });
