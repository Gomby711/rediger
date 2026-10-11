// RÃ©diger access gate (Vercel Edge Function). Every request to the site passes through here.
// Static files live under /_s/ and are only reachable with the internal x-gate-key header.
import { get, put, del } from "@vercel/blob";

const IDLE_MS = 30 * 60 * 1000;          // 30 minutes of inactivity ends the session
const FRESH_GRACE_MS = 20 * 1000;        // a just-created session may load the page it asked for
const COOKIE = "rd_s";
const MAX_ATTEMPTS = 5;                  // failed passwords before a lockout
// Lockout ladder in minutes: 5, 10, 30, 1h, 2h, 6h, 12h, 1 day. After that it doubles each offense.
const STEPS_SEC = [5, 10, 30, 60, 120, 360, 720, 1440].map((m) => m * 60);
const MAX_LOCK_SEC = 365 * 86400;
const LEVEL_DECAY_MS = 30 * 86400 * 1000; // a quiet month forgives past offenses

const te = new TextEncoder();
const env = (k) => ((typeof process !== "undefined" ? process.env[k] : undefined) || "").trim();

// ---------- encoding / crypto ----------
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const safeEq = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a[i] ^ b[i]; return r === 0; };
const hmacKey = () => crypto.subtle.importKey("raw", te.encode(env("SESSION_SECRET")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
const sign = async (data) => b64u(await crypto.subtle.sign("HMAC", await hmacKey(), te.encode(data)));

async function checkPassword(pw) {
  const [alg, iters, salt, hash] = env("PASSWORD_HASH").split("$");
  if (alg !== "pbkdf2" || !hash) return false;
  const key = await crypto.subtle.importKey("raw", te.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64u(salt), iterations: +iters }, key, 256);
  return safeEq(new Uint8Array(bits), unb64u(hash));
}

// ---------- session cookie ----------
async function makeCookie(iat, last) {
  const payload = b64u(te.encode(JSON.stringify({ iat, last })));
  return `${COOKIE}=${payload}.${await sign(payload)}; Path=/; HttpOnly; Secure; SameSite=Strict`;
}
const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

async function readSession(req) {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return { state: "none" };
  const [payload, sig] = m[1].split(".");
  if (!payload || !sig || !safeEq(te.encode(await sign(payload)), te.encode(sig))) return { state: "none" };
  try {
    const { iat, last } = JSON.parse(new TextDecoder().decode(unb64u(payload)));
    if (Date.now() - last > IDLE_MS) return { state: "expired" };
    return { state: "ok", iat, last };
  } catch { return { state: "none" }; }
}

// ---------- failed-attempt tracking (private Blob store) ----------
async function clientKey(req) {
  const ip = (req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
  const d = await crypto.subtle.digest("SHA-256", te.encode(env("SESSION_SECRET") + "|" + ip));
  return `gate/${b64u(d).slice(0, 32)}.json`;
}
async function loadRec(path) {
  const r = await get(path, { access: "private", useCache: false });
  if (!r || !r.stream) return { fails: 0, level: 0, lockedUntil: 0, last: 0 };
  return JSON.parse(await new Response(r.stream).text());
}
const saveRec = (path, rec) => put(path, JSON.stringify(rec), { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/json" });
const lockSeconds = (level) => (level <= STEPS_SEC.length ? STEPS_SEC[level - 1] : Math.min(STEPS_SEC[STEPS_SEC.length - 1] * 2 ** (level - STEPS_SEC.length), MAX_LOCK_SEC));
const json = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function handleAuth(req) {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let pw = "";
  try { pw = String((await req.json()).password ?? ""); } catch { return json({ error: "bad_request" }, 400); }
  if (pw.length > 256) return json({ error: "invalid", remaining: 0 }, 401);

  const path = await clientKey(req);
  let rec;
  try { rec = await loadRec(path); } catch { return json({ error: "unavailable" }, 503); }
  const now = Date.now();
  if (rec.last && now - rec.last > LEVEL_DECAY_MS) rec = { fails: 0, level: 0, lockedUntil: 0, last: 0 };
  if (rec.lockedUntil > now) return json({ error: "locked", retryAfter: Math.ceil((rec.lockedUntil - now) / 1000) }, 429);

  if (await checkPassword(pw)) {
    try { await del(path); } catch { /* record may not exist */ }
    return json({ ok: true }, 200, { "set-cookie": await makeCookie(now, now) });
  }

  await sleep(500 + Math.random() * 300);
  rec.fails += 1; rec.last = now;
  let body, status = 401;
  if (rec.fails >= MAX_ATTEMPTS) {
    rec.level += 1; rec.fails = 0;
    const secs = lockSeconds(rec.level);
    rec.lockedUntil = now + secs * 1000;
    body = { error: "locked", retryAfter: secs }; status = 429;
  } else {
    body = { error: "invalid", remaining: MAX_ATTEMPTS - rec.fails };
  }
  try { await saveRec(path, rec); } catch { return json({ error: "unavailable" }, 503); }
  return json(body, status);
}

// ---------- login page ----------
const loginPage = (note) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#0f1013"><title>RÃ©diger</title>
<link rel="icon" type="image/svg+xml" href="/__favicon.svg">
<style>
:root{color-scheme:dark;--bg:#0f1013;--sf:#17181d;--bd:#2c2d35;--tx:#f2f3f7;--t2:#a7abb8;--t3:#6f7482;--spring:cubic-bezier(.34,1.56,.64,1)}
*{box-sizing:border-box}html,body{height:100%;margin:0}
body{background:var(--bg);color:var(--tx);font:15px/1.5 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;display:grid;place-items:center;-webkit-font-smoothing:antialiased;overflow:hidden}
body:before{content:"";position:fixed;inset:-20%;background:radial-gradient(600px circle at 20% 10%,rgba(59,130,246,.18),transparent 60%),radial-gradient(520px circle at 85% 90%,rgba(236,30,90,.16),transparent 60%);animation:drift 14s ease-in-out infinite alternate}
@keyframes drift{to{transform:translate3d(3%,-3%,0) scale(1.08)}}
.card{position:relative;width:min(380px,92vw);padding:34px 30px 28px;border:1px solid var(--bd);border-radius:20px;background:rgba(23,24,29,.88);backdrop-filter:blur(14px);box-shadow:0 30px 80px rgba(0,0,0,.5);animation:in .7s var(--spring) both}
@keyframes in{from{opacity:0;transform:translateY(18px) scale(.96)}}
.logo{width:56px;height:56px;border-radius:15px;margin:0 auto 18px;display:block;box-shadow:0 10px 28px rgba(0,0,0,.45)}
h1{margin:0;text-align:center;font:600 28px/1.1 "Fraunces",Georgia,serif;letter-spacing:-.02em}
p.sub{margin:8px 0 22px;text-align:center;color:var(--t2);font-size:14px}
.field{position:relative}
input{width:100%;height:46px;padding:0 44px 0 14px;border-radius:12px;border:1px solid var(--bd);background:#1a1b21;color:var(--tx);font:inherit;outline:none;transition:border-color .15s,box-shadow .15s}
input:focus{border-color:#3b82f6;box-shadow:0 0 0 3px rgba(59,130,246,.25)}
.eye{position:absolute;right:6px;top:6px;width:34px;height:34px;border:0;border-radius:8px;background:transparent;color:var(--t3);cursor:pointer}
.eye:hover{color:var(--tx)}
.go{position:relative;overflow:hidden;width:100%;height:46px;margin-top:14px;border:0;border-radius:12px;color:#fff;font:600 15px/1 inherit;cursor:pointer;background:linear-gradient(135deg,#3b82f6,#ec1e5a);transition:transform .12s var(--spring),opacity .15s}
.go:active:not(:disabled){transform:scale(.97)}.go:disabled{opacity:.5;cursor:not-allowed}
.go:after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.35) 50%,transparent 70%);transform:translateX(-120%)}
.go:hover:not(:disabled):after{animation:sw .9s cubic-bezier(.4,0,.2,1)}@keyframes sw{to{transform:translateX(120%)}}
.msg{min-height:20px;margin-top:14px;text-align:center;font-size:13.5px;color:var(--t2)}.msg.err{color:#ff6b88}
.shake{animation:shake .38s}@keyframes shake{20%,60%{transform:translateX(-7px)}40%,80%{transform:translateX(7px)}}
.foot{margin-top:18px;text-align:center;color:var(--t3);font-size:12px}
@media (prefers-reduced-motion:reduce){body:before,.card,.go:after,.shake{animation:none!important}}
</style></head><body>
<form class="card" id="f" autocomplete="off">
<img class="logo" src="/__favicon.svg" alt="">
<h1>RÃ©diger</h1><p class="sub">Enter the password to continue.</p>
<div class="field"><input id="pw" type="password" placeholder="Password" autocomplete="current-password" autofocus required>
<button type="button" class="eye" id="eye" aria-label="Show password"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button></div>
<button class="go" id="go" type="submit">Unlock</button>
<div class="msg" id="msg" role="status" aria-live="polite">${note || ""}</div>
<div class="foot">Private workspace</div></form>
<script>
(function(){var f=document.getElementById("f"),pw=document.getElementById("pw"),go=document.getElementById("go"),msg=document.getElementById("msg"),timer;
document.getElementById("eye").onclick=function(){pw.type=pw.type==="password"?"text":"password"};
function fmt(s){var d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60),r=s%60,o=[];if(d)o.push(d+"d");if(h)o.push(h+"h");if(m)o.push(m+"m");if(!d&&!h)o.push(r+"s");return o.join(" ")}
function lock(sec){clearInterval(timer);go.disabled=pw.disabled=true;var end=Date.now()+sec*1000;function tick(){var left=Math.ceil((end-Date.now())/1000);if(left<=0){clearInterval(timer);go.disabled=pw.disabled=false;msg.className="msg";msg.textContent="You can try again now.";pw.focus();return}msg.className="msg err";msg.textContent="Too many attempts. Try again in "+fmt(left)+"."}tick();timer=setInterval(tick,1000)}
function bad(t){msg.className="msg err";msg.textContent=t;f.classList.remove("shake");void f.offsetWidth;f.classList.add("shake")}
f.onsubmit=function(e){e.preventDefault();go.disabled=true;msg.className="msg";msg.textContent="Checkingâ€¦";
fetch("/__auth",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:pw.value}),cache:"no-store"}).then(function(r){return r.json().then(function(j){return{s:r.status,j:j}})}).then(function(x){
if(x.j.ok){msg.textContent="Welcome.";location.reload();return}
if(x.j.error==="locked"){pw.value="";lock(x.j.retryAfter);return}
go.disabled=false;pw.select();
if(x.j.error==="invalid"){bad("Incorrect password. "+x.j.remaining+" attempt"+(x.j.remaining===1?"":"s")+" left before a lockout.")}else{bad("Temporarily unavailable. Please try again.")}
}).catch(function(){go.disabled=false;bad("Network error. Please try again.")})};})();
</script></body></html>`;

const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b82f6"/><stop offset="1" stop-color="#ec1e5a"/></linearGradient></defs><rect width="64" height="64" rx="15" fill="#0f1013"/><rect x="2" y="2" width="60" height="60" rx="13" fill="none" stroke="url(#g)" stroke-width="3"/><text x="32" y="45" text-anchor="middle" font-family="Georgia,serif" font-size="38" font-weight="700" fill="#f2f3f7">R</text></svg>`;

const SEC = { "x-robots-tag": "noindex, nofollow", "referrer-policy": "same-origin", "x-content-type-options": "nosniff", "x-frame-options": "SAMEORIGIN" };

function isNavigation(req) {
  return req.method === "GET" && (req.headers.get("sec-fetch-dest") === "document" || (req.headers.get("sec-fetch-mode") === "navigate") ||
    (!req.headers.get("sec-fetch-mode") && (req.headers.get("accept") || "").includes("text/html")));
}
function isReload(req) {
  const cc = (req.headers.get("cache-control") || "").toLowerCase();
  return cc.includes("max-age=0") || cc.includes("no-cache") || (req.headers.get("pragma") || "").toLowerCase().includes("no-cache");
}

export default async function handler(req) {
  const url = new URL(req.url);
  const path = url.pathname;
  const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...SEC, ...extra } });

  if (!env("SESSION_SECRET") || !env("PASSWORD_HASH") || !env("GATE_KEY")) return html("<h1>Site not configured</h1>", 503);
  if (path === "/__favicon.svg") return new Response(FAVICON, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400", ...SEC } });
  if (path === "/__auth") { const r = await handleAuth(req); Object.entries(SEC).forEach(([k, v]) => r.headers.set(k, v)); return r; }
  if (path === "/__logout") return new Response(null, { status: 303, headers: { location: "/", "set-cookie": clearCookie(), "cache-control": "no-store" } });

  const nav = isNavigation(req);
  const session = await readSession(req);
  let valid = session.state === "ok";

  // Typing the address (or using a bookmark) starts a fresh visit and asks for the password again.
  // Reloads and links followed inside the site keep the session.
  if (valid && nav && req.headers.get("sec-fetch-site") === "none" && !isReload(req) && Date.now() - session.iat > FRESH_GRACE_MS) valid = false;

  if (path === "/__ping") {
    if (!valid) return new Response(null, { status: 401, headers: { "cache-control": "no-store", "set-cookie": clearCookie() } });
    return new Response(null, { status: 204, headers: { "cache-control": "no-store", "set-cookie": await makeCookie(session.iat, Date.now()) } });
  }

  if (!valid) {
    const headers = session.state === "none" ? {} : { "set-cookie": clearCookie() };
    if (nav) return html(loginPage(session.state === "expired" ? "Signed out after 30 minutes of inactivity." : ""), 200, headers);
    return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { "content-type": "application/json", "cache-control": "no-store", ...SEC, ...headers } });
  }

  // Authorized: serve the static file from /_s/ with the internal key.
  let file = path;
  if (file.endsWith("/")) file += "index.html";
  else if (!/\.[A-Za-z0-9]+$/.test(file.split("/").pop())) return new Response(null, { status: 308, headers: { location: file + "/" + url.search } });
  if (file.includes("..")) return new Response("Bad request", { status: 400 });

  const upstream = await fetch(`${url.origin}/_s${file}`, { headers: { "x-gate-key": env("GATE_KEY"), "accept-encoding": req.headers.get("accept-encoding") || "" } });
  if (upstream.status === 404 && nav) return html("<h1>Not found</h1><p><a href=\"/\">Back to RÃ©diger</a></p>", 404);

  const h = new Headers(upstream.headers);
  ["content-encoding", "content-length", "set-cookie", "etag", "last-modified", "age", "server", "x-vercel-id", "x-vercel-cache", "strict-transport-security"].forEach((k) => h.delete(k));
  Object.entries(SEC).forEach(([k, v]) => h.set(k, v));
  const isHtml = (h.get("content-type") || "").includes("text/html");
  h.set("cache-control", isHtml ? "no-store" : "private, max-age=3600");
  if (Date.now() - session.last > 60 * 1000) h.append("set-cookie", await makeCookie(session.iat, Date.now()));
  return new Response(upstream.body, { status: upstream.status, headers: h });
}
