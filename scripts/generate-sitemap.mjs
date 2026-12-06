// Writes public/sitemap.xml and the Sitemap line of public/robots.txt.
// Usage: SITE_URL=https://example.ro node scripts/generate-sitemap.mjs [--unsplash=30]
import { readFileSync, writeFileSync } from 'node:fs';

const SITE_URL = (process.env.SITE_URL || process.env.VITE_SITE_URL || 'https://bluehand.ro').replace(/\/+$/, '');
const unsplashCount = Number((process.argv.find((a) => a.startsWith('--unsplash=')) || '--unsplash=0').split('=')[1]);
const today = new Date().toISOString().slice(0, 10);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const grab = (file, re) => readFileSync(file, 'utf8').match(re)?.[1];

const projectId = grab('src/app/utils/supabase/info.tsx', /projectId\s*=\s*"([^"]+)"/);
const anonKey = grab('src/app/utils/supabase/info.tsx', /publicAnonKey\s*=\s*"([^"]+)"/);
const unsplashKey = grab('src/app/services/unsplashService.ts', /UNSPLASH_ACCESS_KEY\s*=\s*'([^']+)'/);

const entries = [
  { path: '/', priority: '1.0', changefreq: 'weekly' },
  { path: '/tablouri-canvas', priority: '0.9', changefreq: 'daily' },
  { path: '/configureaza-tablou', priority: '0.9', changefreq: 'monthly' },
  { path: '/multicanvas', priority: '0.7', changefreq: 'monthly' },
  { path: '/blog', priority: '0.7', changefreq: 'weekly' },
  { path: '/contact', priority: '0.5', changefreq: 'yearly' },
  { path: '/termeni-si-conditii', priority: '0.2', changefreq: 'yearly' },
  { path: '/gdpr', priority: '0.2', changefreq: 'yearly' },
  { path: '/harta-site', priority: '0.2', changefreq: 'monthly' },
];

try {
  const res = await fetch(`https://${projectId}.supabase.co/rest/v1/blog_posts?select=slug,updated_at,publish_date&is_published=eq.true`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const posts = await res.json();
  for (const p of posts) {
    if (!p.slug) continue;
    entries.push({ path: `/blog/${p.slug}`, lastmod: (p.updated_at || p.publish_date || '').slice(0, 10) || today, priority: '0.6', changefreq: 'monthly' });
  }
  console.log(`blog posts: ${posts.length}`);
} catch (e) {
  console.warn(`blog posts skipped: ${e.message}`);
}

if (unsplashCount > 0) {
  try {
    const res = await fetch(`https://api.unsplash.com/photos?order_by=popular&per_page=${Math.min(unsplashCount, 30)}`, {
      headers: { Authorization: `Client-ID ${unsplashKey}` },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    for (const ph of await res.json()) {
      entries.push({
        path: `/produs/unsplash-${ph.id}`,
        lastmod: today,
        priority: '0.5',
        changefreq: 'monthly',
        image: { loc: ph.urls.regular, title: ph.alt_description || ph.description || '' },
      });
    }
    console.log('unsplash photos added');
  } catch (e) {
    console.warn(`unsplash photos skipped: ${e.message}`);
  }
}

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${entries
  .map(
    (e) => `  <url>
    <loc>${esc(SITE_URL + e.path)}</loc>
    <lastmod>${e.lastmod || today}</lastmod>
    <changefreq>${e.changefreq}</changefreq>
    <priority>${e.priority}</priority>${e.image ? `\n    <image:image><image:loc>${esc(e.image.loc)}</image:loc>${e.image.title ? `<image:title>${esc(e.image.title)}</image:title>` : ''}</image:image>` : ''}
  </url>`
  )
  .join('\n')}
</urlset>
`;
writeFileSync('public/sitemap.xml', xml);

const robots = readFileSync('public/robots.txt', 'utf8').replace(/^Sitemap:.*$/m, `Sitemap: ${SITE_URL}/sitemap.xml`);
writeFileSync('public/robots.txt', robots);
console.log(`sitemap.xml: ${entries.length} urls for ${SITE_URL}`);
