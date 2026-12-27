import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const { dependencies } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

await build({
  entryPoints: { index: 'src/index.ts', seed: 'src/db/seed-cli.ts', migrate: 'src/db/migrate-cli.ts' },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  // Only our own workspace code is bundled; npm packages load from node_modules.
  external: Object.keys(dependencies).filter((name) => !name.startsWith('@longtail/')),
  logLevel: 'info',
});
