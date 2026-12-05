import { env, HttpError } from "./http.ts";
import { emailIdempotencyKey } from "./brevo.ts";

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]!),
  );
export interface MailSection {
  label: string;
  text: string;
  link?: string;
}
export function brandedEmail(
  title: string,
  eyebrow: string,
  sections: MailSection[],
  footer: string,
) {
  const block = (s: string) => escape(s).replace(/\n/g, "<br>");
  return {
    textContent: [
      eyebrow,
      title,
      ...sections.map((s) => [s.label, s.text].filter(Boolean).join("\n")),
      footer,
      "DayWrite",
    ].join("\n\n"),
    htmlContent:
      `<!doctype html><html><body style="margin:0;background:#f7f4ee;color:#292b38;font:16px/1.6 Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" style="max-width:560px;background:white;border-radius:20px;border:1px solid #e5e1d9" cellpadding="0" cellspacing="0"><tr><td style="padding:24px;background:#e2efe7;color:#345849;border-radius:20px 20px 0 0"><img src="https://formabit.in/daywrite-icon.png" width="42" height="42" alt="" style="vertical-align:middle;border-radius:10px"> <b style="font-size:22px;vertical-align:middle">DayWrite</b></td></tr><tr><td style="padding:24px 26px 8px"><small style="color:#59655f">${
        escape(eyebrow)
      }</small><h1 style="font: bold 28px/1.2 Georgia,serif;margin:8px 0 12px">${
        escape(title)
      }</h1></td></tr>${
        sections.map((s) =>
          `<tr><td style="padding:5px 26px 16px">${
            s.label
              ? `<h2 style="font:bold 15px Arial;color:#506456;margin:0 0 5px">${
                escape(s.label)
              }</h2>`
              : ""
          }<p style="margin:0;overflow-wrap:anywhere">${block(s.text)}</p>${
            s.link && /^https?:\/\//.test(s.link)
              ? `<a style="display:inline-block;padding:10px 18px;background:#345849;color:white;border-radius:10px" href="${
                escape(s.link)
              }">Continue to DayWrite</a>`
              : ""
          }</td></tr>`
        ).join("")
      }<tr><td style="padding:18px 26px;border-top:1px solid #e5e1d9;color:#665f5b;font-size:13px">${
        escape(footer)
      }<br><a href="https://formabit.in/support/" style="color:#345849">DayWrite support</a></td></tr></table></td></tr></table></body></html>`,
  };
}
export async function sendBrandedEmail(
  to: string,
  subject: string,
  eyebrow: string,
  sections: MailSection[],
  footer: string,
  key: string,
) {
  const payload = JSON.stringify({
    sender: {
      email: env("BREVO_SENDER_EMAIL"),
      name: Deno.env.get("BREVO_SENDER_NAME") || "DayWrite",
    },
    to: [{ email: to }],
    subject,
    ...brandedEmail(subject, eyebrow, sections, footer),
    headers: { idempotencyKey: await emailIdempotencyKey(key, 0) },
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": env("BREVO_API_KEY"),
        "Content-Type": "application/json",
      },
      body: payload,
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    if (
      r?.ok ||
      (await r?.json().catch(() => null))?.code === "duplicate_parameter"
    ) return;
    if (r && r.status < 500) break;
  }
  throw new HttpError(503, "Brevo did not accept the email.");
}
