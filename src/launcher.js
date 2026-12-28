import { hmacSha256Hex, sha256Hex, timingSafeEq } from "./crypto.js";
import { buildSetCookie, dbAll, dbOne, dbRun, esc, flashCookie, htmlResp, jsonResp, nowSql, parseBody, parseCookies, readFlash, redirectResp } from "./db.js";
import { renderLayout } from "./layout.js";

export const EDITIONS = {
  "com.tencent.ig": "Global (العالمية)",
  "com.tencent.igfit": "Flash (فلاش)",
  "com.pubg.krmobile": "KR (الكورية)",
  "com.vng.pubgmobile": "VN (الفيتنامية)",
  "com.rekoo.pubgmobile": "TW (التايوانية)",
  "com.pubg.imobile": "BGMI (الهندية)",
};

const DEFAULT_CDN_TOKEN = "wolf_cdn_token_2026_3d69923dbfc25c6a00df";
const MAX_SINGLE_KV_BYTES = 24 * 1024 * 1024;
const KV_CACHE_TTL_SEC = 86400;

function normalizeEdition(kind, ed) {
  if (kind !== "pak" && kind !== "pak32" && kind !== "lua") return "";
  const clean = String(ed || "").trim();
  return EDITIONS[clean] ? clean : "com.tencent.ig";
}

function sanitizeFilename(raw) {
  return (String(raw || "file.bin").split("/").pop().replace(/[^A-Za-z0-9._-]/g, "_")) || "file.bin";
}

function getCdnToken(env) {
  return String((env && env.CDN_ADMIN_TOKEN) || DEFAULT_CDN_TOKEN);
}

async function isCdnAuthorized(request, env, url) {
  const expected = getCdnToken(env);
  const got = String(request.headers.get("X-CDN-Token") || "").trim();
  if (got && timingSafeEq(got, expected)) return true;
  const expStr = String(url.searchParams.get("exp") || request.headers.get("X-Upload-Exp") || "").trim();
  const sigStr = String(url.searchParams.get("sig") || request.headers.get("X-Upload-Sig") || "").trim().toLowerCase();
  if (!/^\d{9,12}$/.test(expStr) || !/^[0-9a-f]{64}$/.test(sigStr)) return false;
  const exp = parseInt(expStr, 10);
  const nowSec = Math.floor(Date.now() / 1000);
  if (exp < nowSec - 30 || exp > nowSec + 3600) return false;
  const expectedSig = await hmacSha256Hex(expected, `wolf-cdn|${exp}`);
  return timingSafeEq(sigStr, expectedSig);
}

async function getUiConfig(db) {
  const row = await dbOne(db, "SELECT * FROM `launcher_ui_config` WHERE `id` = 1");
  if (row) {
    return {
      app_title: String(row.app_title || "WOLF VIP LAUNCHER"),
      app_subtitle: String(row.app_subtitle || "Shizuku Loader • PUBG Mobile 4.7"),
      badge_text: String(row.badge_text || "WOLF"),
      app_version: String(row.app_version || "V9.4"),
      launch_btn_text: String(row.launch_btn_text || "تفعيل الملفات وتشغيل PUBG"),
      clean_btn_text: String(row.clean_btn_text || "تنظيف وإرجاع اللعبة رسمي"),
      accent_color: String(row.accent_color || "#A78BFA"),
      notice_text: String(row.notice_text || ""),
      maintenance: Number(row.maintenance) === 1,
      maintenance_msg: String(row.maintenance_msg || ""),
      pak_loads_remote_lua: row.pak_loads_remote_lua === undefined || Number(row.pak_loads_remote_lua) === 1,
    };
  }
  return {
    app_title: "WOLF VIP LAUNCHER",
    app_subtitle: "Shizuku Loader • PUBG Mobile 4.7",
    badge_text: "WOLF",
    app_version: "V9.4",
    launch_btn_text: "تفعيل الملفات وتشغيل PUBG",
    clean_btn_text: "تنظيف وإرجاع اللعبة رسمي",
    accent_color: "#A78BFA",
    notice_text: "",
    maintenance: false,
    maintenance_msg: "",
    pak_loads_remote_lua: true,
  };
}

function buildManifestItem(origin, r, editionKey, inherited = null) {
  const extUrl = String(r.external_url || "").trim();
  let url = extUrl;
  if (!/^https?:\/\//i.test(url)) {
    url = `${origin}/launcher/download/${r.kind}`;
    if ((r.kind === "pak" || r.kind === "pak32" || r.kind === "lua") && editionKey) {
      url += `?edition=${encodeURIComponent(editionKey)}`;
    }
  }
  const item = {
    name: r.file_name,
    size: Number(r.file_size || 0),
    sha256: r.sha256,
    updated_at: r.updated_at,
    url,
  };
  if (r.kind === "apk") {
    item.version_code = Number(r.version_code || 0);
    item.version_name = String(r.version_name || "");
  }
  if (inherited !== null) {
    item.edition = editionKey;
    item.inherited = inherited;
  }
  return item;
}

// Serve file bytes from KV (supports single <=24MiB and multi-part >24MiB + Range + ETag)
export async function serveKvFile(request, env, ctx, sha, reqName, method = "GET") {
  if (!env.CDN_FILES) return jsonResp({ ok: false, error: "kv_not_bound" }, 500);
  const etag = `"${sha}"`;
  const ifNone = (request.headers.get("If-None-Match") || "").trim();
  if (ifNone === etag || ifNone === sha) {
    return new Response(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": "public, max-age=31536000, immutable", "Access-Control-Allow-Origin": "*" },
    });
  }

  const single = await env.CDN_FILES.getWithMetadata(`bin:${sha}`, { type: "arrayBuffer", cacheTtl: KV_CACHE_TTL_SEC });
  if (single && single.value) {
    const buf = single.value;
    const totalSize = buf.byteLength;
    const meta = single.metadata || {};
    const fname = sanitizeFilename(reqName || meta.name || "file.bin");
    const ctype = meta.contentType || (fname.endsWith(".lua") ? "text/plain; charset=utf-8" : "application/octet-stream");
    const h = new Headers({
      "Content-Type": ctype,
      "Content-Disposition": `attachment; filename="${fname}"`,
      "Accept-Ranges": "bytes",
      ETag: etag,
      "X-File-SHA256": sha,
      "X-Raw-Size": String(totalSize),
      "Cache-Control": "public, max-age=31536000, immutable",
      "Access-Control-Allow-Origin": "*",
    });
    const rangeHdr = request.headers.get("Range") || "";
    const m = rangeHdr.match(/^bytes=(\d*)-(\d*)$/i);
    if (m && totalSize > 0) {
      let start = m[1] ? parseInt(m[1], 10) : 0;
      let end = m[2] ? Math.min(totalSize - 1, parseInt(m[2], 10)) : totalSize - 1;
      if (m[1] === "" && m[2]) {
        start = Math.max(0, totalSize - Math.min(totalSize, parseInt(m[2], 10)));
      }
      if (start > end || start >= totalSize || start < 0) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${totalSize}` } });
      }
      h.set("Content-Range", `bytes ${start}-${end}/${totalSize}`);
      h.set("Content-Length", String(end - start + 1));
      return new Response(method === "HEAD" ? null : buf.slice(start, end + 1), { status: 206, headers: h });
    }
    h.set("Content-Length", String(totalSize));
    return new Response(method === "HEAD" ? null : buf, { status: 200, headers: h });
  }

  const manifest = await env.CDN_FILES.get(`meta:${sha}`, { type: "json", cacheTtl: KV_CACHE_TTL_SEC });
  if (!manifest || !Array.isArray(manifest.parts) || manifest.parts.length === 0) {
    return jsonResp({ ok: false, error: "not_found" }, 404);
  }
  const fname = sanitizeFilename(reqName || manifest.name || "file.bin");
  const totalSize = Number(manifest.size || 0);
  const h = new Headers({
    "Content-Type": manifest.contentType || "application/octet-stream",
    "Content-Disposition": `attachment; filename="${fname}"`,
    "Accept-Ranges": "none",
    ETag: etag,
    "X-File-SHA256": sha,
    "X-Raw-Size": String(totalSize),
    "Content-Length": String(totalSize),
    "Cache-Control": "public, max-age=31536000, immutable",
    "Access-Control-Allow-Origin": "*",
  });
  if (method === "HEAD") return new Response(null, { status: 200, headers: h });
  const { readable, writable } = new TransformStream();
  ctx.waitUntil((async () => {
    const w = writable.getWriter();
    try {
      for (const partKey of manifest.parts) {
        const partBuf = await env.CDN_FILES.get(partKey, { type: "arrayBuffer", cacheTtl: KV_CACHE_TTL_SEC });
        if (!partBuf) throw new Error(`Missing ${partKey}`);
        await w.write(new Uint8Array(partBuf));
      }
      await w.close();
    } catch (e) {
      await w.abort(e);
    }
  })());
  return new Response(readable, { status: 200, headers: h });
}

export async function handleLauncherAndCdn(ctx, pathname, user) {
  const { request, env } = ctx;
  const url = new URL(request.url);
  const origin = url.origin;
  const method = request.method.toUpperCase();
  const isSecure = url.protocol === "https:";
  const brand = env.SITE_BRAND || "WOLF PANEL";

  // 1) Built-in Cloudflare KV CDN endpoints (/f/:sha/:name and /upload)
  if (pathname === "/upload" && (method === "PUT" || method === "POST")) {
    if (!(await isCdnAuthorized(request, env, url))) return jsonResp({ ok: false, error: "unauthorized" }, 401);
    const fname = sanitizeFilename(url.searchParams.get("name") || request.headers.get("X-File-Name") || "file.bin");
    const reqSha = String(url.searchParams.get("sha") || request.headers.get("X-File-SHA256") || "").trim().toLowerCase();
    const mode = String(url.searchParams.get("mode") || "single");
    const contentType = fname.endsWith(".lua") ? "text/plain; charset=utf-8" : "application/octet-stream";

    if (mode === "part") {
      if (!/^[0-9a-f]{64}$/.test(reqSha)) return jsonResp({ ok: false, error: "invalid_sha" }, 400);
      const pIdx = parseInt(url.searchParams.get("part") || "-1", 10);
      const buf = await request.arrayBuffer();
      if (Number.isNaN(pIdx) || pIdx < 0 || !buf || buf.byteLength === 0 || buf.byteLength > MAX_SINGLE_KV_BYTES) {
        return jsonResp({ ok: false, error: "invalid_part" }, 400);
      }
      await env.CDN_FILES.put(`part:${reqSha}:${pIdx}`, buf);
      return jsonResp({ ok: true, part: pIdx, size: buf.byteLength });
    }
    if (mode === "finalize") {
      if (!/^[0-9a-f]{64}$/.test(reqSha)) return jsonResp({ ok: false, error: "invalid_sha" }, 400);
      const totalParts = parseInt(url.searchParams.get("total_parts") || "0", 10);
      const totalSize = parseInt(url.searchParams.get("size") || "0", 10);
      const parts = Array.from({ length: totalParts }, (_, i) => `part:${reqSha}:${i}`);
      await env.CDN_FILES.put(`meta:${reqSha}`, JSON.stringify({ name: fname, size: totalSize, contentType, parts, updatedAt: new Date().toISOString() }));
      return jsonResp({ ok: true, sha256: reqSha, size: totalSize, name: fname, url: `${origin}/f/${reqSha}/${fname}` });
    }
    const buf = await request.arrayBuffer();
    if (!buf || buf.byteLength === 0) return jsonResp({ ok: false, error: "empty_body" }, 400);
    if (buf.byteLength > MAX_SINGLE_KV_BYTES) return jsonResp({ ok: false, error: "exceeds_24mb" }, 413);
    const actualSha = await sha256Hex(buf);
    if (reqSha && /^[0-9a-f]{64}$/.test(reqSha) && reqSha !== actualSha) {
      return jsonResp({ ok: false, error: "sha_mismatch", expected: reqSha, actual: actualSha }, 422);
    }
    await env.CDN_FILES.put(`bin:${actualSha}`, buf, { metadata: { name: fname, size: buf.byteLength, contentType, updatedAt: new Date().toISOString() } });
    return jsonResp({ ok: true, sha256: actualSha, size: buf.byteLength, name: fname, url: `${origin}/f/${actualSha}/${fname}` });
  }

  const fileMatch = pathname.match(/^\/f\/([0-9a-f]{64})(?:\/([^/]+))?$/i);
  if (fileMatch) {
    const sha = fileMatch[1].toLowerCase();
    const reqName = fileMatch[2] || "";
    if (method === "GET" || method === "HEAD") return serveKvFile(request, env, ctx, sha, reqName, method);
    if (method === "DELETE") {
      if (!(await isCdnAuthorized(request, env, url))) return jsonResp({ ok: false, error: "unauthorized" }, 401);
      await env.CDN_FILES.delete(`bin:${sha}`);
      const meta = await env.CDN_FILES.get(`meta:${sha}`, { type: "json" });
      if (meta?.parts) for (const pk of meta.parts) await env.CDN_FILES.delete(pk);
      await env.CDN_FILES.delete(`meta:${sha}`);
      return jsonResp({ ok: true, deleted: sha });
    }
  }

  // 2) /dl/ and /dl/:name alias (Freehostia compatibility)
  if (pathname === "/dl" || pathname.startsWith("/dl/")) {
    const name = pathname.replace(/^\/dl\/?/i, "").trim() || url.searchParams.get("f") || "";
    if (!name) return jsonResp({ ok: false, error: "Specify filename e.g. /dl/apk or /dl/game_patch_4.7.0.21825.pak" }, 400);
    const row = await dbOne(env.DB, "SELECT * FROM `launcher_files` WHERE `file_name` = ? OR `kind` = ? LIMIT 1", [name, name]);
    if (row?.external_url && /^https?:\/\//i.test(row.external_url)) return redirectResp(row.external_url);
    if (row?.sha256) return serveKvFile(request, env, ctx, row.sha256, row.file_name, method);
    return new Response("File not found.", { status: 404 });
  }

  // 3) Public Launcher Manifest (/launcher/manifest)
  if (pathname === "/launcher/manifest") {
    const rows = await dbAll(env.DB, "SELECT * FROM `launcher_files`");
    const byKey = { dex: {}, pak: {}, pak32: {}, lua: {}, apk: {} };
    for (const r of rows) {
      if (!byKey[r.kind]) continue;
      const ed = normalizeEdition(r.kind, r.edition);
      byKey[r.kind][ed] = r;
    }
    const uiCfg = await getUiConfig(env.DB);
    const pakLoadsRemoteLua = Boolean(uiCfg.pak_loads_remote_lua);

    const out = {
      status: true,
      dex: byKey.dex[""] ? buildManifestItem(origin, byKey.dex[""], "") : null,
      pak: byKey.pak["com.tencent.ig"] ? buildManifestItem(origin, byKey.pak["com.tencent.ig"], "com.tencent.ig") : null,
      pak32: byKey.pak32["com.tencent.ig"] ? buildManifestItem(origin, byKey.pak32["com.tencent.ig"], "com.tencent.ig") : null,
      lua: !pakLoadsRemoteLua && byKey.lua["com.tencent.ig"] ? buildManifestItem(origin, byKey.lua["com.tencent.ig"], "com.tencent.ig") : null,
      apk: byKey.apk[""] ? buildManifestItem(origin, byKey.apk[""], "") : null,
      editions: {},
      ui: uiCfg,
      vault: [],
    };

    for (const pkg of Object.keys(EDITIONS)) {
      const pakRow = byKey.pak[pkg] || byKey.pak["com.tencent.ig"] || null;
      const pak32Row = byKey.pak32[pkg] || byKey.pak32["com.tencent.ig"] || null;
      const luaRow = !pakLoadsRemoteLua ? (byKey.lua[pkg] || byKey.lua["com.tencent.ig"] || null) : null;
      out.editions[pkg] = {
        pak: pakRow ? buildManifestItem(origin, pakRow, byKey.pak[pkg] ? pkg : "com.tencent.ig", !byKey.pak[pkg]) : null,
        pak32: pak32Row ? buildManifestItem(origin, pak32Row, byKey.pak32[pkg] ? pkg : "com.tencent.ig", !byKey.pak32[pkg]) : null,
        lua: luaRow ? buildManifestItem(origin, luaRow, byKey.lua[pkg] ? pkg : "com.tencent.ig", !byKey.lua[pkg]) : null,
      };
    }

    const vRows = await dbAll(env.DB, "SELECT * FROM `launcher_vault` WHERE `is_active` = 1 ORDER BY `sort_order` ASC, `id` ASC");
    out.vault = vRows.map((vr) => {
      const extUrl = String(vr.external_url || "").trim();
      const vUrl = /^https?:\/\//i.test(extUrl)
        ? extUrl
        : `${origin}/launcher/vault/${encodeURIComponent(vr.slug)}?edition=${encodeURIComponent(vr.edition || "all")}&id=${vr.id}`;
      return {
        id: Number(vr.id),
        slug: String(vr.slug),
        title: String(vr.title),
        description: String(vr.description || ""),
        target_filename: String(vr.target_filename),
        target_location: String(vr.target_location || "paks"),
        edition: String(vr.edition || "all"),
        inherited: false,
        version: Number(vr.version || 1),
        size: Number(vr.file_size || 0),
        sha256: String(vr.sha256 || ""),
        updated_at: String(vr.updated_at || ""),
        url: vUrl,
      };
    });

    return jsonResp(out, 200, { "Cache-Control": "public, max-age=30, must-revalidate" });
  }

  // 4) Download endpoints (/launcher/download/:kind & /launcher/vault/:slug)
  const dlMatch = pathname.match(/^\/launcher\/download\/(pak|pak32|lua|apk|dex)$/);
  if (dlMatch) {
    const kind = dlMatch[1];
    let rawEd = url.searchParams.get("edition") || "";
    if (!rawEd && method === "POST") {
      const { fields } = await parseBody(request);
      rawEd = fields.edition || "";
    }
    const ed = normalizeEdition(kind, rawEd);
    let row = await dbOne(env.DB, "SELECT * FROM `launcher_files` WHERE `kind`=? AND `edition`=? LIMIT 1", [kind, ed]);
    if (!row && ed && ed !== "com.tencent.ig") {
      row = await dbOne(env.DB, "SELECT * FROM `launcher_files` WHERE `kind`=? AND `edition`='com.tencent.ig' LIMIT 1", [kind]);
    }
    if (!row) return new Response("No file configured", { status: 404 });
    const extUrl = String(row.external_url || "").trim();
    if (/^https?:\/\//i.test(extUrl)) return redirectResp(extUrl);
    return serveKvFile(request, env, ctx, row.sha256, row.file_name, method);
  }

  const vaultDlMatch = pathname.match(/^\/launcher\/vault\/([^/]+)$/);
  if (vaultDlMatch) {
    const slug = decodeURIComponent(vaultDlMatch[1]);
    const id = Number(url.searchParams.get("id") || 0);
    const vr = id > 0
      ? await dbOne(env.DB, "SELECT * FROM `launcher_vault` WHERE `id`=? AND `is_active`=1 LIMIT 1", [id])
      : await dbOne(env.DB, "SELECT * FROM `launcher_vault` WHERE `slug`=? AND `is_active`=1 LIMIT 1", [slug]);
    if (!vr) return new Response("Vault file not found", { status: 404 });
    if (/^https?:\/\//i.test(String(vr.external_url || ""))) return redirectResp(vr.external_url);
    return serveKvFile(request, env, ctx, vr.sha256, vr.target_filename, method);
  }

  // 5) Owner-only Admin Launcher & UI & Vault
  if (pathname === "/admin/launcher" || pathname === "/admin/launcher/ui" || pathname === "/admin/vault") {
    if (!user || Number(user.level) !== 1) {
      return redirectResp("/dashboard", [flashCookie("danger", "Owner access only!", isSecure)]);
    }
    const cookies = parseCookies(request);
    const flash = readFlash(cookies);
    const clearFlash = cookies.wolf_flash ? [buildSetCookie("wolf_flash", "", 0, isSecure)] : [];
    const finishHtml = (html) => {
      const h = new Headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      for (const c of clearFlash) h.append("Set-Cookie", c);
      return new Response(html, { status: 200, headers: h });
    };

    if (pathname === "/admin/launcher/ui") {
      if (method === "POST") {
        const { fields } = await parseBody(request);
        const now = nowSql();
        await dbRun(
          env.DB,
          `INSERT INTO launcher_ui_config (id,app_title,app_subtitle,badge_text,app_version,launch_btn_text,clean_btn_text,accent_color,notice_text,maintenance,maintenance_msg,pak_loads_remote_lua,updated_at)
           VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET app_title=excluded.app_title,app_subtitle=excluded.app_subtitle,badge_text=excluded.badge_text,app_version=excluded.app_version,
           launch_btn_text=excluded.launch_btn_text,clean_btn_text=excluded.clean_btn_text,accent_color=excluded.accent_color,notice_text=excluded.notice_text,
           maintenance=excluded.maintenance,maintenance_msg=excluded.maintenance_msg,pak_loads_remote_lua=excluded.pak_loads_remote_lua,updated_at=excluded.updated_at`,
          [
            String(fields.app_title || "WOLF VIP LAUNCHER"),
            String(fields.app_subtitle || ""),
            String(fields.badge_text || "WOLF"),
            String(fields.app_version || "V9.4"),
            String(fields.launch_btn_text || "تفعيل الملفات وتشغيل PUBG"),
            String(fields.clean_btn_text || "تنظيف وإرجاع اللعبة رسمي"),
            String(fields.accent_color || "#A78BFA"),
            String(fields.notice_text || ""),
            fields.maintenance === "1" || fields.maintenance === "on" ? 1 : 0,
            String(fields.maintenance_msg || ""),
            fields.pak_loads_remote_lua === "0" ? 0 : 1,
            now,
          ]
        );
        return redirectResp("/admin/launcher/ui", [flashCookie("success", "Launcher UI saved!", isSecure)]);
      }
      const ui = await getUiConfig(env.DB);
      return finishHtml(renderLayout({
        title: "Launcher UI",
        brand,
        user,
        currentPath: pathname,
        flash,
        content: `<div class="card"><div class="card-header">Launcher UI Config</div><div class="card-body">
          <form method="POST" action="/admin/launcher/ui"><div class="row g-3">
            <div class="col-md-4"><label class="form-label">App Title</label><input class="form-control" name="app_title" value="${esc(ui.app_title)}"></div>
            <div class="col-md-4"><label class="form-label">Subtitle</label><input class="form-control" name="app_subtitle" value="${esc(ui.app_subtitle)}"></div>
            <div class="col-md-2"><label class="form-label">Badge</label><input class="form-control" name="badge_text" value="${esc(ui.badge_text)}"></div>
            <div class="col-md-2"><label class="form-label">Version</label><input class="form-control" name="app_version" value="${esc(ui.app_version)}"></div>
            <div class="col-md-5"><label class="form-label">Launch Button</label><input class="form-control" name="launch_btn_text" value="${esc(ui.launch_btn_text)}"></div>
            <div class="col-md-5"><label class="form-label">Clean Button</label><input class="form-control" name="clean_btn_text" value="${esc(ui.clean_btn_text)}"></div>
            <div class="col-md-2"><label class="form-label">Accent</label><input class="form-control" name="accent_color" value="${esc(ui.accent_color)}"></div>
            <div class="col-12"><label class="form-label">Notice Banner</label><textarea class="form-control" name="notice_text" rows="2">${esc(ui.notice_text)}</textarea></div>
            <div class="col-md-4"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" name="maintenance" value="1" ${ui.maintenance ? "checked" : ""}><label class="form-check-label">Launcher Maintenance</label></div></div>
            <div class="col-md-8"><input class="form-control" name="maintenance_msg" value="${esc(ui.maintenance_msg)}" placeholder="Maintenance message"></div>
          </div><button class="btn btn-light fw-bold rounded-pill px-4 mt-3" style="color:#4c1d95;">Save UI Config</button></form>
        </div></div>`,
      }));
    }

    if (pathname === "/admin/vault") {
      if (method === "POST") {
        const { fields, formData } = await parseBody(request);
        const now = nowSql();
        if (fields.action === "delete" && fields.id) {
          await dbRun(env.DB, "DELETE FROM `launcher_vault` WHERE `id` = ?", [Number(fields.id)]);
          return redirectResp("/admin/vault", [flashCookie("success", "Vault item deleted.", isSecure)]);
        }
        const f = formData ? formData.get("file") : null;
        if (!f || typeof f === "string") {
          return redirectResp("/admin/vault", [flashCookie("danger", "Please select a file.", isSecure)]);
        }
        const buf = await f.arrayBuffer();
        const sha = await sha256Hex(buf);
        const fname = sanitizeFilename(fields.target_filename || f.name || "vault.bin");
        await env.CDN_FILES.put(`bin:${sha}`, buf, { metadata: { name: fname, size: buf.byteLength, contentType: "application/octet-stream", updatedAt: now } });
        const extUrl = `${env.CDN_PUBLIC_BASE || origin}/f/${sha}/${fname}`;
        await dbRun(
          env.DB,
          "INSERT INTO `launcher_vault` (`slug`,`title`,`description`,`target_filename`,`target_location`,`edition`,`stored_name`,`file_size`,`sha256`,`version`,`is_active`,`sort_order`,`external_url`,`updated_at`) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          [
            String(fields.slug || fname).trim(),
            String(fields.title || fname).trim(),
            String(fields.description || ""),
            fname,
            String(fields.target_location || "paks"),
            String(fields.edition || "all"),
            fname,
            buf.byteLength,
            sha,
            Number(fields.version || 1),
            1,
            Number(fields.sort_order || 0),
            `${origin}/f/${sha}/${fname}`,
            now,
          ]
        );
        return redirectResp("/admin/vault", [flashCookie("success", `Uploaded ${esc(fname)} to Cloudflare KV (${sha.slice(0, 12)})!`, isSecure)]);
      }
      const items = await dbAll(env.DB, "SELECT * FROM `launcher_vault` ORDER BY `id` DESC");
      const vRows = items.map((v) => `<tr><td>${v.id}</td><td>${esc(v.slug)}</td><td>${esc(v.target_filename)}</td><td>${esc(v.edition)}</td><td>${(Number(v.file_size)/1024).toFixed(1)} KB</td><td><code>${esc(v.sha256.slice(0, 12))}</code></td>
        <td><form method="POST" action="/admin/vault" class="d-inline"><input type="hidden" name="action" value="delete"><input type="hidden" name="id" value="${v.id}"><button class="btn btn-sm btn-outline-danger">Del</button></form></td></tr>`).join("");
      return finishHtml(renderLayout({
        title: "Vault",
        brand,
        user,
        currentPath: pathname,
        flash,
        content: `<div class="card mb-3"><div class="card-header">Upload Vault / Repair File</div><div class="card-body">
          <form method="POST" action="/admin/vault" enctype="multipart/form-data"><div class="row g-2">
            <div class="col-md-3"><input class="form-control" name="slug" placeholder="Slug (e.g. repair_pak)" required></div>
            <div class="col-md-3"><input class="form-control" name="title" placeholder="Title" required></div>
            <div class="col-md-3"><input class="form-control" name="target_filename" placeholder="Target filename"></div>
            <div class="col-md-3"><select class="form-select" name="edition"><option value="all">all</option>${Object.keys(EDITIONS).map((e)=>`<option value="${e}">${e}</option>`).join("")}</select></div>
            <div class="col-md-8"><input class="form-control" type="file" name="file" required></div>
            <div class="col-md-4"><button class="btn btn-light fw-bold w-100" style="color:#4c1d95;">Upload to Cloudflare KV</button></div>
          </div></form>
        </div></div>
        <div class="card"><div class="card-header">Vault Files</div><div class="card-body table-responsive p-0">
          <table class="table table-sm mb-0"><thead><tr><th>ID</th><th>Slug</th><th>Filename</th><th>Edition</th><th>Size</th><th>SHA</th><th></th></tr></thead><tbody>${vRows}</tbody></table>
        </div></div>`,
      }));
    }

    // /admin/launcher
    if (method === "POST") {
      const { fields, formData } = await parseBody(request);
      const now = nowSql();
      if (fields.action === "register_cdn") {
        const kind = String(fields.kind || "");
        if (!["dex", "pak", "pak32", "lua", "apk"].includes(kind)) {
          return jsonResp({ ok: false, error: "Invalid kind" }, 400);
        }
        const ed = normalizeEdition(kind, fields.edition);
        const fname = sanitizeFilename(fields.file_name || "file.bin");
        const fsize = Number(fields.file_size || 0);
        const sha = String(fields.sha256 || "").toLowerCase().trim();
        const extUrl = String(fields.external_url || `${origin}/f/${sha}/${fname}`).trim();
        await dbRun(
          env.DB,
          `INSERT INTO launcher_files (kind,edition,file_name,stored_name,file_size,sha256,version_code,version_name,external_url,updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(kind,edition) DO UPDATE SET file_name=excluded.file_name,stored_name=excluded.stored_name,file_size=excluded.file_size,
           sha256=excluded.sha256,version_code=excluded.version_code,version_name=excluded.version_name,external_url=excluded.external_url,updated_at=excluded.updated_at`,
          [kind, ed, fname, fname, fsize, sha, Number(fields.version_code || 0), String(fields.version_name || ""), extUrl, now]
        );
        return jsonResp({ ok: true, kind, edition: ed, sha256: sha });
      }
      if (fields.action === "update_version") {
        const ver = String(fields.app_version || "V9.4").trim();
        await dbRun(env.DB, "UPDATE `launcher_ui_config` SET `app_version`=?, `updated_at`=? WHERE `id`=1", [ver, now]);
        return redirectResp("/admin/launcher", [flashCookie("success", `Version updated to ${esc(ver)}`, isSecure)]);
      }
      if (fields.action === "toggle_remote_lua") {
        const val = Number(fields.pak_loads_remote_lua) === 1 ? 1 : 0;
        await dbRun(env.DB, "UPDATE `launcher_ui_config` SET `pak_loads_remote_lua`=?, `updated_at`=? WHERE `id`=1", [val, now]);
        return redirectResp("/admin/launcher", [flashCookie("success", `Remote Lua mode set to ${val}`, isSecure)]);
      }
      // Direct form upload to KV
      const kind = String(fields.kind || "");
      const f = formData ? formData.get("file") : null;
      if (["dex", "pak", "pak32", "lua", "apk"].includes(kind) && f && typeof f !== "string") {
        const ed = normalizeEdition(kind, fields.edition);
        const fname = sanitizeFilename(f.name || `${kind}.bin`);
        const buf = await f.arrayBuffer();
        const sha = await sha256Hex(buf);
        if (buf.byteLength <= MAX_SINGLE_KV_BYTES) {
          await env.CDN_FILES.put(`bin:${sha}`, buf, { metadata: { name: fname, size: buf.byteLength, contentType: fname.endsWith(".lua") ? "text/plain; charset=utf-8" : "application/octet-stream", updatedAt: now } });
        } else {
          const partSize = 16 * 1024 * 1024;
          const parts = [];
          for (let i = 0, off = 0; off < buf.byteLength; i++, off += partSize) {
            const pk = `part:${sha}:${i}`;
            await env.CDN_FILES.put(pk, buf.slice(off, Math.min(buf.byteLength, off + partSize)));
            parts.push(pk);
          }
          await env.CDN_FILES.put(`meta:${sha}`, JSON.stringify({ name: fname, size: buf.byteLength, contentType: "application/octet-stream", parts, updatedAt: now }));
        }
        const fileUrl = `${origin}/f/${sha}/${fname}`;
        await dbRun(
          env.DB,
          `INSERT INTO launcher_files (kind,edition,file_name,stored_name,file_size,sha256,version_code,version_name,external_url,updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(kind,edition) DO UPDATE SET file_name=excluded.file_name,stored_name=excluded.stored_name,file_size=excluded.file_size,
           sha256=excluded.sha256,version_code=excluded.version_code,version_name=excluded.version_name,external_url=excluded.external_url,updated_at=excluded.updated_at`,
          [kind, ed, fname, fname, buf.byteLength, sha, Number(fields.version_code || 0), String(fields.version_name || ""), fileUrl, now]
        );
        return redirectResp("/admin/launcher", [flashCookie("success", `Uploaded ${esc(fname)} (${kind}${ed ? ` / ${ed}` : ""}) -> KV CDN!`, isSecure)]);
      }
    }

    const [files, ui] = await Promise.all([
      dbAll(env.DB, "SELECT * FROM `launcher_files` ORDER BY `kind` ASC, `edition` ASC"),
      getUiConfig(env.DB),
    ]);
    const expSec = Math.floor(Date.now() / 1000) + 1800;
    const sigHex = await hmacSha256Hex(getCdnToken(env), `wolf-cdn|${expSec}`);
    const fileRows = files.map((r) => `<tr>
      <td><span class="badge bg-info text-dark">${esc(r.kind.toUpperCase())}</span></td>
      <td>${esc(r.edition || "Global App")}</td>
      <td>${esc(r.file_name)}</td>
      <td>${(Number(r.file_size)/1024).toFixed(1)} KB</td>
      <td><code>${esc(String(r.sha256).slice(0, 14))}</code></td>
      <td><small>${esc(r.updated_at)}</small></td>
    </tr>`).join("") || `<tr><td colspan="6" class="text-center text-white-50">No files uploaded yet.</td></tr>`;

    return finishHtml(renderLayout({
      title: "Launcher & CDN",
      brand,
      user,
      currentPath: pathname,
      flash,
      content: `
        <div class="row g-3 mb-3">
          <div class="col-md-6"><div class="card"><div class="card-header">Upload Single File (APK / DEX / PAK 64 / PAK 32 / Lua)</div><div class="card-body">
            <form method="POST" action="/admin/launcher" enctype="multipart/form-data">
              <div class="row g-2 mb-2">
                <div class="col-6"><select class="form-select" name="kind"><option value="dex">DEX (plugin.dex)</option><option value="pak">PAK 64-bit</option><option value="pak32">PAK 32-bit</option><option value="lua">Lua (WolF.lua / ZeZoMR.lua)</option><option value="apk">APK</option></select></div>
                <div class="col-6"><select class="form-select" name="edition"><option value="">Global App (DEX/APK)</option>${Object.entries(EDITIONS).map(([k,v])=>`<option value="${k}">${esc(v)}</option>`).join("")}</select></div>
              </div>
              <input class="form-control mb-2" type="file" name="file" required>
              <button class="btn btn-light fw-bold w-100 rounded-pill" style="color:#4c1d95;">Upload to Cloudflare KV &amp; Set Live</button>
            </form>
          </div></div></div>
          <div class="col-md-6"><div class="card"><div class="card-header">Auto Folder Upload (UPLOAD_READY) &amp; OTA</div><div class="card-body">
            <form method="POST" action="/admin/launcher" class="d-flex gap-2 mb-3">
              <input type="hidden" name="action" value="update_version">
              <input class="form-control" name="app_version" value="${esc(ui.app_version)}">
              <button class="btn btn-warning fw-bold text-nowrap">Save Version</button>
            </form>
            <input type="file" id="folderPick" webkitdirectory directory multiple class="form-control mb-2">
            <button id="btnFolderSync" type="button" class="btn btn-info fw-bold w-100 rounded-pill">Sync Selected UPLOAD_READY Folder</button>
            <div id="syncLog" class="small text-white-50 mt-2" style="max-height:110px;overflow:auto;"></div>
          </div></div></div>
        </div>
        <div class="card"><div class="card-header d-flex justify-content-between"><span>Registered Files (${files.length})</span><a href="/launcher/manifest" target="_blank" class="btn btn-sm btn-outline-light">View JSON Manifest</a></div>
          <div class="card-body table-responsive p-0"><table class="table table-sm mb-0"><thead><tr><th>Kind</th><th>Edition</th><th>File</th><th>Size</th><th>SHA256</th><th>Updated</th></tr></thead><tbody>${fileRows}</tbody></table></div>
        </div>
        <script>
        (function(){
          var eds = {"01_Global_":"com.tencent.ig","02_Flash_":"com.tencent.igfit","03_KR_":"com.pubg.krmobile","04_VN_":"com.vng.pubgmobile","05_TW_":"com.rekoo.pubgmobile","06_BGMI_":"com.pubg.imobile"};
          function detectEd(p){ for(var k in eds){ if(p.indexOf(k)!==-1) return eds[k]; } return ""; }
          async function shaHex(buf){
            var d = await crypto.subtle.digest("SHA-256", buf);
            return Array.from(new Uint8Array(d)).map(b=>b.toString(16).padStart(2,"0")).join("");
          }
          document.getElementById("btnFolderSync").addEventListener("click", async function(){
            var files = Array.from(document.getElementById("folderPick").files || []);
            var log = document.getElementById("syncLog");
            log.innerHTML = "";
            var matched = [];
            for(var f of files){
              var p = (f.webkitRelativePath || f.name).replace(/\\\\/g,"/");
              if(p.endsWith("/plugin.dex") || p==="plugin.dex") matched.push({kind:"dex", ed:"", file:f});
              else if(p.indexOf("1_PAK_EDITIONS/32bit/")!==-1 && f.name.endsWith(".pak")){ var ed=detectEd(p); if(ed) matched.push({kind:"pak32",ed:ed,file:f}); }
              else if(p.indexOf("1_PAK_EDITIONS/")!==-1 && p.indexOf("/32bit/")===-1 && f.name.endsWith(".pak")){ var ed=detectEd(p); if(ed) matched.push({kind:"pak",ed:ed,file:f}); }
              else if(p.indexOf("2_LUA_EDITIONS/")!==-1 && f.name.endsWith(".lua")){ var ed=detectEd(p); if(ed) matched.push({kind:"lua",ed:ed,file:f}); }
            }
            log.innerHTML += "Matched " + matched.length + " files...<br>";
            for(var m of matched){
              var buf = await m.file.arrayBuffer();
              var sha = await shaHex(buf);
              var up = await fetch("/upload?name="+encodeURIComponent(m.file.name)+"&sha="+sha+"&exp=${expSec}&sig=${sigHex}", {method:"PUT", body:buf});
              var upJ = await up.json();
              if(!upJ.ok){ log.innerHTML += "ERR "+m.kind+" "+m.ed+"<br>"; continue; }
              var fd = new URLSearchParams({action:"register_cdn", kind:m.kind, edition:m.ed, file_name:m.file.name, file_size:String(buf.byteLength), sha256:sha, external_url:upJ.url});
              await fetch("/admin/launcher", {method:"POST", body:fd});
              log.innerHTML += "OK "+m.kind+" "+(m.ed||"app")+" ("+sha.slice(0,10)+")<br>";
            }
            log.innerHTML += "<b>Done! Reloading...</b>";
            setTimeout(()=>location.reload(), 900);
          });
        })();
        </script>`,
    }));
  }

  return null;
}
