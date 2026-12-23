import { defineConfig } from 'vite';
import { gameVite } from '@tggame/base/vite';

const config = gameVite(5186);

export default defineConfig({ ...config, server: { ...config.server, host: '0.0.0.0' } });
