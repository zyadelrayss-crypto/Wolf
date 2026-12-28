import { getSessionUser, handleAuth } from "../src/auth.js";
import { handleBotApi } from "../src/bot.js";
import { handleConnect } from "../src/connect.js";
import { jsonResp, redirectResp } from "../src/db.js";
import { handleKeys } from "../src/keys.js";
import { handleCorporateSite } from "../src/landing.js";
import { handleLauncherAndCdn } from "../src/launcher.js";
import { handlePublicKey } from "../src/public_key.js";
import { ensureSchema } from "../src/schema.js";
import { handleUsersAndServer } from "../src/users.js";

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  let pathname = url.pathname;
  if (pathname.length > 1 && pathname.endsWith("/")) {
    pathname = pathname.slice(0, -1);
  }

  // Let Cloudflare Pages serve static assets directly
  if (
    pathname === "/favicon.ico" ||
    pathname === "/robots.txt" ||
    pathname.startsWith("/assets/")
  ) {
    return next();
  }

  // Serve classic corporate profile on the primary root domain (wolfconfig.com / www.wolfconfig.com)
  const host = url.hostname.toLowerCase();
  if (host === "wolfconfig.com" || host === "www.wolfconfig.com") {
    return handleCorporateSite(pathname);
  }

  // CORS preflight for API / CDN / Public endpoints
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Accept, X-Requested-With, X-CDN-Token, X-Upload-Exp, X-Upload-Sig, X-File-Name, X-File-SHA256, X-Bot-Secret, X-Mod-Timestamp, X-Mod-Signature, Range",
        "Access-Control-Expose-Headers": "ETag, X-File-SHA256, X-Raw-Size, Content-Length, Content-Range",
      },
    });
  }

  try {
    // Verify D1 database binding
    if (!env || !env.DB) {
      return jsonResp(
        {
          ok: false,
          error: "D1 database binding 'DB' is not configured. Attach D1 database in Cloudflare Pages -> Settings -> Functions -> D1 database bindings.",
        },
        500
      );
    }

    // Auto-create D1 tables + clean WolF defaults on first request if DB is empty
    await ensureSchema(env.DB);

    // 1) Public API endpoints
    if (pathname === "/connect") {
      return await handleConnect(context);
    }
    if (pathname.startsWith("/bot/")) {
      return await handleBotApi(context, pathname);
    }
    if (pathname === "/New" || pathname.startsWith("/public-key/")) {
      return await handlePublicKey(context, pathname);
    }

    // 2) Public CDN / Launcher download & manifest / Freehostia /dl alias
    if (
      pathname === "/launcher/manifest" ||
      pathname.startsWith("/launcher/download/") ||
      pathname.startsWith("/launcher/vault/") ||
      pathname === "/upload" ||
      pathname.startsWith("/f/") ||
      pathname === "/dl" ||
      pathname.startsWith("/dl/")
    ) {
      return await handleLauncherAndCdn(context, pathname, null);
    }

    // 3) Auth routes (/, /login, /register, /logout, /setup)
    if (pathname === "/" || pathname === "/login" || pathname === "/register" || pathname === "/logout" || pathname === "/setup") {
      return await handleAuth(context, pathname);
    }

    // 4) Protected Panel routes
    const user = await getSessionUser(context);
    if (!user) {
      if (pathname === "/keys/api" || pathname === "/admin/api/users") {
        return jsonResp({ draw: 0, recordsTotal: 0, recordsFiltered: 0, data: [], error: "Session expired", login_required: true }, 401);
      }
      return redirectResp("/login");
    }

    if (pathname === "/keys" || pathname.startsWith("/keys/")) {
      return await handleKeys(context, pathname, user);
    }

    if (
      pathname === "/admin/launcher" ||
      pathname === "/admin/launcher/ui" ||
      pathname === "/admin/vault"
    ) {
      return await handleLauncherAndCdn(context, pathname, user);
    }

    const userResp = await handleUsersAndServer(context, pathname, user);
    if (userResp) return userResp;

    return redirectResp("/dashboard");
  } catch (err) {
    return jsonResp(
      { ok: false, error: "server_error", detail: String(err && err.message ? err.message : err) },
      500
    );
  }
}
