import { defineConfig } from 'vite';
import { gameVite } from '@tggame/base/vite';

export default defineConfig(gameVite(5173, { chunkSizeWarningLimit: 2000 } /* Phaser alone is ~1.4 MB */));
