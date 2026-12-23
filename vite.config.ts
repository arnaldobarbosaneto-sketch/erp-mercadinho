import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { siteEstatico } from './site/gerar';

export default defineConfig({
  // caminho relativo: funciona em https://<usuario>.github.io/erp-mercadinho/
  base: './',
  plugins: [react(), tailwindcss(), siteEstatico()],
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  build: { outDir: 'docs', emptyOutDir: true },
});
