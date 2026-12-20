/**
 * Mazey Blazey newsletter helper (Cloudflare Worker)
 *
 * The sign-up box on embstudioau.com sends the visitor's email address here.
 * This helper keeps the Resend key private (it never appears on the web page),
 * adds the person to Resend, and tells Resend they joined (event "newsletter.signup").
 * The welcome email itself is sent by a Resend Automation using the Mazey welcome template.
 *
 * Re-engagement ("Still with me?"):
 *   - Resend tells this helper every time someone opens or clicks an email (a webhook).
 *     The helper notes the date in a small Cloudflare storage box (KV) called ACTIVITY.
 *   - Once a day (a Cron Trigger) it looks for subscribers with no opens or clicks for
 *     QUIET_DAYS days and sends Resend the event "newsletter.quiet" with their own stay link.
 *     The Re-engagement Automation then sends the "Still with me?" email.
 *   - Tapping "Yes, keep me on the list" opens /stay. After they confirm, the helper sends
 *     the event "newsletter.stay", so the Automation knows to keep them.
 *
 * Settings to add in Cloudflare (Worker > Settings > Variables and Secrets):
 *   RESEND_API_KEY     (Secret)  a Resend key with "Full access"
 *   RESEND_SEGMENT_ID  (Text)    the ID of the "Newsletter" segment in Resend
 *   FROM_ADDRESS       (Text)    no longer used here (the sender is set in the Resend Automation); safe to leave
 *   REPLY_TO           (Text)    no longer used here (set reply-to in the Resend Automation); safe to leave
 *   SIGNUP_EVENT       (Text)    optional, defaults to newsletter.signup (must match the Automation trigger)
 *   RESEND_WEBHOOK_SECRET (Secret) the signing secret Resend shows for the webhook (starts with whsec_)
 *   QUIET_DAYS         (Text)    optional, days with no opens or clicks before the check-in, default 90
 *   TRACKING_START     (Text)    optional, the date tracking began (YYYY-MM-DD), default 2026-12-18.
 *                                Nobody counts as quiet from before this date, because we have no history.
 *   TEST_ONLY_EMAIL    (Text)    only while testing: the daily check looks at this one address and nobody else.
 *                                Delete it when the test is done.
 *   GIFT_URL           (Text)    the secret gift link put in the gift email, e.g. the Undertow Gumroad link with the
 *                                100% off code on the end: https://embstudioau.gumroad.com/l/undertow/<CODE>
 *   GIFT_EVENT         (Text)    optional, defaults to gift.unlocked (must match the Gift Automation trigger)
 * Bindings: KV namespace bound as ACTIVITY. Cron Trigger: once a day, e.g. "0 2 * * *".
 *
 * Secret gift (feedback + sign-up):
 *   - When someone finishes the feedback questions, the page sends their email to POST /gift.
 *     The helper notes "feedback done" for that address in ACTIVITY and makes sure they are on the list
 *     (signing them up if they are new, with the normal welcome email).
 *   - Once both are true, and only once per address, it sends Resend the event "gift.unlocked" with
 *     gift_url. The Gift Automation in Resend then sends the gift email. The gift only ever goes to the
 *     inbox, so a made-up address gets nothing.
 *
 * Address: https://subscribe.embstudioau.com
 *   POST /             add a subscriber   body: {"email": "...", "website": ""}
 *   GET  /unsubscribe  "are you sure?" page (kept so links in welcome emails already sent still work)
 *   POST /unsubscribe  does the unsubscribe (that page's button, or the email app's one-click button)
 *   POST /resend-events  Resend webhook (email.opened, email.clicked)
 *   GET  /stay         "keep me on the list?" page
 *   POST /stay         confirms it (that page's button)
 *   POST /gift         feedback done: unlock the gift   body: {"email": "...", "website": ""}
 */

const ALLOWED_ORIGINS = [
  "https://embstudioau.com",
  "https://www.embstudioau.com",
  "https://blazeybaby03.github.io",
];
const RESEND = "https://api.resend.com";
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;
const STAY_BASE = "https://subscribe.embstudioau.com/stay";
const DAY = 24 * 60 * 60 * 1000;
const MAX_ASKS_PER_DAY = 20; // keeps each daily run small and well inside Cloudflare's limits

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
    if (url.pathname === "/stay" && (request.method === "GET" || request.method === "POST")) {
      return stay(request, url, env);
    }
    if (url.pathname === "/resend-events" && request.method === "POST") {
      return resendEvents(request, env);
    }
    if (url.pathname === "/gift" && request.method === "POST") {
      if (!ALLOWED_ORIGINS.includes(origin)) return json({ ok: false, error: "not_allowed" }, 403, cors);
      return gift(request, env, cors);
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

    const res = await subscribe(email, env);
    if (!res.ok) return json({ ok: false, error: "server" }, 502, cors);
    return json({ ok: true, already: !!res.already }, 200, cors);
  },

  // Runs once a day (Cron Trigger).
  async scheduled(event, env, ctx) {
    ctx.waitUntil(findQuietSubscribers(env));
  },
};

// ---------- Sign-up ----------

// Adds the address to the Newsletter list. New people get the welcome email (via the signup event).
// Returns { ok, already } where already = they were a contact before.
async function subscribe(email, env) {
  const contact = { email, unsubscribed: false };
  if (env.RESEND_SEGMENT_ID) contact.segments = [{ id: env.RESEND_SEGMENT_ID }];
  const added = await resend(env, "POST", "/contacts", contact);

  if (!added.ok) {
    const text = JSON.stringify(added.data || {}).toLowerCase();
    console.log("Resend contact error", added.status, text);
    // Only a real "this person is already a contact" counts as already subscribed.
    // Anything else (for example a wrong segment ID: "segment does not exist") is an error.
    if (added.status === 409 || text.includes("already exist")) return { ok: true, already: true };
    return { ok: false };
  }

  // Tell Resend someone new joined. A Resend Automation listening for this event
  // sends the welcome email (the "Mazey welcome" template). If this fails, the
  // person is still subscribed; they just miss the welcome.
  try {
    const ev = await resend(env, "POST", "/events/send", {
      event: env.SIGNUP_EVENT || "newsletter.signup",
      email,
    }, { "Idempotency-Key": `signup-${email}` });
    if (!ev.ok) console.log("Resend event error", ev.status, JSON.stringify(ev.data));
  } catch (e) {
    console.log("Resend event failed", String(e));
  }
  return { ok: true, already: false };
}

// ---------- Secret gift ----------

// The page calls this once the visitor has finished the feedback questions.
// Gift = feedback done + on the list. One gift per address, sent by email only.
async function gift(request, env, cors) {
  let body;
  try { body = await request.json(); } catch { body = {}; }
  if (body.website) return json({ ok: true }, 200, cors); // spam robot

  const email = String(body.email || "").trim().toLowerCase();
  if (email.length > 320 || !EMAIL_RE.test(email)) return json({ ok: false, error: "bad_email" }, 400, cors);
  if (!env.ACTIVITY || !env.GIFT_URL) {
    console.log("Gift: ACTIVITY storage or GIFT_URL is not set up");
    return json({ ok: false, error: "server" }, 503, cors);
  }

  await env.ACTIVITY.put("feedback:" + email, new Date().toISOString());

  // Make sure they're on the list. Someone who joined before (even long ago) counts,
  // unless they unsubscribed: then giving their email again here means they want back in.
  const sub = await subscribe(email, env);
  if (!sub.ok) return json({ ok: false, error: "server" }, 502, cors);
  if (sub.already) {
    const c = await resend(env, "GET", `/contacts/${encodeURIComponent(email)}`);
    if (c.ok && c.data && c.data.unsubscribed) {
      await resend(env, "PATCH", `/contacts/${encodeURIComponent(email)}`, { unsubscribed: false });
    }
  }

  if (await env.ACTIVITY.get("gift:" + email)) {
    return json({ ok: true, gift: "already", joined: !sub.already }, 200, cors);
  }

  const ev = await resend(env, "POST", "/events/send", {
    event: env.GIFT_EVENT || "gift.unlocked",
    email,
    data: { gift_url: env.GIFT_URL },
  }, { "Idempotency-Key": `gift-${email}` });
  if (!ev.ok) {
    console.log("Resend gift event error", ev.status, JSON.stringify(ev.data));
    return json({ ok: false, error: "server" }, 502, cors);
  }
  await env.ACTIVITY.put("gift:" + email, new Date().toISOString());
  return json({ ok: true, gift: "sent", joined: !sub.already }, 200, cors);
}

// ---------- Re-engagement ----------

// Resend webhook: someone opened or clicked an email. Note the date.
async function resendEvents(request, env) {
  const body = await request.text();
  if (!(await verifyWebhook(request, body, env))) {
    return new Response("Bad signature", { status: 401 });
  }
  let evt;
  try { evt = JSON.parse(body); } catch { return new Response("Bad JSON", { status: 400 }); }
  if (evt.type === "email.opened" || evt.type === "email.clicked") {
    const to = evt.data && evt.data.to;
    const list = Array.isArray(to) ? to : to ? [to] : [];
    for (const raw of list) {
      const email = emailOnly(raw);
      if (email) await markActive(env, email);
    }
  }
  return new Response("ok");
}

// Once a day: who has gone quiet? Send each of them the "newsletter.quiet" event.
async function findQuietSubscribers(env) {
  if (!env.ACTIVITY) { console.log("Re-engagement: ACTIVITY storage is not connected"); return; }
  const quietDays = env.QUIET_DAYS !== undefined && env.QUIET_DAYS !== "" && !isNaN(Number(env.QUIET_DAYS)) ? Number(env.QUIET_DAYS) : 90;
  const start = Date.parse(env.TRACKING_START || "2026-12-18T00:00:00Z") || Date.now();
  const now = Date.now();
  let after = null, asked = 0, checked = 0;

  while (asked < MAX_ASKS_PER_DAY) {
    const q = new URLSearchParams({ limit: "100" });
    if (env.RESEND_SEGMENT_ID) q.set("segment_id", env.RESEND_SEGMENT_ID);
    if (after) q.set("after", after);
    const page = await resend(env, "GET", "/contacts?" + q.toString());
    if (!page.ok) { console.log("Re-engagement: contact list error", page.status, JSON.stringify(page.data)); return; }
    const contacts = (page.data && page.data.data) || [];

    for (const c of contacts) {
      if (asked >= MAX_ASKS_PER_DAY) break;
      if (c.unsubscribed || !c.email) continue;
      if (env.TEST_ONLY_EMAIL && c.email.toLowerCase() !== env.TEST_ONLY_EMAIL.toLowerCase()) continue;
      checked++;
      const email = c.email.toLowerCase();
      if (await env.ACTIVITY.get("asked:" + email)) continue; // already asked recently

      const last = Date.parse(await env.ACTIVITY.get("last:" + email) || "") || 0;
      const joined = Date.parse(String(c.created_at || "").replace(" ", "T")) || 0;
      const since = Math.max(last, joined, start);
      if (now - since < quietDays * DAY) continue;

      const stayUrl = `${STAY_BASE}?e=${encodeURIComponent(email)}&t=${await signStay(email, env)}`;
      const month = new Date(now).toISOString().slice(0, 7);
      const ev = await resend(env, "POST", "/events/send", {
        event: "newsletter.quiet",
        email,
        payload: { stay_url: stayUrl },
      }, { "Idempotency-Key": `quiet-${email}-${month}` });
      if (!ev.ok) { console.log("Re-engagement: event error", email, ev.status, JSON.stringify(ev.data)); continue; }
      // Remember we asked, so we don't ask again while they decide (the Automation waits 14 days).
      await env.ACTIVITY.put("asked:" + email, new Date(now).toISOString(), { expirationTtl: 45 * 24 * 60 * 60 });
      asked++;
      await new Promise(r => setTimeout(r, 600)); // stay under Resend's request limit
    }

    if (!page.data.has_more || contacts.length === 0) break;
    after = contacts[contacts.length - 1].id;
  }
  console.log(`Re-engagement: checked ${checked}, asked ${asked}`);
}

// GET shows a "keep me" button (so email link-scanners can't confirm by accident).
// POST confirms: tells Resend "newsletter.stay" and marks them active again.
async function stay(request, url, env) {
  const email = (url.searchParams.get("e") || "").toLowerCase();
  const token = url.searchParams.get("t") || "";
  const valid = email && token && token === (await signStay(email, env));
  let message, button = "";
  if (!valid) {
    message = "That link didn't work. Just reply to any Mazey Blazey email and I'll keep you on the list.";
  } else if (request.method === "GET") {
    message = "Keep " + escapeHtml(email) + " on the Mazey Blazey newsletter?";
    button = `<form method="post" action="${escapeHtml(url.pathname + url.search)}"><button style="margin-top:8px;padding:12px 22px;border:0;border-radius:12px;background:#D92332;color:#fff;font-size:1rem;font-weight:700;cursor:pointer">Yes, keep me on the list</button></form>`;
  } else {
    const ev = await resend(env, "POST", "/events/send", { event: "newsletter.stay", email },
      { "Idempotency-Key": `stay-${email}-${new Date().toISOString().slice(0, 10)}` });
    if (ev.ok) {
      // In case the 14 days already ran out and they were taken off, put them back on.
      await resend(env, "PATCH", `/contacts/${encodeURIComponent(email)}`, { unsubscribed: false });
      await markActive(env, email);
      if (env.ACTIVITY) await env.ACTIVITY.delete("asked:" + email);
      message = "Yay, you're staying! Thanks for letting me know. New songs are on the way.";
    } else {
      console.log("Resend stay event error", ev.status, JSON.stringify(ev.data));
      message = "Something went wrong. Please try again in a minute, or reply to any Mazey Blazey email and I'll keep you on the list.";
    }
  }
  return page(message, button);
}

async function markActive(env, email) {
  if (env.ACTIVITY) await env.ACTIVITY.put("last:" + email, new Date().toISOString());
}

// "Mazey <a@b.com>" -> "a@b.com"
function emailOnly(raw) {
  const m = String(raw).match(/<([^>]+)>/);
  const email = (m ? m[1] : String(raw)).trim().toLowerCase();
  return EMAIL_RE.test(email) ? email : "";
}

// Checks the webhook really came from Resend (Resend signs webhooks the Svix way).
async function verifyWebhook(request, body, env) {
  const secret = env.RESEND_WEBHOOK_SECRET || "";
  const id = request.headers.get("svix-id");
  const ts = request.headers.get("svix-timestamp");
  const sigs = request.headers.get("svix-signature");
  if (!secret || !id || !ts || !sigs) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 5 * 60) return false; // older than 5 minutes
  const keyBytes = Uint8Array.from(atob(secret.replace(/^whsec_/, "")), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));
  return sigs.split(" ").some(s => s.split(",")[1] === expected);
}

// A short code that proves a stay link came from us.
async function signStay(email, env) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode("stay:" + env.RESEND_API_KEY),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(email));
  return [...new Uint8Array(sig)].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
}

function page(message, button) {
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mazey Blazey newsletter</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#3B090D;color:#EEEAE3;font-family:system-ui,sans-serif;text-align:center;padding:24px">
<div><p style="font-size:1.1rem;max-width:28em">${message}</p>${button}<p><a style="color:#FFD6DA" href="https://embstudioau.com">Back to embstudioau.com</a></p></div></body>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

// GET shows a "confirm" button (so email link-scanners can't unsubscribe people by accident).
// POST does the unsubscribe: from that button, or from the one-click button in Gmail/Apple Mail.
async function unsubscribe(request, url, env) {
  const email = (url.searchParams.get("e") || "").toLowerCase();
  const token = url.searchParams.get("t") || "";
  const valid = email && token && token === (await sign(email, env));
  let message, button = "";
  if (!valid) {
    message = "That unsubscribe link didn't work. Reply to any Mazey Blazey email and you'll be removed by hand.";
  } else if (request.method === "GET") {
    message = "Unsubscribe " + escapeHtml(email) + " from the Mazey Blazey newsletter?";
    button = `<form method="post" action="${escapeHtml(url.pathname + url.search)}"><button style="margin-top:8px;padding:12px 22px;border:0;border-radius:12px;background:#D92332;color:#fff;font-size:1rem;font-weight:700;cursor:pointer">Yes, unsubscribe me</button></form>`;
  } else {
    const res = await resend(env, "PATCH", `/contacts/${encodeURIComponent(email)}`, { unsubscribed: true });
    if (res.ok || res.status === 404) {
      message = "You're unsubscribed. You won't get any more Mazey Blazey newsletters.";
    } else {
      console.log("Resend unsubscribe error", res.status, JSON.stringify(res.data));
      message = "Something went wrong. Please try again in a minute, or reply to any Mazey Blazey email and you'll be removed by hand.";
    }
  }
  const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mazey Blazey newsletter</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#3B090D;color:#EEEAE3;font-family:system-ui,sans-serif;text-align:center;padding:24px">
<div><p style="font-size:1.1rem;max-width:28em">${message}</p>${button}<p><a style="color:#FFD6DA" href="https://embstudioau.com">Back to embstudioau.com</a></p></div></body>`;
  return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function resend(env, method, path, payload, extraHeaders = {}) {
  const res = await fetch(RESEND + path, {
    method,
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "User-Agent": "emb-newsletter/1.0", // Resend rejects requests without one
      ...extraHeaders,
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
