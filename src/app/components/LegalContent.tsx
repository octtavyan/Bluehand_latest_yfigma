import React, { useEffect, useMemo, useState } from 'react';
import { serverFetch } from '../lib/serverApi';
import { DEFAULT_GDPR, DEFAULT_TERMS } from '../lib/legalDefaults';

export type LegalType = 'terms' | 'gdpr';

export const LEGAL_KEYS: Record<LegalType, { key: string; legacy: string; fallback: string }> = {
  terms: { key: 'legal_terms_and_conditions', legacy: 'legal_pages_terms', fallback: DEFAULT_TERMS },
  gdpr: { key: 'legal_gdpr_policy', legacy: 'legal_pages_gdpr', fallback: DEFAULT_GDPR },
};

export async function fetchLegalText(type: LegalType): Promise<string> {
  const { key, legacy } = LEGAL_KEYS[type];
  for (const k of [key, legacy]) {
    try {
      const res = await serverFetch(`/kv/get?key=${k}`);
      if (!res.ok) continue;
      const data = await res.json();
      if (typeof data.value === 'string' && data.value.trim()) return data.value;
    } catch (e) {
      console.error('Error loading legal page', e);
    }
  }
  return '';
}

const looksLikeHtml = (s: string) => /<\/?(h[1-6]|p|ul|ol|li|div|br|strong|em|a|span|table)\b/i.test(s);

function sanitize(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,iframe,object,embed,link,meta,form').forEach((n) => n.remove());
  doc.body.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || ((name === 'href' || name === 'src') && /^\s*(javascript|data):/i.test(attr.value))) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}

type Block = { kind: 'h' | 'p' | 'ul'; lines: string[] };

const BULLET = /^\s*[-•*–]\s+/;
const isHeading = (l: string) => {
  const t = l.trim();
  if (t.length > 90 || /[.;,:]$/.test(t)) return false;
  return /^(\d+(\.\d+)*[.)]?|[IVX]+\.|Art(icolul)?\.?\s*\d+)\s+\S/i.test(t) || (t.length > 3 && t === t.toUpperCase() && /[A-ZĂÂÎȘȚ]/.test(t));
};

function parsePlain(text: string): Block[] {
  const blocks: Block[] = [];
  const push = (kind: Block['kind'], line: string) => {
    const last = blocks[blocks.length - 1];
    if (kind === 'ul' && last?.kind === 'ul') last.lines.push(line);
    else blocks.push({ kind, lines: [line] });
  };
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: 'p', lines: para });
    para = [];
  };
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (BULLET.test(raw)) { flush(); push('ul', line.replace(BULLET, '')); }
    else if (isHeading(line)) { flush(); push('h', line); }
    else para.push(line);
  }
  flush();
  return blocks;
}

const HTML_STYLES =
  '[&_h1]:text-3xl [&_h1]:font-semibold [&_h1]:mt-10 [&_h1]:mb-4 ' +
  '[&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:mt-10 [&_h2]:mb-4 [&_h2]:pt-6 [&_h2]:border-t [&_h2]:border-gray-200 first:[&_h2]:border-0 first:[&_h2]:mt-0 first:[&_h2]:pt-0 ' +
  '[&_h3]:text-xl [&_h3]:font-semibold [&_h3]:mt-6 [&_h3]:mb-3 ' +
  '[&_p]:mb-5 [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:ml-6 [&_ul]:mb-5 [&_ol]:list-decimal [&_ol]:ml-6 [&_ol]:mb-5 ' +
  '[&_li]:mb-2 [&_li]:leading-relaxed [&_strong]:font-semibold [&_strong]:text-gray-900 [&_a]:text-[#4F8EF7] [&_a]:underline';

export const LegalBody: React.FC<{ text: string }> = ({ text }) => {
  const html = useMemo(() => (looksLikeHtml(text) ? sanitize(text) : null), [text]);
  const blocks = useMemo(() => (html === null ? parsePlain(text) : []), [html, text]);

  if (html !== null) {
    return <div className={`text-gray-700 text-base ${HTML_STYLES}`} dangerouslySetInnerHTML={{ __html: html }} />;
  }
  return (
    <div className="text-gray-700 text-base">
      {blocks.map((b, i) =>
        b.kind === 'h' ? (
          <h2 key={i} className="text-2xl font-semibold text-gray-900 mt-10 mb-4 pt-6 border-t border-gray-200 first:border-0 first:mt-0 first:pt-0">{b.lines[0]}</h2>
        ) : b.kind === 'ul' ? (
          <ul key={i} className="list-disc ml-6 mb-5">
            {b.lines.map((l, j) => <li key={j} className="mb-2 leading-relaxed">{l}</li>)}
          </ul>
        ) : (
          <p key={i} className="mb-5 leading-relaxed">
            {b.lines.map((l, j) => <React.Fragment key={j}>{j > 0 && <br />}{l}</React.Fragment>)}
          </p>
        ),
      )}
    </div>
  );
};

export const LegalContent: React.FC<{ type: LegalType }> = ({ type }) => {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetchLegalText(type).then((t) => alive && setText(t || LEGAL_KEYS[type].fallback));
    return () => { alive = false; };
  }, [type]);
  if (text === null) return <div className="h-64 animate-pulse rounded-2xl bg-gray-100" />;
  return <LegalBody text={text} />;
};
