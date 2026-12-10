import fs from 'node:fs';
import path from 'node:path';

const indexPath = path.resolve('dist/buildzync-web-contractor/browser/index.html');
if (fs.existsSync(indexPath)) {
  const html = fs.readFileSync(indexPath, 'utf8');
  // Ensure root-absolute paths so Cloudflare Pages Early Hints Link headers work on nested routes like /staff-invite/:token
  const fixed = html
    .replace(/(href|src)="((?:chunk|main|polyfills|styles)-[A-Za-z0-9_-]+\.(?:js|css))"/g, '$1="/$2"')
    .replace(/href="favicon\.ico"/g, 'href="/favicon.ico"');
  if (fixed !== html) {
    fs.writeFileSync(indexPath, fixed, 'utf8');
    console.log('[postbuild] Normalized root-absolute asset/modulepreload URLs in index.html');
  }
}
