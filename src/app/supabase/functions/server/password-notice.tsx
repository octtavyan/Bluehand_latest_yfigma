// "Your password was changed" notification, sent through the Resend settings stored in the KV table.

import { escapeHtml } from "./security.tsx";

export interface EmailSettings {
  apiKey?: string;
  fromEmail?: string;
  fromName?: string;
}

export interface NoticeInput {
  userEmail: string;
  userName: string;
  changedBy: string;
}

export async function sendPasswordNotice(
  loadSettings: () => Promise<EmailSettings | null>,
  input: NoticeInput,
  fetchFn: typeof fetch = fetch,
): Promise<Record<string, unknown>> {
  const settings = await loadSettings();
  if (!settings?.apiKey) return { success: false, error: "email_not_configured" };
  const from = `${settings.fromName || "BlueHand Canvas"} <${settings.fromEmail || "onboarding@resend.dev"}>`;
  const response = await fetchFn("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${settings.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [input.userEmail],
      subject: "Parola contului BlueHand Canvas a fost schimbată",
      html: `<p>Bună, ${escapeHtml(input.userName)},</p>` +
        `<p>Parola contului tău de administrare a fost schimbată de ${escapeHtml(input.changedBy)}.</p>` +
        `<p>Dacă nu te aștepți la această schimbare, contactează un administrator.</p>`,
    }),
  });
  if (response.ok) return { success: true };
  const text = await response.text();
  const isDomainError = response.status === 403 && /verify a domain|testing emails/i.test(text);
  return isDomainError
    ? { success: false, error: "email_domain_not_verified", isDomainError: true, userMessage: "Domeniul de email nu este verificat în Resend (mod testare)." }
    : { success: false, error: "email_send_failed" };
}
