import { DEFAULT_DESCRIPTION, DEFAULT_OG_IMAGE, DEFAULT_TITLE, SITE_LOCALE, SITE_NAME, SITE_URL } from './siteConfig';

export interface SeoOptions {
  title?: string;
  description?: string;
  path?: string;
  image?: string;
  type?: 'website' | 'article' | 'product';
  noindex?: boolean;
  nofollow?: boolean;
  publishedTime?: string;
  modifiedTime?: string;
  jsonLd?: object | object[];
}

const MANAGED = 'data-seo';

const truncate = (s: string, max: number) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
};

export const stripHtml = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export const absoluteUrl = (path = '/') => (/^https?:\/\//i.test(path) ? path : `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`);

function upsertMeta(attr: 'name' | 'property', key: string, content: string | undefined) {
  const sel = `meta[${attr}="${key}"]`;
  let el = document.head.querySelector<HTMLMetaElement>(sel);
  if (!content) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
  el.setAttribute(MANAGED, '');
}

function upsertCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
  el.setAttribute(MANAGED, '');
}

function setJsonLd(data: object | object[] | undefined) {
  document.head.querySelectorAll(`script[type="application/ld+json"][${MANAGED}]`).forEach((n) => n.remove());
  if (!data) return;
  const items = Array.isArray(data) ? data : [data];
  for (const item of items) {
    const s = document.createElement('script');
    s.type = 'application/ld+json';
    s.setAttribute(MANAGED, '');
    s.textContent = JSON.stringify(item).replace(/</g, '\\u003c');
    document.head.appendChild(s);
  }
}

export function applySeo(opts: SeoOptions = {}) {
  const suffix = ` | ${SITE_NAME}`;
  const rawTitle = opts.title ? opts.title.replace(/\s+/g, ' ').trim() : DEFAULT_TITLE;
  const fullTitle = rawTitle.includes(SITE_NAME) || rawTitle.length + suffix.length > 60 ? truncate(rawTitle, 60) : `${rawTitle}${suffix}`;
  const pageTitle = rawTitle;
  const description = truncate(opts.description || DEFAULT_DESCRIPTION, 160);
  const url = absoluteUrl(opts.path ?? window.location.pathname);
  const image = opts.image ? absoluteUrl(opts.image) : DEFAULT_OG_IMAGE;
  const type = opts.type ?? 'website';

  document.title = fullTitle;
  upsertMeta('name', 'description', description);
  upsertMeta('name', 'robots', opts.noindex ? (opts.nofollow ? 'noindex, nofollow' : 'noindex, follow') : 'index, follow, max-image-preview:large, max-snippet:-1');
  upsertCanonical(url);

  upsertMeta('property', 'og:type', type === 'product' ? 'product' : type);
  upsertMeta('property', 'og:site_name', SITE_NAME);
  upsertMeta('property', 'og:locale', SITE_LOCALE);
  upsertMeta('property', 'og:title', fullTitle);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', url);
  upsertMeta('property', 'og:image', image);
  upsertMeta('property', 'og:image:alt', pageTitle);
  upsertMeta('property', 'article:published_time', type === 'article' ? opts.publishedTime : undefined);
  upsertMeta('property', 'article:modified_time', type === 'article' ? opts.modifiedTime : undefined);

  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', fullTitle);
  upsertMeta('name', 'twitter:description', description);
  upsertMeta('name', 'twitter:image', image);

  setJsonLd(opts.jsonLd);
}

export const breadcrumbLd = (items: Array<{ name: string; path: string }>) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: it.name,
    item: absoluteUrl(it.path),
  })),
});
