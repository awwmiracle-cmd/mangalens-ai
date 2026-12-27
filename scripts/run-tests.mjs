import path from 'node:path';
import { execFileSync } from 'node:child_process';
import esbuild from 'esbuild';

const ROOT = path.resolve(import.meta.dirname, '..');
const outFile = path.join(ROOT, 'dist', 'core.test.mjs');

await esbuild.build({
  entryPoints: [path.join(ROOT, 'tests/core.test.ts')],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
});

execFileSync(process.execPath, ['--test', outFile], { stdio: 'inherit' });
