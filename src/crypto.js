import bcrypt from "./bcrypt.js";

bcrypt.setRandomFallback((len) => {
  const arr = new Uint8Array(len);
  globalThis.crypto.getRandomValues(arr);
  return Array.from(arr);
});

const PASS_SALT_PREFIX = "XquxmymXDtWRA66D";

// Pure JS RFC 1321 MD5 (matches PHP md5() byte-for-byte for UTF-8 strings)
export function md5(str) {
  const bytes = new TextEncoder().encode(String(str));
  const len = bytes.length;
  const wordCount = (((len + 8) >> 6) + 1) << 4;
  const words = new Uint32Array(wordCount);
  for (let i = 0; i < len; i++) {
    words[i >> 2] |= bytes[i] << ((i % 4) << 3);
  }
  words[len >> 2] |= 0x80 << ((len % 4) << 3);
  words[wordCount - 2] = (len << 3) >>> 0;
  words[wordCount - 1] = len >>> 29;

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let i = 0; i < wordCount; i += 16) {
    let A = a0, B = b0, C = c0, D = d0;
    for (let j = 0; j < 64; j++) {
      let F, g;
      if (j < 16) {
        F = (B & C) | (~B & D);
        g = j;
      } else if (j < 32) {
        F = (D & B) | (~D & C);
        g = (5 * j + 1) % 16;
      } else if (j < 48) {
        F = B ^ C ^ D;
        g = (3 * j + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * j) % 16;
      }
      const tmp = (A + F + K[j] + words[i + g]) >>> 0;
      const rot = S[j];
      const rotated = ((tmp << rot) | (tmp >>> (32 - rot))) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + rotated) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = [a0, b0, c0, d0];
  let hex = "";
  for (const w of out) {
    for (let b = 0; b < 4; b++) {
      hex += ((w >>> (b * 8)) & 0xff).toString(16).padStart(2, "0");
    }
  }
  return hex;
}

export function createLegacyPrehash(plain) {
  return md5(PASS_SALT_PREFIX + String(plain));
}

export function hashPassword(plain) {
  const pre = createLegacyPrehash(plain);
  return bcrypt.hashSync(pre, 8);
}

export function verifyPassword(plain, storedHash) {
  const h = String(storedHash || "");
  if (!h) return false;
  // PHP password_hash uses $2y$; bcryptjs expects $2a$ or $2b$
  const norm = h.startsWith("$2y$") ? "$2a$" + h.slice(4) : h;
  const pre = createLegacyPrehash(plain);
  if (norm.startsWith("$2a$") || norm.startsWith("$2b$")) {
    try {
      if (bcrypt.compareSync(pre, norm)) return true;
      if (bcrypt.compareSync(String(plain), norm)) return true;
    } catch {
      return false;
    }
  }
  return timingSafeEq(pre, h) || timingSafeEq(String(plain), h);
}

export function timingSafeEq(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

export async function sha256Hex(data) {
  const buf = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest("SHA-256", buf);
  const bytes = new Uint8Array(digest);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(String(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(String(message)));
  const bytes = new Uint8Array(sig);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export function randomToken(len = 6, alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789") {
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  let s = "";
  for (let i = 0; i < len; i++) {
    s += alphabet[arr[i] % alphabet.length];
  }
  return s;
}
