// Send mail through Microsoft Graph (Exchange Online) using client credentials.
// Requires Azure AD App with Mail.Send (Application) limited to MAIL_SENDER via Exchange Application Access Policy.
import { requireEnv } from "./env.js";

async function graphToken() {
  const tenant = requireEnv("MS_TENANT_ID");
  const res = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: requireEnv("MS_CLIENT_ID"),
      client_secret: requireEnv("MS_CLIENT_SECRET"),
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    }),
  });
  if (!res.ok) throw new Error(`Graph token error: ${res.status}`);
  return (await res.json()).access_token;
}

export async function sendMail({ to, subject, text }) {
  const sender = requireEnv("MAIL_SENDER");
  const token = await graphToken();
  const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender)}/sendMail`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        subject,
        body: { contentType: "Text", content: text },
        toRecipients: [{ emailAddress: { address: to } }],
      },
      saveToSentItems: false,
    }),
  });
  if (!res.ok) throw new Error(`Graph sendMail error: ${res.status}`);
}
