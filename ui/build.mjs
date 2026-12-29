import { build } from 'esbuild';
import { mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
await mkdir(new URL('./assets/', import.meta.url), { recursive: true });
await copyFile(new URL('./images/HJH.png', import.meta.url), new URL('./assets/logo.png', import.meta.url));
for (const name of ['rudder', 'telegraph', 'thruster', 'azimuth-1', 'azimuth-2']) {
  await copyFile(new URL(`./images/${name}.png`, import.meta.url), new URL(`./assets/${name}.png`, import.meta.url));
}
await build({ absWorkingDir: root, entryPoints: ['ui/app.ts'], bundle: true, minify: true,
  outfile: 'ui/dist/app.js', platform: 'browser', format: 'esm', target: 'chrome120', logLevel: 'info' });