// What every game's vite.config.ts says. Plain .mjs: Vite reads it before base is built.

/**
 * `port`: the game's own dev port. `build`: anything the game's build needs besides (the
 * platformers raise the chunk-size warning for Phaser).
 */
export function gameVite(port, build = {}) {
  return {
    root: 'client',
    base: './',
    publicDir: 'public',
    server: {
      port,
      strictPort: true,
      host: true, // reachable from phones on the LAN
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: true,
      ...build,
    },
  };
}
