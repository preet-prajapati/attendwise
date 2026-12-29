import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const ocrFiles: Record<string,string>={
  'ocr/worker.min.js':'node_modules/tesseract.js/dist/worker.min.js',
  'ocr/core.wasm.js':'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
  'ocr/eng.traineddata.gz':'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
};

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'local-ocr',
      // Emit the exact same files for the installed app and offline web app.
      generateBundle(){
        for(const [fileName,path] of Object.entries(ocrFiles)){
          this.emitFile({type:'asset',fileName,source:readFileSync(path)});
        }
      },
      configureServer(server){
        server.middlewares.use((req,res,next)=>{
          const name=req.url?.split('?')[0].slice(1);
          if(!name || !Object.hasOwn(ocrFiles,name)) return next();
          res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':'application/octet-stream');
          res.end(readFileSync(ocrFiles[name]));
        });
      },
    },
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'AttendWise — Attendance Tracker',
        short_name: 'AttendWise',
        description: 'Open-source, duration-weighted college attendance tracker for students.',
        theme_color: '#3544d6',
        background_color: '#f6f7fb',
        display: 'standalone',
        start_url: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2,gz}'],
        maximumFileSizeToCacheInBytes: 6*1024*1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
  test: {
    environment: 'node',
  },
});
