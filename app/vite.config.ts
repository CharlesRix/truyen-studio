import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Bản web là các file tĩnh thuần: base './' để đặt được ở bất kỳ thư mục nào của một trang web.
export default defineConfig({
  root: 'src/ui',
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
  build: { outDir: '../../dist/web', emptyOutDir: true, chunkSizeWarningLimit: 3000, target: 'es2022' },
  server: { port: 5173, strictPort: true },
});
