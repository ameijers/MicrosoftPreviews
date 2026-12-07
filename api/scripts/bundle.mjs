// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
// Bundles the Functions app into api/deploy/: main.cjs + host.json + a dependency-free package.json.
// The workspace package @radar/shared is not on npm, so bundling is what makes the app deployable.
// Also copies the embedding model (models/) and the ONNX Runtime WebAssembly files (ort/), which the
// relations job loads from next to main.cjs. Pure WebAssembly: the same files work on Linux in Azure.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}deploy`;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [`${root}src/functions/index.ts`],
  outfile: `${out}/main.cjs`,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: 'linked',
  conditions: ['development'], // resolve @radar/shared to its TypeScript sources
  // Provided by the Functions Node.js worker at runtime.
  external: ['@azure/functions-core'],
  // ESM code inside the bundle (onnxruntime-web) uses import.meta.url, which CommonJS lacks: point it
  // at the bundle file itself.
  banner: { js: "const __import_meta_url = require('node:url').pathToFileURL(__filename).href;" },
  define: { 'import.meta.url': '__import_meta_url' },
  logLevel: 'info',
});

copyFileSync(`${root}host.json`, `${out}/host.json`);

// Embedding model (downloaded once into api/models by scripts/fetch-model.mjs).
if (!existsSync(`${root}models`))
  execFileSync(process.execPath, [`${root}scripts/fetch-model.mjs`], { stdio: 'inherit' });
cpSync(`${root}models`, `${out}/models`, { recursive: true });

// ONNX Runtime's WebAssembly build and its loader.
const ortDist = dirname(createRequire(import.meta.url).resolve('onnxruntime-web'));
mkdirSync(`${out}/ort`, { recursive: true });
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'])
  copyFileSync(`${ortDist}/${f}`, `${out}/ort/${f}`);
writeFileSync(
  `${out}/package.json`,
  JSON.stringify({ name: 'radar-api', version: '0.1.0', private: true, main: 'main.cjs' }, null, 2) + '\n',
);
writeFileSync(`${out}/.funcignore`, '*.map\n');
