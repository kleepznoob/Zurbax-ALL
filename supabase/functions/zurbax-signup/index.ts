// zurbax-signup: create a Zurbax account (username + password) for Zurbax Chat.
// Internally the auth system needs an address, so it is stored as username@zurbax.com.
// Public endpoint (no JWT): it does its own validation and rate limiting.
// Mailboxes are parked for a later release (MAILBOXES = false). When turned on
// and the CPANEL_USER / CPANEL_TOKEN secrets are set, it also creates a mailbox.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const USERNAME = /^[a-z0-9][a-z0-9._-]{2,23}$/;
const RESERVED = new Set(["admin", "administrator", "root", "postmaster", "hostmaster", "webmaster", "abuse", "security",
  "support", "help", "info", "noreply", "no-reply", "mail", "mailer-daemon", "zurbax", "system", "official", "staff",
  "billing", "sales", "contact", "news", "team", "moderator", "mod", "everyone", "here"]);
const DAILY_LIMIT = 3;
const MAILBOXES = false; // email comes later
const MAILBOX_QUOTA_MB = 500;

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function cpanel(fn: string, params: Record<string, string>) {
  const user = Deno.env.get("CPANEL_USER"), token = Deno.env.get("CPANEL_TOKEN");
  if (!MAILBOXES || !user || !token) return null; // mailbox creation off / not configured
  const host = Deno.env.get("CPANEL_HOST") ?? "cpanel.zurbax.com";
  const r = await fetch(`https://${host}:2083/execute/Email/${fn}`, {
    method: "POST",
    headers: { Authorization: `cpanel ${user}:${token}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const t = await r.text();
  try { return JSON.parse(t); } catch { throw new Error("mail server answered with HTTP " + r.status); }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  let body: { username?: string; password?: string; display_name?: string };
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }

  const username = String(body.username ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const display = String(body.display_name ?? "").trim().slice(0, 32) || username;
  if (!USERNAME.test(username)) return json({ error: "Usernames are 3-24 characters: a-z, 0-9, dot, dash or underscore." }, 400);
  if (RESERVED.has(username)) return json({ error: "That name is reserved. Pick another one." }, 400);
  if (password.length < 8 || password.length > 128) return json({ error: "Use a password with at least 8 characters." }, 400);
  if (password.toLowerCase().includes(username)) return json({ error: "Your password shouldn't contain your username." }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // rate limit per network (hashed, never stored in clear)
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const ipHash = await sha256("zurbax:" + ip);
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await admin.from("signup_log").select("*", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) return json({ error: "Too many new accounts from this network today. Try again tomorrow." }, 429);

  const { data: taken } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
  if (taken) return json({ error: `The username ${username} is already taken.` }, 409);

  const email = `${username}@zurbax.com`;
  let hasMailbox = false;
  try {
    const r = await cpanel("add_pop", { email: username, domain: "zurbax.com", password, quota: String(MAILBOX_QUOTA_MB) });
    if (r) {
      if (r.status !== 1) return json({ error: "Couldn't create the mailbox: " + ((r.errors ?? []).join(" ") || "unknown error") }, 502);
      hasMailbox = true;
    }
  } catch (e) {
    return json({ error: "The mail server can't be reached right now. " + (e as Error).message }, 502);
  }
  const dropMailbox = async () => {
    if (hasMailbox) { try { await cpanel("delete_pop", { email: username, domain: "zurbax.com" }); } catch { /* best effort */ } }
  };

  // The database only accepts a new account that has a fresh ticket (see handle_new_user).
  const ticket = await admin.from("signup_tickets").upsert({
    email, display_name: display, has_mailbox: hasMailbox, expires_at: new Date(Date.now() + 120_000).toISOString(),
  });
  if (ticket.error) { await dropMailbox(); return json({ error: "Couldn't start the sign-up. Try again." }, 500); }

  const { error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
    user_metadata: { display_name: display },
    app_metadata: { zurbax: true, has_mailbox: hasMailbox },
  });
  if (error) {
    await admin.from("signup_tickets").delete().eq("email", email);
    await dropMailbox();
    return json({ error: error.message }, 400);
  }
  await admin.from("signup_log").insert({ ip_hash: ipHash });
  return json({ ok: true, username, mailbox: hasMailbox });
});
