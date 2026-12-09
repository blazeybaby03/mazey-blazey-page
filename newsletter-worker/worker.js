/**
 * EMB Studio newsletter helper (Cloudflare Worker)
 *
 * The sign-up box on embstudioau.com sends the visitor's email address here.
 * This helper keeps the Resend key private (it never appears on the web page),
 * adds the person to Resend, and sends them a welcome email.
 *
 * Settings to add in Cloudflare (Worker > Settings > Variables and Secrets):
 *   RESEND_API_KEY     (Secret)  a Resend key with "Full access"
 *   RESEND_SEGMENT_ID  (Text)    the ID of the "Newsletter" segment in Resend
 *   FROM_ADDRESS       (Text)    e.g.  Mazey Blazey <news@mailing.embstudioau.com>
 *   REPLY_TO           (Text)    optional, an inbox you read, e.g. hello@embstudioau.com
 *
 * Address: https://subscribe.embstudioau.com
 *   POST /             add a subscriber   body: {"email": "...", "website": ""}
 *   GET  /unsubscribe  "are you sure?" page linked from the welcome email
 *   POST /unsubscribe  does the unsubscribe (that page's button, or the email app's one-click button)
 */

const ALLOWED_ORIGINS = [
  "https://embstudioau.com",
  "https://www.embstudioau.com",
  "https://blazeybaby03.github.io",
];
const RESEND = "https://api.resend.com";
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const cors = corsHeaders(origin);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (url.pathname === "/unsubscribe" && (request.method === "GET" || request.method === "POST")) {
      return unsubscribe(request, url, env);
    }
    if (request.method !== "POST" || url.pathname !== "/") {
      return new Response("Not found", { status: 404 });
    }
    if (!ALLOWED_ORIGINS.includes(origin)) {
      return json({ ok: false, error: "not_allowed" }, 403, cors);
    }

    let body;
    try { body = await request.json(); } catch { body = {}; }

    // Hidden "website" box: people never see it, spam robots fill it in.
    if (body.website) return json({ ok: true }, 200, cors);

    const email = String(body.email || "").trim().toLowerCase();
    if (email.length > 320 || !EMAIL_RE.test(email)) {
      return json({ ok: false, error: "bad_email" }, 400, cors);
    }

    const contact = { email, unsubscribed: false };
    if (env.RESEND_SEGMENT_ID) contact.segments = [{ id: env.RESEND_SEGMENT_ID }];
    const added = await resend(env, "POST", "/contacts", contact);

    if (!added.ok) {
      const text = JSON.stringify(added.data || {}).toLowerCase();
      console.log("Resend contact error", added.status, text);
      // Only a real "this person is already a contact" counts as already subscribed.
      // Anything else (for example a wrong segment ID: "segment does not exist") is an error.
      if (added.status === 409 || text.includes("already exist")) {
        return json({ ok: true, already: true }, 200, cors);
      }
      return json({ ok: false, error: "server" }, 502, cors);
    }

    // Welcome email. If it fails, the person is still subscribed.
    try {
      const unsubUrl = `${url.origin}/unsubscribe?e=${encodeURIComponent(email)}&t=${await sign(email, env)}`;
      const mail = welcomeEmail(unsubUrl);
      const msg = {
        from: env.FROM_ADDRESS || "Mazey Blazey <news@mailing.embstudioau.com>",
        to: [email],
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        headers: { "List-Unsubscribe": `<${unsubUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      };
      if (env.REPLY_TO) msg.reply_to = env.REPLY_TO;
      const sent = await resend(env, "POST", "/emails", msg);
      if (!sent.ok) console.log("Resend welcome email error", sent.status, JSON.stringify(sent.data));
    } catch (e) {
      console.log("Welcome email failed", String(e));
    }

    return json({ ok: true }, 200, cors);
  },
};

// GET shows a "confirm" button (so email link-scanners can't unsubscribe people by accident).
// POST does the unsubscribe: from that button, or from the one-click button in Gmail/Apple Mail.
async function unsubscribe(request, url, env) {
  const email = (url.searchParams.get("e") || "").toLowerCase();
  const token = url.searchParams.get("t") || "";
  const valid = email && token && token === (await sign(email, env));
  let message, button = "";
  if (!valid) {
    message = "That unsubscribe link didn't work. Reply to any EMB Studio email and you'll be removed by hand.";
  } else if (request.method === "GET") {
    message = "Unsubscribe " + escapeHtml(email) + " from the EMB Studio newsletter?";
    button = `<form method="post" action="${escapeHtml(url.pathname + url.search)}"><button style="margin-top:8px;padding:12px 22px;border:0;border-radius:12px;background:#D92332;color:#fff;font-size:1rem;font-weight:700;cursor:pointer">Yes, unsubscribe me</button></form>`;
  } else {
    const res = await resend(env, "PATCH", `/contacts/${encodeURIComponent(email)}`, { unsubscribed: true });
    if (res.ok || res.status === 404) {
      message = "You're unsubscribed. You won't get any more EMB Studio newsletters.";
    } else {
      console.log("Resend unsubscribe error", res.status, JSON.stringify(res.data));
      message = "Something went wrong. Please try again in a minute, or reply to any EMB Studio email and you'll be removed by hand.";
    }
  }
  const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>EMB Studio newsletter</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#3B090D;color:#EEEAE3;font-family:system-ui,sans-serif;text-align:center;padding:24px">
<div><p style="font-size:1.1rem;max-width:28em">${message}</p>${button}<p><a style="color:#FFD6DA" href="https://embstudioau.com">Back to embstudioau.com</a></p></div></body>`;
  return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function welcomeEmail(unsubUrl) {
  const subject = "You're in. Welcome to EMB Studio";
  const text = [
    "Hey, it's Mazey.",
    "",
    "Thank you for joining the EMB Studio newsletter.",
    "",
    "Whenever there's something new, you'll hear it here first: new songs before anyone else, the stories behind them, and the odd Deep Focus mix for when you need to get things done.",
    "",
    "While you wait for the first one, the latest songs are here: https://embstudioau.com",
    "",
    "Talk soon,",
    "Mazey Blazey",
    "EMB Studio",
    "",
    `Changed your mind? Unsubscribe here: ${unsubUrl}`,
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#1A0406">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#1A0406"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#3B090D;border-radius:16px;color:#EEEAE3;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55">
<tr><td style="padding:32px 28px 8px;font-size:22px;font-weight:700;letter-spacing:.04em;color:#FFFFFF">YOU'RE IN.</td></tr>
<tr><td style="padding:8px 28px">
<p style="margin:0 0 14px">Hey, it's Mazey.</p>
<p style="margin:0 0 14px">Thank you for joining the EMB Studio newsletter.</p>
<p style="margin:0 0 14px">Whenever there's something new, you'll hear it here first: new songs before anyone else, the stories behind them, and the odd Deep Focus mix for when you need to get things done.</p>
<p style="margin:0 0 22px">While you wait for the first one, the latest songs are here:</p>
<p style="margin:0 0 26px"><a href="https://embstudioau.com/?utm_source=newsletter&amp;utm_medium=email&amp;utm_campaign=welcome" style="display:inline-block;background:#D92332;color:#FFFFFF;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:12px">Listen now</a></p>
<p style="margin:0">Talk soon,<br>Mazey Blazey<br><span style="color:#BDB7AE">EMB Studio</span></p>
</td></tr>
<tr><td style="padding:24px 28px 28px;font-size:12px;color:#BDB7AE">You're getting this because you signed up at embstudioau.com. <a href="${unsubUrl.replace(/&/g, "&amp;")}" style="color:#FFD6DA">Unsubscribe</a></td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

async function resend(env, method, path, payload) {
  const res = await fetch(RESEND + path, {
    method,
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "User-Agent": "emb-newsletter/1.0", // Resend rejects requests without one
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch {}
  return { ok: res.ok, status: res.status, data };
}

// A short code that proves an unsubscribe link came from us (made from the secret Resend key).
async function sign(email, env) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode("unsubscribe:" + env.RESEND_API_KEY),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(email));
  return [...new Uint8Array(sig)].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
}

function corsHeaders(origin) {
  const h = { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" };
  if (ALLOWED_ORIGINS.includes(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), { status, headers: { ...headers, "Content-Type": "application/json" } });
}
