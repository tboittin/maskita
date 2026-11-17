import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    host: true,
  },
  build: {
    rollupOptions: {
      // Trois pages : index.html (sans aucune requête), ner.html (détection
      // avancée, modèle relu dans le navigateur) et installer-modele.html
      // (seule page qui contacte Hugging Face, pour installer le modèle).
      input: {
        main: resolve(__dirname, 'index.html'),
        ner: resolve(__dirname, 'ner.html'),
        installation: resolve(__dirname, 'installer-modele.html'),
      },
    },
  },
  worker: {
    format: 'es',
    rollupOptions: {
      output: {
        // Nom stable : vercel.json applique sa CSP au worker par ce préfixe.
        entryFileNames: 'assets/ner-worker-[hash].js',
      },
    },
  },
  optimizeDeps: {
    // transformers.js embarque onnxruntime-web : le pré-bundling casse ses
    // imports dynamiques du moteur WebAssembly.
    exclude: ['@huggingface/transformers'],
  },
});
