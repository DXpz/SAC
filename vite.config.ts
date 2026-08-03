import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      base: '/',
      server: {
        port: 3000,
        host: '0.0.0.0',
        cors: true,
        proxy: {
          // Backend directo via dominio propio
          '/api': {
            target: 'https://sac.red.com.sv',
            changeOrigin: true,
            secure: true,
            rewrite: (path) => path,
          },
        },
      },
      plugins: [react()],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
          // Forzar que react-datepicker use la misma instancia de React del proyecto
          // (sino hay 2 copias y aparece error "Cannot read properties of null").
          'react': path.resolve(__dirname, 'node_modules/react'),
          'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
        },
        // Optimizar deduplicacion de dependencias
        dedupe: ['react', 'react-dom'],
      }
    };
});