import { defineConfig } from 'vite';
import { markup } from './src/markup.js';

/** Fills the <!--name--> slots in index.html from src/markup.js. */
const slots = { name: 'samurai-markup', transformIndexHtml: { order: 'pre', handler: (html) => { const m = markup(); return html.replace(/<!--(\w+)-->/g, (all, k) => m[k] ?? all); } } };

export default defineConfig({ base: './', plugins: [slots], build: { chunkSizeWarningLimit: 900 }, worker: { format: 'es' } });
