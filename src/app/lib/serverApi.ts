import { projectId, publicAnonKey } from '../utils/supabase/info';
import { supabase } from './supabase';

export const SERVER_URL = `https://${projectId}.supabase.co/functions/v1/make-server-bbc0c500`;

export const serverHeaders = (extra: Record<string, string> = {}): Record<string, string> => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${publicAnonKey}`,
  ...extra,
});

/** fetch against the edge server, sending the admin session JWT when one exists. */
export async function serverFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token ?? publicAnonKey;
  return fetch(`${SERVER_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
      Authorization: `Bearer ${token}`,
    },
  });
}

/** 404/405/5xx/network means the hardened edge function is not deployed yet. */
export const isServerUnavailable = (res: Response | null): boolean =>
  !res || res.status === 404 || res.status === 405 || res.status >= 500;
