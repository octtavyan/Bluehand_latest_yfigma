// Run after `vite build`: renders public routes in headless Chromium and writes
// dist/<route>/index.html with the page's real <head> SEO tags + a <noscript> text snapshot.
// The SPA bundle is untouched (no hydration), so there is no flash or mismatch for users.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { chromium } from '@playwright/test';

const DIST = 'dist';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain' };
const template = readFileSync(join(DIST, 'index.html'), 'utf8');

const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(DIST, path);
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, r));
const origin = `http://localhost:${server.address().port}`;

const routes = ['/tablouri-canvas', '/configureaza-tablou', '/multicanvas', '/blog', '/contact', '/termeni-si-conditii', '/gdpr', '/harta-site'];
const sitemap = existsSync('public/sitemap.xml') ? readFileSync('public/sitemap.xml', 'utf8') : '';
for (const m of sitemap.matchAll(/<loc>[^<]*?(\/blog\/[^<]+)<\/loc>/g)) routes.push(m[1]);

const executablePath = process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--ignore-certificate-errors'] });
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

let failed = 0;
for (const route of routes) {
  const page = await browser.newPage();
  try {
    await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('main h1', { timeout: 20000 });
    if (route.startsWith('/blog/')) await page.waitForSelector('script[type="application/ld+json"][data-seo]', { state: 'attached', timeout: 20000 });
    await page.waitForTimeout(1500);
    const snap = await page.evaluate(() => ({
      title: document.title,
      tags: [...document.head.querySelectorAll('[data-seo]')].map((e) => e.outerHTML),
      h1: document.querySelector('main h1')?.textContent?.trim() || '',
      text: (document.querySelector('main')?.innerText || '').replace(/\s*\n\s*/g, '\n').trim().slice(0, 4000),
    }));
    if (!snap.tags.some((t) => t.includes('rel="canonical"'))) throw new Error('no SEO tags rendered');

    let html = template
      .replace(/<title>[\s\S]*?<\/title>\s*/, '')
      .replace(/<meta name="(description|robots)"[^>]*>\s*/g, '')
      .replace(/<meta (property="og:[^"]*"|name="twitter:[^"]*")[^>]*>\s*/g, '')
      .replace('</head>', `    <title>${esc(snap.title)}</title>\n    ${snap.tags.join('\n    ')}\n  </head>`)
      .replace(/<noscript>[\s\S]*?<\/noscript>/, `<noscript>\n      <h1>${esc(snap.h1)}</h1>\n      ${snap.text.split('\n').filter(Boolean).map((l) => `<p>${esc(l)}</p>`).join('\n      ')}\n    </noscript>`);
    const dir = join(DIST, route);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), html);
    console.log('OK  ', route, '-', snap.title);
  } catch (e) {
    failed++;
    console.error('FAIL', route, e.message.split('\n')[0]);
  } finally {
    await page.close();
  }
}
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
