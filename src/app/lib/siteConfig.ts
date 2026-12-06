const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_SITE_URL;

export const SITE_URL = (envUrl || 'https://bluehand.ro').replace(/\/+$/, '');
export const SITE_NAME = 'BlueHand Canvas';
export const SITE_LOCALE = 'ro_RO';
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-default.png`;
export const DEFAULT_TITLE = 'Tablouri Canvas Personalizate din Poza Ta';
export const DEFAULT_DESCRIPTION =
  'Transformă fotografiile tale în tablouri canvas personalizate sau alege dintr-o colecție de mii de imagini. Alege dimensiunea și rama, comandă online și primești acasă oriunde în România.';
export const CONTACT = {
  phone: '+40752109002',
  email: 'hello@bluehand.ro',
  facebook: 'https://www.facebook.com/Bluehand.Company',
  instagram: 'https://www.instagram.com/bluehand2026',
};
