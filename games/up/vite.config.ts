import { defineConfig } from 'vite';
import { gameVite } from '@tggame/base/vite';

const config = gameVite(5186);

// the dev server answers on every address, and to whatever name it is called by
export default defineConfig({ ...config, server: { ...config.server, host: '0.0.0.0', allowedHosts: true } });
