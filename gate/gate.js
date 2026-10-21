// Rédiger access gate (Vercel Edge Function). Every request to the site passes through here.
// Static files live under /_s/ and are only reachable with the internal x-gate-key header.
import { get, put, del } from "@vercel/blob";
import houseSvg from "../node_modules/@phosphor-icons/core/assets/regular/house.svg";
import arrowLeftSvg from "../node_modules/@phosphor-icons/core/assets/regular/arrow-left.svg";
import eyeSvg from "../node_modules/@phosphor-icons/core/assets/regular/eye.svg";
import eyeSlashSvg from "../node_modules/@phosphor-icons/core/assets/regular/eye-slash.svg";
import geistFont from "../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2";
import displayFont from "../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-opsz-normal.woff2";
// The Rédiger mark in every size browsers and phones ask for (made by scripts/make-favicon.mjs). Served before sign-in,
// because browsers fetch icons for the tab and address bar on the sign-in page too.
import faviconSvg from "../public/favicon.svg";
import favicon32 from "../public/favicon-32.png";
import appleTouchIcon from "../public/apple-touch-icon.png";
import icon192 from "../public/icon-192.png";
import icon512 from "../public/icon-512.png";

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
// The internal key that lets the gate read /_s/. scripts/assemble.mjs builds the same key into this function and into the
// route config, so the two always match; the GATE_KEY environment variable is only a fallback for older builds.
// eslint-disable-next-line no-undef
const BUILT_GATE_KEY = typeof __GATE_KEY__ === "string" ? __GATE_KEY__ : "";
const gateKey = () => BUILT_GATE_KEY || env("GATE_KEY");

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
// Split sign-in: the form on the left, a photograph with a typed quote on the right (ported from the 21st.dev AuthUI
// layout; plain HTML because the gate is a tiny edge function). The photo is a free Unsplash image and only loads on wide screens.
const ART = "https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=1600&q=70";
const QUOTE = "My life needs editing";
const loginPage = (note) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow"><meta name="color-scheme" content="dark light"><title>Rédiger</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2"><link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=2"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=2"><link rel="manifest" href="/site.webmanifest?v=2"><meta name="theme-color" content="#0b0b0d">
<style>
@font-face{font-family:"Geist Variable";src:url(/__font.woff2) format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"Fraunces";src:url(/__display.woff2) format("woff2");font-weight:200 800;font-display:swap}
:root{--bg:#0d0a08;--surface:#15110e;--line:rgba(255,226,196,.09);--line2:rgba(255,226,196,.17);--tx:#f6ede3;--mu:#ab9d8c;--fa:#66645f;--ac:#e08a4a;--er:#ff8a8a;--glass:linear-gradient(180deg,rgba(255,255,255,.085),rgba(255,255,255,.025));--lip:inset 0 1px 0 rgba(255,255,255,.14);--serif:"Fraunces",ui-serif,Georgia,"Times New Roman",serif;color-scheme:dark}
@media (prefers-color-scheme:light){:root{--bg:#f4f3f0;--surface:#fbfaf8;--line:rgba(24,22,18,.09);--line2:rgba(24,22,18,.18);--tx:#16150f;--mu:#5f5d57;--fa:#98958c;--ac:#8f6217;--er:#b42318;--glass:linear-gradient(180deg,rgba(255,255,255,.85),rgba(255,255,255,.6));--lip:inset 0 1px 0 #fff;color-scheme:light}}
*{box-sizing:border-box}html,body{height:100%;margin:0}html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{background:var(--bg);color:var(--tx);font:15px/1.5 "Geist Variable",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;font-feature-settings:"ss01","cv11"}
body:after{content:"";position:fixed;inset:0;z-index:50;pointer-events:none;background-size:128px 128px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='128' height='128'%3E%3Cfilter id='n' x='0' y='0'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.5' numOctaves='1' stitchTiles='stitch'/%3E%3CfeColorMatrix values='.33 .33 .33 0 0 .33 .33 .33 0 0 .33 .33 .33 0 0 0 0 0 0 .05'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")}
.auth{min-height:100dvh;display:grid;grid-template-columns:1fr}
@media (min-width:768px){.auth{grid-template-columns:1fr 1fr}}
.pane{position:relative;display:flex;align-items:center;justify-content:center;padding:24px}
.brand{position:absolute;left:max(28px,env(safe-area-inset-left));top:max(24px,env(safe-area-inset-top));display:flex;align-items:center;gap:11px;font-family:var(--serif);font-weight:500;font-size:25px;line-height:1;letter-spacing:-.02em}
.brand .mark{width:28px;height:28px;border-radius:7px;box-shadow:0 0 0 1px var(--line)}
.mark .cur{animation:blink 1s steps(2,start) .3s 2}@keyframes blink{50%{opacity:0}}
@keyframes draw{to{stroke-dashoffset:0}}
main{width:min(360px,100%);transition:opacity .25s ease,transform .25s ease}
.leaving main{opacity:0;transform:translateY(-8px)}
.eyebrow{margin:0 0 14px;font:500 11px/1 ui-monospace,"SF Mono",Menlo,monospace;letter-spacing:.16em;text-transform:uppercase;color:var(--fa);text-align:center}
h1{margin:0 0 10px;font-family:var(--serif);font-size:48px;font-weight:500;line-height:1.04;letter-spacing:-.025em;text-align:center}
h1 em{font-style:italic;color:var(--mu)}
p.sub{margin:0 0 32px;color:var(--mu);font-size:14.5px;text-align:center;text-wrap:balance}
label{display:block;margin-bottom:8px;font:500 11px/1 ui-monospace,"SF Mono",Menlo,monospace;letter-spacing:.12em;text-transform:uppercase;color:var(--mu)}
.field{position:relative}
input{width:100%;height:48px;padding:0 48px 0 16px;border:1px solid var(--line2);border-radius:14px;background:color-mix(in srgb,var(--tx) 5%,var(--surface));color:var(--tx);font:inherit;font-size:16px;box-shadow:var(--lip);outline:0;transition:border-color .2s,box-shadow .2s}
input:focus{border-color:color-mix(in srgb,var(--tx) 55%,var(--line2));box-shadow:var(--lip),0 0 0 4px color-mix(in srgb,var(--tx) 11%,transparent)}
input:disabled{opacity:.5}
/* Chrome paints an autofilled field its own blue-grey; keep it in the page's colours. */
input:-webkit-autofill,input:-webkit-autofill:hover,input:-webkit-autofill:focus{-webkit-text-fill-color:var(--tx);caret-color:var(--tx);-webkit-box-shadow:0 0 0 100px color-mix(in srgb,var(--tx) 5%,var(--surface)) inset;box-shadow:0 0 0 100px color-mix(in srgb,var(--tx) 5%,var(--surface)) inset;transition:background-color 9999s}
input:-webkit-autofill:focus{-webkit-box-shadow:0 0 0 100px color-mix(in srgb,var(--tx) 5%,var(--surface)) inset,0 0 0 4px color-mix(in srgb,var(--tx) 11%,transparent);box-shadow:0 0 0 100px color-mix(in srgb,var(--tx) 5%,var(--surface)) inset,0 0 0 4px color-mix(in srgb,var(--tx) 11%,transparent);border-color:color-mix(in srgb,var(--tx) 55%,var(--line2))}
input[type=password]::-ms-reveal,input[type=password]::-ms-clear{display:none}
.tog{position:absolute;right:3px;top:3px;width:42px;height:42px;display:grid;place-items:center;border:0;background:none;color:var(--mu);cursor:pointer;border-radius:10px}
.tog:hover,.tog:focus-visible{color:var(--tx)}
.tog svg{width:18px;height:18px;fill:currentColor}.tog .off{display:none}.tog[aria-pressed=true] .on{display:none}.tog[aria-pressed=true] .off{display:block}
.go{width:100%;height:48px;margin-top:16px;border:0;border-radius:14px;background:var(--tx);color:var(--bg);font:inherit;font-weight:600;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 10px 24px -12px rgba(0,0,0,.6);transition:transform .15s cubic-bezier(.34,1.56,.64,1),box-shadow .15s,opacity .15s}
.go:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 6px 16px rgba(0,0,0,.28)}
.go:active:not(:disabled){transform:translateY(0) scale(.96)}.go:disabled{opacity:.45;cursor:not-allowed}
:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
input:focus-visible{outline:0}
.msg{min-height:22px;margin-top:14px;font-size:13.5px;color:var(--mu);text-align:center}.msg.err{color:var(--er)}
.shake{animation:sh .32s}@keyframes sh{25%,75%{transform:translateX(-5px)}50%{transform:translateX(5px)}}
.brand,.eyebrow,h1,p.sub,.fld,.go,.msg{animation:up .6s cubic-bezier(.16,1,.3,1) both}
.brand{animation-delay:0s}.eyebrow{animation-delay:.06s}h1{animation-delay:.1s}p.sub{animation-delay:.15s}.fld{animation-delay:.2s}.go{animation-delay:.27s}.msg{animation-delay:.31s}
@keyframes up{from{opacity:0;transform:translateY(8px)}}
.art{display:none;position:relative;overflow:hidden;background:var(--surface)}
@media (min-width:768px){.art{display:block}}
.art .bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .9s ease}
.art .bg.on{opacity:1}
.art:before{content:"";position:absolute;inset:0;z-index:1;background:linear-gradient(rgba(0,0,0,.12),rgba(0,0,0,.38))}
.art:after{content:"";position:absolute;left:0;right:0;bottom:0;height:220px;z-index:1;background:linear-gradient(to top,rgba(11,11,13,.82),rgba(11,11,13,.45) 45%,transparent)}
.quote{position:absolute;left:0;right:0;bottom:0;z-index:2;margin:0;padding:0 24px 30px;text-align:center}
.quote p{margin:0;font-family:var(--serif);font-size:28px;font-weight:400;letter-spacing:-.015em;min-height:1.3em;color:#f2f1ee;text-shadow:0 1px 12px rgba(0,0,0,.35)}
.caret{display:inline-block;width:2px;height:1.05em;margin-left:2px;vertical-align:-.16em;background:currentColor;animation:blink 1s steps(2,start) infinite}
@keyframes blink{50%{opacity:0}}
/* Composed sign-in: the form sits on one raised card (the hub's surface language), lit softly from a gold corner, and a successful sign-in resolves into a check before the page opens. */
.pane:before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(540px 420px at 50% 0%,rgba(224,138,74,0.1) 0%,rgba(224,138,74,0.086) 10.8%,rgba(224,138,74,0.064) 21.6%,rgba(224,138,74,0.042) 32.4%,rgba(224,138,74,0.024) 43.2%,rgba(224,138,74,0.01) 54%,rgba(224,138,74,0.0025) 64.8%,rgba(224,138,74,0.0) 72%)}
@media (prefers-color-scheme:light){.pane:before{background:radial-gradient(540px 420px at 50% 0%,rgba(227,192,122,0.2) 0%,rgba(227,192,122,0.172) 10.8%,rgba(227,192,122,0.128) 21.6%,rgba(227,192,122,0.084) 32.4%,rgba(227,192,122,0.048) 43.2%,rgba(227,192,122,0.02) 54%,rgba(227,192,122,0.005) 64.8%,rgba(227,192,122,0.0) 72%)}}
main{position:relative;width:min(404px,100%);padding:38px 34px 30px;border:1px solid var(--line);border-radius:26px;background:var(--surface);box-shadow:var(--lip),0 26px 52px -26px rgba(0,0,0,.55)}
@media (prefers-color-scheme:light){main{box-shadow:var(--lip),0 26px 52px -28px rgba(60,40,10,.28)}}
@media (max-width:420px){main{padding:30px 22px 24px;border-radius:22px}}
.leaving main{transform:translateY(-10px) scale(.985)}
.go.ok{background:var(--tx);color:var(--bg)}.go.ok:disabled{opacity:1}
.go.ok svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:1;animation:draw .38s cubic-bezier(.65,0,.35,1) .05s forwards}
input:focus{border-color:color-mix(in srgb,var(--tx) 55%,var(--line2))}
@media (prefers-reduced-motion:reduce){.shake,.mark .cur,.brand,.eyebrow,h1,p.sub,.fld,.go,.msg,.caret{animation:none}.go,main,.art .bg{transition:none}}
</style></head><body>
<div class="auth">
<div class="pane">
<div class="brand"><svg class="mark" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="15" fill="#111214"/><path d="M19 13 H35 C43.3 13 49 18.4 49 25.5 C49 31 45.6 35.2 40.6 36.9 L50.5 51 H40.4 L31.8 38.2 H28.5 V51 H19 Z M28.5 21 V30.6 H34.6 C37.8 30.6 39.6 28.8 39.6 25.8 C39.6 22.8 37.8 21 34.6 21 Z" transform="translate(-5 0)" fill="#f2f2f3" fill-rule="evenodd"/><rect class="cur" x="51.5" y="17" width="4" height="30" rx="2" fill="#8aa0ff"/></svg>Rédiger</div>
<main><form id="f" autocomplete="off"><p class="eyebrow">Private studio suite</p><h1>Welcome <em>back.</em></h1><p class="sub">Enter the password to open your twenty-one apps.</p>
<div class="fld"><label for="pw">Password</label><div class="field"><input id="pw" type="password" autocomplete="current-password" autofocus required>
<button type="button" class="tog" id="tog" aria-pressed="false" aria-label="Show password"><span class="on">${eyeSvg}</span><span class="off">${eyeSlashSvg}</span></button></div></div>
<button class="go" id="go" type="submit">Continue</button>
<div class="msg" id="msg" role="status" aria-live="polite">${note || ""}</div></form></main>
</div>
<div class="art" aria-hidden="false"><img class="bg" id="bg" alt="" width="1600" height="1067" decoding="async">
<blockquote class="quote"><p aria-label="${QUOTE}"><span aria-hidden="true">&ldquo;<span id="qt"></span><span class="caret"></span>&rdquo;</span></p></blockquote></div>
</div>
<script>
(function(){var f=document.getElementById("f"),pw=document.getElementById("pw"),go=document.getElementById("go"),msg=document.getElementById("msg"),tog=document.getElementById("tog"),timer;
tog.onclick=function(){var s=pw.type==="password";pw.type=s?"text":"password";tog.setAttribute("aria-pressed",String(s));tog.setAttribute("aria-label",s?"Hide password":"Show password")};
function fmt(s){var d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60),r=s%60,o=[];if(d)o.push(d+"d");if(h)o.push(h+"h");if(m)o.push(m+"m");if(!d&&!h)o.push(r+"s");return o.join(" ")}
function lock(sec){clearInterval(timer);go.disabled=pw.disabled=true;var end=Date.now()+sec*1000;function tick(){var left=Math.ceil((end-Date.now())/1000);if(left<=0){clearInterval(timer);go.disabled=pw.disabled=false;msg.className="msg";msg.textContent="You can try again now.";pw.focus();return}msg.className="msg err";msg.textContent="Too many attempts. Try again in "+fmt(left)+"."}tick();timer=setInterval(tick,1000)}
function bad(t){msg.className="msg err";msg.textContent=t;f.classList.remove("shake");void f.offsetWidth;f.classList.add("shake")}
f.onsubmit=function(e){e.preventDefault();go.disabled=true;msg.className="msg";msg.textContent="Checking...";
fetch("/__auth",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:pw.value}),cache:"no-store"}).then(function(r){return r.json().then(function(j){return{s:r.status,j:j}})}).then(function(x){
if(x.j.ok){msg.textContent="Signed in.";go.classList.add("ok");go.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';setTimeout(function(){document.body.classList.add("leaving")},420);setTimeout(function(){location.reload()},680);return}
if(x.j.error==="locked"){pw.value="";lock(x.j.retryAfter);return}
go.disabled=false;pw.select();
if(x.j.error==="invalid"){bad("Incorrect password. "+x.j.remaining+" attempt"+(x.j.remaining===1?"":"s")+" left before a lockout.")}else{bad("Temporarily unavailable. Try again in a moment.")}
}).catch(function(){go.disabled=false;bad("Network error. Try again.")})};
// Typed quote (the 21st.dev Typewriter, without a loop) and the photo, both only on wide screens.
var qt=document.getElementById("qt"),text=${JSON.stringify(QUOTE)},calm=matchMedia("(prefers-reduced-motion:reduce)").matches;
if(matchMedia("(min-width:768px)").matches){
  var img=document.getElementById("bg"),pre=new Image();pre.onload=function(){img.src=pre.src;img.className="bg on"};pre.src=${JSON.stringify(ART)};
  if(calm){qt.textContent=text}else{var i=0;setTimeout(function tick(){if(i<text.length){qt.textContent+=text.charAt(i++);setTimeout(tick,60)}},700)}
}
})();
</script></body></html>`;
const notFoundPage = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow"><meta name="color-scheme" content="dark light"><title>Page not found</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2"><link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=2"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=2"><link rel="manifest" href="/site.webmanifest?v=2"><meta name="theme-color" content="#0b0b0d">
<style>
@font-face{font-family:"Geist Variable";src:url(/__font.woff2) format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"Fraunces";src:url(/__display.woff2) format("woff2");font-weight:200 800;font-display:swap}
:root{--bg:#0d0a08;--surface:#15110e;--line:rgba(255,226,196,.09);--line2:rgba(255,226,196,.17);--tx:#f6ede3;--mu:#ab9d8c;--fa:#66645f;--ac:#e08a4a;--er:#ff8a8a;--glass:linear-gradient(180deg,rgba(255,255,255,.085),rgba(255,255,255,.025));--lip:inset 0 1px 0 rgba(255,255,255,.14);--serif:"Fraunces",ui-serif,Georgia,"Times New Roman",serif;color-scheme:dark}
@media (prefers-color-scheme:light){:root{--bg:#f4f3f0;--surface:#fbfaf8;--line:rgba(24,22,18,.09);--line2:rgba(24,22,18,.18);--tx:#16150f;--mu:#5f5d57;--fa:#98958c;--ac:#8f6217;--er:#b42318;--glass:linear-gradient(180deg,rgba(255,255,255,.85),rgba(255,255,255,.6));--lip:inset 0 1px 0 #fff;color-scheme:light}}
*{box-sizing:border-box}html,body{height:100%;margin:0}
body{background:var(--bg);color:var(--tx);font:15px/1.5 "Geist Variable",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;display:grid;place-items:center;padding:24px}
body:after{content:"";position:fixed;inset:0;z-index:50;pointer-events:none;background-size:128px 128px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='128' height='128'%3E%3Cfilter id='n' x='0' y='0'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.5' numOctaves='1' stitchTiles='stitch'/%3E%3CfeColorMatrix values='.33 .33 .33 0 0 .33 .33 .33 0 0 .33 .33 .33 0 0 0 0 0 0 .05'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")}
.empty{display:flex;flex-direction:column;align-items:center;gap:24px;text-align:center}
.head{display:flex;flex-direction:column;align-items:center;gap:8px}
.code{margin:0;font-family:var(--serif);font-size:clamp(120px,26vw,200px);font-weight:500;line-height:.9;letter-spacing:-.04em;background-image:linear-gradient(to bottom,var(--tx) 55%,transparent 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
.desc{margin:-12px 0 0;color:var(--mu)}
.btns{display:flex;gap:8px}
.btn{display:inline-flex;align-items:center;gap:8px;height:42px;padding:0 18px;border:1px solid transparent;border-radius:999px;font:inherit;font-size:14px;font-weight:600;text-decoration:none;color:var(--tx);transition:transform .15s cubic-bezier(.34,1.56,.64,1),box-shadow .15s,border-color .15s}
.btn svg{width:16px;height:16px;fill:currentColor}
.btn:active{transform:scale(.96)}
.primary{background:var(--tx);color:var(--bg)}.primary:hover{transform:translateY(-1px);box-shadow:0 6px 16px rgba(0,0,0,.28)}
.outline{background:var(--glass),var(--surface);border-color:var(--line2);box-shadow:var(--lip)}.outline:hover{border-color:var(--mu)}
:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
input:focus-visible{outline:0}
@media (prefers-reduced-motion:reduce){.btn{transition:none}}
</style></head><body>
<main class="empty"><div class="head"><h1 class="code">404</h1><p class="desc">The page you are looking for may have moved<br>or does not exist.</p></div>
<div class="btns"><a class="btn primary" href="/">${houseSvg}Go home</a><a class="btn outline" href="/" onclick="if(document.referrer.indexOf(location.origin+'/')===0&&history.length>1){history.back();return false}">${arrowLeftSvg}Go back</a></div></main></body></html>`;
// Public icon files. ?v= in the page links makes browsers drop any icon they cached before.
const MANIFEST = JSON.stringify({ name: "Rédiger", short_name: "Rédiger", icons: [{ src: "/icon-192.png?v=2", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png?v=2", sizes: "512x512", type: "image/png" }], theme_color: "#0b0b0d", background_color: "#0b0b0d", display: "browser" });
const ICONS = {
  "/favicon.svg": [faviconSvg, "image/svg+xml"], "/__favicon.svg": [faviconSvg, "image/svg+xml"],
  "/favicon.ico": [favicon32, "image/png"], "/favicon-32.png": [favicon32, "image/png"],
  "/apple-touch-icon.png": [appleTouchIcon, "image/png"], "/apple-touch-icon-precomposed.png": [appleTouchIcon, "image/png"],
  "/icon-192.png": [icon192, "image/png"], "/icon-512.png": [icon512, "image/png"],
  "/site.webmanifest": [MANIFEST, "application/manifest+json"],
};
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

  if (!env("SESSION_SECRET") || !env("PASSWORD_HASH") || !gateKey()) return html("<h1>Site not configured</h1>", 503);
  if (ICONS[path]) return new Response(ICONS[path][0], { headers: { "content-type": ICONS[path][1], "cache-control": "public, max-age=86400", ...SEC } });
  if (path === "/__font.woff2") return new Response(geistFont, { headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable", ...SEC } });
  if (path === "/__display.woff2") return new Response(displayFont, { headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable", ...SEC } });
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
  // An address with no file extension (for example /video-editor) opens that folder's page directly, with no redirect.
  else if (!/\.[A-Za-z0-9]+$/.test(file.split("/").pop())) file += "/index.html";
  if (file.includes("..")) return new Response("Bad request", { status: 400 });

  const upstream = await fetch(`${url.origin}/_s${file}`, { headers: { "x-gate-key": gateKey(), "accept-encoding": req.headers.get("accept-encoding") || "" } });
  if (upstream.status === 404 && nav) return html(notFoundPage(), 404);

  const h = new Headers(upstream.headers);
  ["content-encoding", "content-length", "set-cookie", "etag", "last-modified", "age", "server", "x-vercel-id", "x-vercel-cache", "strict-transport-security"].forEach((k) => h.delete(k));
  Object.entries(SEC).forEach(([k, v]) => h.set(k, v));
  const isHtml = (h.get("content-type") || "").includes("text/html");
  const immutable = /-[0-9a-f]{12,}(_bg)?\.(wasm|js)$/.test(file) || file.startsWith("/assets/") || /^[0-9a-f]{16}$/.test(url.searchParams.get("v") || "");
  h.set("cache-control", isHtml ? "no-store" : immutable ? "private, max-age=31536000, immutable" : file.endsWith(".json") ? "private, max-age=300" : "private, max-age=86400");
  if (file.endsWith(".wasm")) { h.set("content-type", "application/wasm"); h.append("vary", "accept-encoding"); }
  if (Date.now() - session.last > 60 * 1000) h.append("set-cookie", await makeCookie(session.iat, Date.now()));
  return new Response(upstream.body, { status: upstream.status, headers: h });
}
