import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

// base relativa para funcionar em https://<usuario>.github.io/<repo>/
export default defineConfig({
  plugins: [react()],
  base: './',
});
