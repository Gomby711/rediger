// Usage: RD_PASSWORD=... node scripts/gen-secrets.mjs
// Writes .secrets.json (gitignored): PBKDF2 hash of the password plus random session/gate secrets.
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const pw = process.env.RD_PASSWORD;
if (!pw) { console.error("Set RD_PASSWORD"); process.exit(1); }
const prev = existsSync(".secrets.json") ? JSON.parse(readFileSync(".secrets.json", "utf8")) : {};
const b64u = (b) => Buffer.from(b).toString("base64url");
const ITER = 100000;
const salt = randomBytes(16);
const hash = pbkdf2Sync(pw, salt, ITER, 32, "sha256");
const secrets = {
  PASSWORD_HASH: `pbkdf2$${ITER}$${b64u(salt)}$${b64u(hash)}`,
  SESSION_SECRET: prev.SESSION_SECRET || b64u(randomBytes(48)),
  GATE_KEY: prev.GATE_KEY || b64u(randomBytes(32)),
};
writeFileSync(".secrets.json", JSON.stringify(secrets, null, 2));
console.log("secrets written (.secrets.json); keys:", Object.keys(secrets).join(", "));
