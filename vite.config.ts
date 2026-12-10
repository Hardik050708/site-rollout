import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { offlineApp } from './build/offline';

export default defineConfig({
  base: './',
  plugins: [react(), offlineApp()],
});
