const MAX_SINGLE_KV_BYTES = 24 * 1024 * 1024;
const KV_CACHE_TTL_SEC = 86400;

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function timingSafeEq(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sigBuf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function isAuthorized(request, env, url) {
  const expected = String(env.CDN_ADMIN_TOKEN || "");
  if (!expected) return false;
  const got = String(request.headers.get("X-CDN-Token") || "").trim();
  if (got && timingSafeEq(got, expected)) return true;
  const expStr = String((url && url.searchParams.get("exp")) || request.headers.get("X-Upload-Exp") || "").trim();
  const sigStr = String((url && url.searchParams.get("sig")) || request.headers.get("X-Upload-Sig") || "").trim().toLowerCase();
  if (!/^\d{9,12}$/.test(expStr) || !/^[0-9a-f]{64}$/.test(sigStr)) return false;
  const exp = parseInt(expStr, 10);
  const nowSec = Math.floor(Date.now() / 1000);
  if (exp < nowSec - 30 || exp > nowSec + 3600) return false;
  return timingSafeEq(sigStr, await hmacSha256Hex(expected, `wolf-cdn|${exp}`));
}

function sanitizeFilename(raw) {
  return (String(raw || "file.bin").split("/").pop().replace(/[^A-Za-z0-9._-]/g, "_")) || "file.bin";
}

async function sha256Hex(buf) {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function buildFileHeaders(sha, filename, size, contentType, isRange = false, rStart = 0, rEnd = 0, totalSize = 0) {
  const h = new Headers({
    "Content-Type": contentType || "application/octet-stream",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Accept-Ranges": "bytes",
    ETag: `"${sha}"`,
    "X-File-SHA256": sha,
    "X-Raw-Size": String(totalSize || size),
    "Cache-Control": "public, max-age=31536000, immutable",
    "Access-Control-Allow-Origin": "*",
  });
  if (isRange) {
    h.set("Content-Range", `bytes ${rStart}-${rEnd}/${totalSize}`);
    h.set("Content-Length", String(rEnd - rStart + 1));
  } else {
    h.set("Content-Length", String(size));
  }
  return h;
}

async function handleDownload(request, env, ctx, sha, reqName, method) {
  const cache = (typeof caches !== "undefined" && caches.default) ? caches.default : null;
  const rangeHdr = request.headers.get("Range") || "";
  const ifNone = (request.headers.get("If-None-Match") || "").trim();
  const etag = `"${sha}"`;
  if (ifNone === etag || ifNone === sha) {
    return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": "public, max-age=31536000, immutable", "Access-Control-Allow-Origin": "*" } });
  }
  const cacheKey = new Request(`https://wolf-cdn.cache/f/${sha}/${sanitizeFilename(reqName)}`, { method: "GET" });
  if (cache && method === "GET" && !rangeHdr) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }

  const single = await env.CDN_FILES.getWithMetadata(`bin:${sha}`, { type: "arrayBuffer", cacheTtl: KV_CACHE_TTL_SEC });
  if (single && single.value) {
    const buf = single.value;
    const totalSize = buf.byteLength;
    const meta = single.metadata || {};
    const fname = sanitizeFilename(reqName || meta.name || "file.bin");
    const ctype = meta.contentType || (fname.endsWith(".lua") ? "text/plain; charset=utf-8" : "application/octet-stream");
    const m = rangeHdr.match(/^bytes=(\d*)-(\d*)$/i);
    if (m && totalSize > 0) {
      let start = m[1] ? parseInt(m[1], 10) : 0;
      let end = m[2] ? Math.min(totalSize - 1, parseInt(m[2], 10)) : totalSize - 1;
      if (m[1] === "" && m[2]) start = Math.max(0, totalSize - Math.min(totalSize, parseInt(m[2], 10)));
      if (start > end || start >= totalSize || start < 0) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${totalSize}` } });
      return new Response(method === "HEAD" ? null : buf.slice(start, end + 1), { status: 206, headers: buildFileHeaders(sha, fname, totalSize, ctype, true, start, end, totalSize) });
    }
    const headers = buildFileHeaders(sha, fname, totalSize, ctype);
    if (method === "HEAD") return new Response(null, { status: 200, headers });
    const resp = new Response(buf, { status: 200, headers });
    if (cache) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  const manifest = await env.CDN_FILES.get(`meta:${sha}`, { type: "json", cacheTtl: KV_CACHE_TTL_SEC });
  if (!manifest || !Array.isArray(manifest.parts) || manifest.parts.length === 0) return jsonResp({ ok: false, error: "not_found" }, 404);
  const fname = sanitizeFilename(reqName || manifest.name || "file.bin");
  const totalSize = Number(manifest.size || 0);
  const headers = buildFileHeaders(sha, fname, totalSize, manifest.contentType || "application/octet-stream");
  headers.set("Accept-Ranges", "none");
  if (method === "HEAD") return new Response(null, { status: 200, headers });
  const { readable, writable } = new TransformStream();
  ctx.waitUntil((async () => {
    const w = writable.getWriter();
    try {
      for (const pk of manifest.parts) {
        const partBuf = await env.CDN_FILES.get(pk, { type: "arrayBuffer", cacheTtl: KV_CACHE_TTL_SEC });
        if (!partBuf) throw new Error(`Missing ${pk}`);
        await w.write(new Uint8Array(partBuf));
      }
      await w.close();
    } catch (e) { await w.abort(e); }
  })());
  return new Response(readable, { status: 200, headers });
}

async function handleUpload(request, env, url) {
  if (!(await isAuthorized(request, env, url))) return jsonResp({ ok: false, error: "unauthorized" }, 401);
  const fname = sanitizeFilename(url.searchParams.get("name") || request.headers.get("X-File-Name") || "file.bin");
  const reqSha = String(url.searchParams.get("sha") || request.headers.get("X-File-SHA256") || "").trim().toLowerCase();
  const mode = String(url.searchParams.get("mode") || "single");
  const contentType = fname.endsWith(".lua") ? "text/plain; charset=utf-8" : "application/octet-stream";

  if (mode === "part") {
    if (!/^[0-9a-f]{64}$/.test(reqSha)) return jsonResp({ ok: false, error: "invalid_sha" }, 400);
    const pIdx = parseInt(url.searchParams.get("part") || "-1", 10);
    const buf = await request.arrayBuffer();
    if (Number.isNaN(pIdx) || pIdx < 0 || !buf || buf.byteLength === 0 || buf.byteLength > MAX_SINGLE_KV_BYTES) return jsonResp({ ok: false, error: "invalid_part" }, 400);
    await env.CDN_FILES.put(`part:${reqSha}:${pIdx}`, buf);
    return jsonResp({ ok: true, part: pIdx, size: buf.byteLength });
  }
  if (mode === "finalize") {
    if (!/^[0-9a-f]{64}$/.test(reqSha)) return jsonResp({ ok: false, error: "invalid_sha" }, 400);
    const totalParts = parseInt(url.searchParams.get("total_parts") || "0", 10);
    const totalSize = parseInt(url.searchParams.get("size") || "0", 10);
    const parts = Array.from({ length: totalParts }, (_, i) => `part:${reqSha}:${i}`);
    await env.CDN_FILES.put(`meta:${reqSha}`, JSON.stringify({ name: fname, size: totalSize, contentType, parts, updatedAt: new Date().toISOString() }));
    return jsonResp({ ok: true, sha256: reqSha, size: totalSize, name: fname, url: `${url.origin}/f/${reqSha}/${fname}` });
  }
  const buf = await request.arrayBuffer();
  if (!buf || buf.byteLength === 0) return jsonResp({ ok: false, error: "empty_body" }, 400);
  if (buf.byteLength > MAX_SINGLE_KV_BYTES) return jsonResp({ ok: false, error: "exceeds_24mb" }, 413);
  const actualSha = await sha256Hex(buf);
  if (reqSha && /^[0-9a-f]{64}$/.test(reqSha) && reqSha !== actualSha) return jsonResp({ ok: false, error: "sha_mismatch", expected: reqSha, actual: actualSha }, 422);
  await env.CDN_FILES.put(`bin:${actualSha}`, buf, { metadata: { name: fname, size: buf.byteLength, contentType, updatedAt: new Date().toISOString() } });
  return jsonResp({ ok: true, sha256: actualSha, size: buf.byteLength, name: fname, url: `${url.origin}/f/${actualSha}/${fname}` });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();
    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-CDN-Token, X-Upload-Exp, X-Upload-Sig, X-File-Name, X-File-SHA256, Range",
          "Access-Control-Expose-Headers": "ETag, X-File-SHA256, X-Raw-Size, Content-Length, Content-Range",
        },
      });
    }
    if (url.pathname === "/health" || url.pathname === "/") return jsonResp({ ok: true, service: "wolfconfig-cdn" });
    if (url.pathname === "/upload" && (method === "PUT" || method === "POST")) return handleUpload(request, env, url);
    const m = url.pathname.match(/^\/f\/([0-9a-f]{64})(?:\/([^/]+))?$/i);
    if (m) {
      const sha = m[1].toLowerCase();
      const name = m[2] || "";
      if (method === "GET" || method === "HEAD") return handleDownload(request, env, ctx, sha, name, method);
      if (method === "DELETE") {
        if (!(await isAuthorized(request, env, url))) return jsonResp({ ok: false, error: "unauthorized" }, 401);
        await env.CDN_FILES.delete(`bin:${sha}`);
        const meta = await env.CDN_FILES.get(`meta:${sha}`, { type: "json" });
        if (meta?.parts) for (const pk of meta.parts) await env.CDN_FILES.delete(pk);
        await env.CDN_FILES.delete(`meta:${sha}`);
        return jsonResp({ ok: true, deleted: sha });
      }
      return jsonResp({ ok: false, error: "method_not_allowed" }, 405);
    }
    return jsonResp({ ok: false, error: "not_found" }, 404);
  },
};
