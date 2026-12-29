import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { ServerResponse } from 'node:http';

const files: Record<string, [string, string]> = {
  '/': ['ui/index.html', 'text/html; charset=utf-8'],
  '/ui/app.js': ['ui/dist/app.js', 'text/javascript; charset=utf-8'],
  '/ui/app.css': ['ui/app.css', 'text/css; charset=utf-8'],
  '/ui/font.woff2': ['node_modules/@fontsource/montserrat/files/montserrat-latin-500-normal.woff2', 'font/woff2'],
  '/ui/logo.png': ['ui/assets/logo.png', 'image/png'],
  '/ui/devices/rudder.png': ['ui/assets/rudder.png', 'image/png'],
  '/ui/devices/telegraph.png': ['ui/assets/telegraph.png', 'image/png'],
  '/ui/devices/thruster.png': ['ui/assets/thruster.png', 'image/png'],
  '/ui/devices/azimuth-1.png': ['ui/assets/azimuth-1.png', 'image/png'],
  '/ui/devices/azimuth-2.png': ['ui/assets/azimuth-2.png', 'image/png'],
};

export async function serveUi(root: string, url: string, response: ServerResponse): Promise<boolean> {
  const asset = files[url];
  if (!asset || !Object.hasOwn(files, url)) return false;
  try {
    const data = await readFile(path.join(root, asset[0]));
    response.writeHead(200, { 'Content-Type': asset[1], 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" });
    response.end(data);
  } catch {
    response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end('UI asset unavailable. Run npm run build:ui.');
  }
  return true;
}