import { hashPassword, verifyPassword } from "./crypto.js";
import {
  buildSetCookie,
  clientIp,
  dbOne,
  dbRun,
  esc,
  flashCookie,
  htmlResp,
  nowSql,
  parseBody,
  parseCookies,
  parseSqlDateMs,
  redirectResp,
  signCookieValue,
  verifyCookieValue,
} from "./db.js";
import { renderLayout } from "./layout.js";

export async function getSessionUser(ctx) {
  const { request, env } = ctx;
  const cookies = parseCookies(request);
  const payload = await verifyCookieValue(env, cookies.wolf_session);
  if (!payload || !payload.uid) return null;
  const user = await dbOne(env.DB, "SELECT * FROM `users` WHERE `id_users` = ? LIMIT 1", [payload.uid]);
  if (!user) return null;
  if (Number(user.status) !== 1 || Number(user.level) > 3) return null;
  const expMs = parseSqlDateMs(user.expiration_date);
  if (expMs !== null && expMs <= Date.now()) return null;
  return user;
}

export async function handleAuth(ctx, pathname) {
  const { request, env } = ctx;
  const isSecure = new URL(request.url).protocol === "https:";
  const brand = env.SITE_BRAND || "WOLF PANEL";
  const cookies = parseCookies(request);

  if (pathname === "/logout") {
    return redirectResp("/login", [
      buildSetCookie("wolf_session", "", 0, isSecure),
      flashCookie("success", "Logged out successfully.", isSecure),
    ]);
  }

  const existing = await getSessionUser(ctx);
  if (existing && (pathname === "/" || pathname === "/login" || pathname === "/register" || pathname === "/setup")) {
    return redirectResp("/dashboard");
  }

  // First-time clean Owner Setup when users table has 0 users
  const userCountRow = await dbOne(env.DB, "SELECT COUNT(*) AS cnt FROM `users`");
  const hasAnyUsers = Number(userCountRow?.cnt || 0) > 0;
  if (!hasAnyUsers && (pathname === "/" || pathname === "/login" || pathname === "/setup")) {
    if (pathname === "/setup" && request.method === "POST") {
      const { fields } = await parseBody(request);
      const username = String(fields.username || "").trim();
      const fullname = String(fields.fullname || "WolF Owner").trim();
      const email = String(fields.email || "owner@wolfconfig.com").trim();
      const password = String(fields.password || "");
      const password2 = String(fields.password2 || "");
      if (!/^[A-Za-z0-9_]{4,25}$/.test(username)) {
        return redirectResp("/setup", [flashCookie("danger", "Username must be 4-25 alphanumeric characters.", isSecure)]);
      }
      if (password.length < 6 || password !== password2) {
        return redirectResp("/setup", [flashCookie("danger", "Passwords must match and be at least 6 characters.", isSecure)]);
      }
      const now = nowSql();
      await dbRun(
        env.DB,
        "INSERT INTO `users` (`fullname`,`username`,`email`,`level`,`saldo`,`status`,`uplink`,`password`,`user_ip`,`created_at`,`updated_at`,`expiration_date`) VALUES (?,?,?,1,9999999,1,'Owner',?,?,?,?,'2035-01-01 00:00:00')",
        [fullname, username, email, hashPassword(password), clientIp(request), now, now]
      );
      return redirectResp("/login", [flashCookie("success", `Owner account <b>${esc(username)}</b> created! You can log in now.`, isSecure)]);
    }
    const clearSetupFlash = cookies.wolf_flash ? [buildSetCookie("wolf_flash", "", 0, isSecure)] : [];
    const setupFlash = (() => { try { return cookies.wolf_flash ? JSON.parse(cookies.wolf_flash) : null; } catch { return null; } })();
    const setupHtml = renderLayout({
      title: "First-Time Setup",
      brand,
      currentPath: "/login",
      showNav: false,
      flash: setupFlash,
      content: `
      <div class="d-flex justify-content-center align-items-center" style="min-height:85vh;">
        <div class="card p-4" style="max-width:450px;width:100%;border-radius:24px;">
          <div class="text-center mb-3">
            <div class="d-inline-flex align-items-center justify-content-center rounded-circle mb-2" style="width:58px;height:58px;background:rgba(167,139,250,0.22);border:1px solid rgba(255,255,255,0.2);">
              <i class="bi bi-stars fs-2" style="color:#fde68a;"></i>
            </div>
            <h4 class="fw-bold mb-1">${esc(brand)} — Setup</h4>
            <small class="text-white-50">Create your fresh Owner account (first time only)</small>
          </div>
          <form method="POST" action="/setup">
            <div class="mb-2"><label class="form-label">Owner Username</label><input class="form-control" name="username" required minlength="4" maxlength="25" placeholder="wolfadmin"></div>
            <div class="mb-2"><label class="form-label">Display Name</label><input class="form-control" name="fullname" value="WolF Owner" required></div>
            <div class="mb-2"><label class="form-label">Email</label><input class="form-control" name="email" type="email" value="owner@wolfconfig.com" required></div>
            <div class="mb-2"><label class="form-label">Password</label><input class="form-control" name="password" type="password" required minlength="6" placeholder="Min 6 chars"></div>
            <div class="mb-3"><label class="form-label">Confirm Password</label><input class="form-control" name="password2" type="password" required minlength="6" placeholder="Repeat password"></div>
            <button type="submit" class="btn btn-light w-100 fw-bold rounded-pill py-2" style="color:#4c1d95;">Create Owner &amp; Finish Setup</button>
          </form>
        </div>
      </div>`,
    });
    const h = new Headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    for (const c of clearSetupFlash) h.append("Set-Cookie", c);
    return new Response(setupHtml, { status: 200, headers: h });
  }

  if (pathname === "/register") {
    if (request.method === "POST") {
      const { fields } = await parseBody(request);
      const email = String(fields.email || "").trim();
      const username = String(fields.username || "").trim();
      const fullname = String(fields.fullname || "").trim();
      const password = String(fields.password || "");
      const password2 = String(fields.password2 || "");
      const referral = String(fields.referral || "").trim();

      if (!/^[A-Za-z0-9]{4,25}$/.test(username)) {
        return redirectResp("/register", [flashCookie("danger", "Username must be 4-25 alphanumeric characters.", isSecure)]);
      }
      if (fullname.length < 3 || fullname.length > 40) {
        return redirectResp("/register", [flashCookie("danger", "Full name must be 3-40 characters.", isSecure)]);
      }
      if (password.length < 6 || password !== password2) {
        return redirectResp("/register", [flashCookie("danger", "Passwords must match and be at least 6 characters.", isSecure)]);
      }
      const refRow = await dbOne(env.DB, "SELECT * FROM `referral_code` WHERE `Referral` = ? LIMIT 1", [referral]);
      if (!refRow || (refRow.used_by && String(refRow.used_by).trim() !== "")) {
        return redirectResp("/register", [flashCookie("danger", "Invalid or already used referral code.", isSecure)]);
      }
      const dup = await dbOne(env.DB, "SELECT id_users FROM `users` WHERE `username` = ? LIMIT 1", [username]);
      if (dup) {
        return redirectResp("/register", [flashCookie("danger", "Username already taken.", isSecure)]);
      }

      const now = nowSql();
      const passHash = hashPassword(password);
      await dbRun(
        env.DB,
        "INSERT INTO `users` (`fullname`,`username`,`email`,`level`,`saldo`,`status`,`uplink`,`password`,`user_ip`,`created_at`,`updated_at`,`expiration_date`) VALUES (?,?,?,?,?,1,?,?,?,?,?,?)",
        [
          fullname,
          username,
          email,
          Number(refRow.level || 3),
          Number(refRow.set_saldo || 0),
          refRow.created_by || "Owner",
          passHash,
          clientIp(request),
          now,
          now,
          refRow.acc_expiration || nowSql(30 * 86400),
        ]
      );
      await dbRun(
        env.DB,
        "UPDATE `referral_code` SET `used_by` = ?, `updated_at` = ? WHERE `id_reff` = ?",
        [username, now, refRow.id_reff]
      );
      return redirectResp("/login", [flashCookie("success", "Registration successful! Please log in.", isSecure)]);
    }

    const html = renderLayout({
      title: "Register",
      brand,
      currentPath: pathname,
      showNav: false,
      content: `
      <div class="d-flex justify-content-center align-items-center" style="min-height:85vh;">
        <div class="card p-4" style="max-width:460px;width:100%;border-radius:22px;">
          <div class="text-center mb-3">
            <h3 class="fw-bold mb-1" style="color:#fde68a;"><i class="bi bi-shield-lock-fill me-1"></i> ${esc(brand)}</h3>
            <small class="text-white-50">Create Reseller / Admin Account</small>
          </div>
          <form method="POST" action="/register">
            <div class="mb-2"><label class="form-label">Email</label><input class="form-control" name="email" type="email" required placeholder="name@wolfconfig.com"></div>
            <div class="mb-2"><label class="form-label">Username</label><input class="form-control" name="username" required minlength="4" maxlength="25" placeholder="Username"></div>
            <div class="mb-2"><label class="form-label">Full Name</label><input class="form-control" name="fullname" required minlength="3" placeholder="Full Name"></div>
            <div class="mb-2"><label class="form-label">Password</label><input class="form-control" name="password" type="password" required minlength="6"></div>
            <div class="mb-2"><label class="form-label">Confirm Password</label><input class="form-control" name="password2" type="password" required minlength="6"></div>
            <div class="mb-3"><label class="form-label">Referral Code</label><input class="form-control" name="referral" required placeholder="6-char referral code"></div>
            <button class="btn btn-light w-100 fw-bold rounded-pill py-2" style="color:#4c1d95;">Register</button>
          </form>
          <div class="text-center mt-3"><a href="/login" class="text-info text-decoration-none">Already have an account? Login</a></div>
        </div>
      </div>`,
    });
    return htmlResp(html);
  }

  // Login (GET or POST on / or /login)
  if (request.method === "POST") {
    const { fields } = await parseBody(request);
    const username = String(fields.username || "").trim();
    const password = String(fields.password || "");
    const stayLog = Boolean(fields.stay_log);

    const user = await dbOne(env.DB, "SELECT * FROM `users` WHERE `username` = ? LIMIT 1", [username]);
    if (!user || !verifyPassword(password, user.password)) {
      return redirectResp("/login", [flashCookie("danger", "Invalid username or password.", isSecure)]);
    }
    if (Number(user.status) !== 1) {
      return redirectResp("/login", [flashCookie("danger", "Account is disabled.", isSecure)]);
    }
    const expMs = parseSqlDateMs(user.expiration_date);
    if (expMs !== null && expMs <= Date.now()) {
      return redirectResp("/login", [flashCookie("danger", "<strong>Expired</strong> Please renew your account to login.", isSecure)]);
    }

    const ttlSec = stayLog ? 24 * 3600 : 6 * 3600;
    const tok = await signCookieValue(env, {
      uid: user.id_users,
      uname: user.username,
      exp: Date.now() + ttlSec * 1000,
    });
    return redirectResp("/dashboard", [
      buildSetCookie("wolf_session", tok, ttlSec, isSecure),
      flashCookie("success", `Welcome back, ${esc(user.username)}! Expires: ${esc(user.expiration_date || "Never")}`, isSecure),
    ]);
  }

  const clearFlashCookie = cookies.wolf_flash ? [buildSetCookie("wolf_flash", "", 0, isSecure)] : [];
  const flash = (() => { try { return cookies.wolf_flash ? JSON.parse(cookies.wolf_flash) : null; } catch { return null; } })();
  const html = renderLayout({
    title: "Login",
    brand,
    currentPath: "/login",
    showNav: false,
    flash,
    content: `
    <div class="d-flex justify-content-center align-items-center" style="min-height:85vh;">
      <div class="card p-4" style="max-width:430px;width:100%;border-radius:24px;">
        <div class="text-center mb-4">
          <div class="d-inline-flex align-items-center justify-content-center rounded-circle mb-2" style="width:60px;height:60px;background:rgba(167,139,250,0.22);border:1px solid rgba(255,255,255,0.2);">
            <i class="bi bi-shield-fill-check fs-2" style="color:#fde68a;"></i>
          </div>
          <h3 class="fw-bold mb-0">${esc(brand)}</h3>
          <small class="text-white-50">key-server.wolfconfig.com • Cloudflare Edge</small>
        </div>
        <form method="POST" action="/login">
          <div class="mb-3">
            <label class="form-label">Username</label>
            <input type="text" name="username" class="form-control rounded-pill px-3 py-2" required minlength="4" maxlength="25" placeholder="Enter username">
          </div>
          <div class="mb-3">
            <label class="form-label">Password</label>
            <input type="password" name="password" class="form-control rounded-pill px-3 py-2" required minlength="6" placeholder="Enter password">
          </div>
          <div class="form-check mb-3">
            <input class="form-check-input" type="checkbox" name="stay_log" id="stay_log" value="on" checked>
            <label class="form-check-label text-white-50" for="stay_log">Remember me (24h)</label>
          </div>
          <button type="submit" class="btn btn-light w-100 fw-bold rounded-pill py-2" style="color:#4c1d95;">
            <i class="bi bi-box-arrow-in-right me-1"></i> Login
          </button>
        </form>
        <div class="d-flex justify-content-between mt-3 pt-2 border-top border-light border-opacity-10 small">
          <a href="/register" class="text-info text-decoration-none">Register with Referral</a>
          <a href="/New" class="text-warning text-decoration-none">Free Key &amp; Support</a>
        </div>
      </div>
    </div>`,
  });
  const headers = new Headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  for (const c of clearFlashCookie) headers.append("Set-Cookie", c);
  return new Response(html, { status: 200, headers });
}
