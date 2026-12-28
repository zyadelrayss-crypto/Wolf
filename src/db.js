import { hmacSha256Hex, timingSafeEq } from "./crypto.js";

export const DEFAULT_SESSION_SECRET = "wolf_cfg_hmac_2026_9f3a8c7e1b4d6028a5f9";

export function nowSql(offsetSeconds = 0) {
  const d = new Date(Date.now() + offsetSeconds * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

export function parseSqlDateMs(str) {
  if (!str || typeof str !== "string" || str.startsWith("0000-00-00")) return null;
  const iso = str.trim().replace(" ", "T") + (str.includes("T") || str.endsWith("Z") ? "" : "Z");
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

export function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function clientIp(request) {
  const cf = (request.headers.get("CF-Connecting-IP") || "").trim();
  if (cf) return cf.slice(0, 45);
  const xff = (request.headers.get("X-Forwarded-For") || "").trim();
  if (xff) return xff.split(",")[0].trim().slice(0, 45);
  return "127.0.0.1";
}

export function jsonResp(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export function htmlResp(html, status = 200, headers = {}) {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

export function parseCookies(request) {
  const hdr = request.headers.get("Cookie") || "";
  const out = {};
  for (const part of hdr.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function getSecret(env) {
  return (env && env.SESSION_SECRET) || DEFAULT_SESSION_SECRET;
}

function toB64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64Url(b64) {
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const bin = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export async function signCookieValue(env, payloadObj) {
  const body = toB64Url(JSON.stringify(payloadObj));
  const sig = await hmacSha256Hex(getSecret(env), body);
  return `${body}.${sig}`;
}

export async function verifyCookieValue(env, rawToken) {
  if (!rawToken || typeof rawToken !== "string") return null;
  const dot = rawToken.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = rawToken.slice(0, dot);
  const sig = rawToken.slice(dot + 1);
  const expected = await hmacSha256Hex(getSecret(env), body);
  if (!timingSafeEq(sig, expected)) return null;
  try {
    const obj = JSON.parse(fromB64Url(body));
    if (obj && obj.exp && Date.now() > Number(obj.exp)) return null;
    return obj;
  } catch {
    return null;
  }
}

export function buildSetCookie(name, value, maxAgeSec, isSecure = true) {
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly", "SameSite=Lax"];
  if (typeof maxAgeSec === "number") parts.push(`Max-Age=${maxAgeSec}`);
  if (isSecure) parts.push("Secure");
  return parts.join("; ");
}

export function redirectResp(location, cookies = [], status = 302) {
  const h = new Headers({ Location: location });
  for (const c of cookies) h.append("Set-Cookie", c);
  return new Response(null, { status, headers: h });
}

export function flashCookie(type, msg, isSecure = true) {
  const val = JSON.stringify({ type, msg });
  return buildSetCookie("wolf_flash", val, 60, isSecure);
}

export function readFlash(cookies) {
  if (!cookies.wolf_flash) return null;
  try {
    const parsed = JSON.parse(cookies.wolf_flash);
    if (parsed && parsed.msg) return parsed;
  } catch {}
  return null;
}

export async function parseBody(request) {
  const ct = (request.headers.get("Content-Type") || "").toLowerCase();
  if (ct.includes("application/json")) {
    try {
      const obj = await request.json();
      return { fields: obj && typeof obj === "object" ? obj : {}, formData: null };
    } catch {
      return { fields: {}, formData: null };
    }
  }
  if (ct.includes("multipart/form-data") || ct.includes("application/x-www-form-urlencoded")) {
    try {
      const fd = await request.formData();
      const fields = {};
      for (const [k, v] of fd.entries()) {
        if (typeof v === "string") fields[k] = v;
      }
      return { fields, formData: fd };
    } catch {
      return { fields: {}, formData: null };
    }
  }
  try {
    const txt = await request.text();
    const sp = new URLSearchParams(txt);
    const fields = {};
    for (const [k, v] of sp.entries()) fields[k] = v;
    return { fields, formData: null };
  } catch {
    return { fields: {}, formData: null };
  }
}

export async function dbAll(db, sql, params = []) {
  const res = await db.prepare(sql).bind(...params).all();
  return res?.results || [];
}

export async function dbOne(db, sql, params = []) {
  return (await db.prepare(sql).bind(...params).first()) || null;
}

export async function dbRun(db, sql, params = []) {
  return await db.prepare(sql).bind(...params).run();
}
