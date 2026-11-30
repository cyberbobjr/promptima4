/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import fs from "node:fs";
import path from "node:path";

// The game resources live in assets/: the maps, dialogues, texts and original graphics (tiles, font,
// pictures, manifest) of assets/original/ ship with the base package. The local install's PARTY.SAV and
// the upscaled tile packs (*-derived) are git-ignored and excluded from builds.
const EXCLUDED_ASSETS = ["original/saves/party.sav.json"];
const isExcludedAsset = (rel: string) =>
  EXCLUDED_ASSETS.some((p) => rel === p || rel.startsWith(p + "/")) || /^packs\/[^/]+-derived(\/|$)/.test(rel);

function gameAssets(): Plugin {
  let outDir = "dist";
  return {
    name: "u4-game-assets",
    apply: "build",
    configResolved(c) { outDir = path.resolve(c.root, c.build.outDir); },
    closeBundle() {
      const src = path.resolve("assets");
      fs.cpSync(src, path.join(outDir, "assets"), {
        recursive: true,
        filter: (file) => !isExcludedAsset(path.relative(src, file).replace(/\\/g, "/")),
      });
    },
  };
}

export default defineConfig({
  plugins: [gameAssets()],
  clearScreen: false,
  // Cargo build artifacts are locked while compiling; watching them crashes Vite on Windows.
  server: { host: "127.0.0.1", port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**", "**/test-output/**"] } },
  build: { target: "es2022", rollupOptions: { output: { manualChunks: { three: ["three"] } } } },
  test: { include: ["tests/**/*.test.ts"] },
});
