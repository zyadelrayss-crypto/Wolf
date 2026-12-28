import { hashPassword, randomToken, verifyPassword } from "./crypto.js";
import { buildSetCookie, clientIp, dbAll, dbOne, dbRun, esc, flashCookie, jsonResp, nowSql, parseBody, parseCookies, readFlash, redirectResp } from "./db.js";
import { levelName, renderLayout } from "./layout.js";

export async function handleUsersAndServer(ctx, pathname, user) {
  const { request, env } = ctx;
  const isSecure = new URL(request.url).protocol === "https:";
  const brand = env.SITE_BRAND || "WOLF PANEL";
  const isOwner = Number(user.level) === 1;
  const isAdmin = isOwner || Number(user.level) === 2;
  const cookies = parseCookies(request);
  const flash = readFlash(cookies);
  const clearFlash = cookies.wolf_flash ? [buildSetCookie("wolf_flash", "", 0, isSecure)] : [];
  const finishHtml = (html) => {
    const h = new Headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    for (const c of clearFlash) h.append("Set-Cookie", c);
    return new Response(html, { status: 200, headers: h });
  };

  // Dashboard
  if (pathname === "/dashboard") {
    const [totKeys, actKeys, unusedKeys, totUsers, historyRows] = await Promise.all([
      dbOne(env.DB, "SELECT COUNT(*) AS cnt FROM `keys_code`"),
      dbOne(env.DB, "SELECT COUNT(*) AS cnt FROM `keys_code` WHERE `devices` IS NOT NULL AND `devices` != ''"),
      dbOne(env.DB, "SELECT COUNT(*) AS cnt FROM `keys_code` WHERE `devices` IS NULL OR `devices` = ''"),
      dbOne(env.DB, "SELECT COUNT(*) AS cnt FROM `users`"),
      dbAll(env.DB, "SELECT * FROM `history` ORDER BY `id_history` DESC LIMIT 20"),
    ]);

    const histRowsHtml = historyRows.map((h) => `
      <tr>
        <td>#${esc(h.id_history)}</td>
        <td><code>${esc(h.keys_id || "")}</code></td>
        <td>${esc(h.user_do || "")}</td>
        <td>${esc(h.info || "")}</td>
        <td><small class="text-white-50">${esc(h.created_at || "")}</small></td>
      </tr>`).join("") || `<tr><td colspan="5" class="text-center text-white-50">No history yet.</td></tr>`;

    return finishHtml(renderLayout({
      title: "Dashboard",
      brand,
      user,
      currentPath: "/dashboard",
      flash,
      content: `
        <div class="row g-3 mb-4">
          <div class="col-md-3 col-6"><div class="card p-3 text-center"><div class="text-white-50 small">Total Keys</div><div class="fs-3 fw-bold text-info">${Number(totKeys?.cnt || 0)}</div></div></div>
          <div class="col-md-3 col-6"><div class="card p-3 text-center"><div class="text-white-50 small">Active Devices</div><div class="fs-3 fw-bold text-success">${Number(actKeys?.cnt || 0)}</div></div></div>
          <div class="col-md-3 col-6"><div class="card p-3 text-center"><div class="text-white-50 small">Unused Keys</div><div class="fs-3 fw-bold text-warning">${Number(unusedKeys?.cnt || 0)}</div></div></div>
          <div class="col-md-3 col-6"><div class="card p-3 text-center"><div class="text-white-50 small">Panel Users</div><div class="fs-3 fw-bold" style="color:#c4b5fd;">${Number(totUsers?.cnt || 0)}</div></div></div>
        </div>
        <div class="row g-3">
          <div class="col-lg-5">
            <div class="card">
              <div class="card-header"><i class="bi bi-person-badge-fill me-2"></i>Account Overview</div>
              <div class="card-body">
                <ul class="list-group list-group-flush" style="--bs-list-group-bg:transparent;--bs-list-group-color:#fff;">
                  <li class="list-group-item d-flex justify-content-between"><span>Username</span><strong>${esc(user.username)}</strong></li>
                  <li class="list-group-item d-flex justify-content-between"><span>Role</span><span class="badge bg-primary">${esc(levelName(user.level))}</span></li>
                  <li class="list-group-item d-flex justify-content-between"><span>Balance</span><strong class="text-warning">$${Number(user.saldo || 0)}</strong></li>
                  <li class="list-group-item d-flex justify-content-between"><span>Expiration</span><small>${esc(user.expiration_date || "Lifetime")}</small></li>
                  <li class="list-group-item d-flex justify-content-between"><span>Your IP</span><code>${esc(clientIp(request))}</code></li>
                </ul>
                <div class="d-grid gap-2 mt-3">
                  <a href="/keys/generate" class="btn btn-light fw-bold rounded-pill" style="color:#4c1d95;"><i class="bi bi-plus-circle me-1"></i>Generate Keys</a>
                  ${isOwner ? `<a href="/admin/launcher" class="btn btn-outline-info rounded-pill"><i class="bi bi-cloud-upload me-1"></i>Launcher Files &amp; CDN</a>` : ""}
                </div>
              </div>
            </div>
          </div>
          <div class="col-lg-7">
            <div class="card">
              <div class="card-header"><i class="bi bi-clock-history me-2"></i>Recent Activity</div>
              <div class="card-body table-responsive p-0">
                <table class="table table-sm mb-0">
                  <thead><tr><th>ID</th><th>Key</th><th>By</th><th>Info</th><th>Time</th></tr></thead>
                  <tbody>${histRowsHtml}</tbody>
                </table>
              </div>
            </div>
          </div>
        </div>`,
    }));
  }

  // Account Settings
  if (pathname === "/settings") {
    if (request.method === "POST") {
      const { fields } = await parseBody(request);
      const now = nowSql();
      if (fields.password_form) {
        const cur = String(fields.current || "");
        const np = String(fields.password || "");
        const np2 = String(fields.password2 || "");
        if (!verifyPassword(cur, user.password)) {
          return redirectResp("/settings", [flashCookie("danger", "Current password is wrong.", isSecure)]);
        }
        if (np.length < 6 || np !== np2) {
          return redirectResp("/settings", [flashCookie("danger", "New passwords must match (min 6 chars).", isSecure)]);
        }
        await dbRun(env.DB, "UPDATE `users` SET `password` = ?, `updated_at` = ? WHERE `id_users` = ?", [hashPassword(np), now, user.id_users]);
        return redirectResp("/settings", [flashCookie("success", "Password updated!", isSecure)]);
      }
      if (fields.fullname_form) {
        const fn = String(fields.fullname || "").trim();
        await dbRun(env.DB, "UPDATE `users` SET `fullname` = ?, `updated_at` = ? WHERE `id_users` = ?", [fn, now, user.id_users]);
        return redirectResp("/settings", [flashCookie("success", "Full name updated!", isSecure)]);
      }
    }
    return finishHtml(renderLayout({
      title: "Settings",
      brand,
      user,
      currentPath: "/settings",
      flash,
      content: `
        <div class="row g-3 justify-content-center">
          <div class="col-md-6"><div class="card"><div class="card-header">Change Password</div><div class="card-body">
            <form method="POST" action="/settings">
              <input type="hidden" name="password_form" value="1">
              <div class="mb-2"><label class="form-label">Current Password</label><input class="form-control" type="password" name="current" required></div>
              <div class="mb-2"><label class="form-label">New Password</label><input class="form-control" type="password" name="password" required minlength="6"></div>
              <div class="mb-3"><label class="form-label">Confirm Password</label><input class="form-control" type="password" name="password2" required minlength="6"></div>
              <button class="btn btn-light fw-bold w-100 rounded-pill" style="color:#4c1d95;">Update Password</button>
            </form>
          </div></div></div>
          <div class="col-md-6"><div class="card"><div class="card-header">Profile</div><div class="card-body">
            <form method="POST" action="/settings">
              <input type="hidden" name="fullname_form" value="1">
              <div class="mb-3"><label class="form-label">Full Name</label><input class="form-control" name="fullname" value="${esc(user.fullname || "")}" required></div>
              <button class="btn btn-outline-info w-100 rounded-pill">Save Profile</button>
            </form>
          </div></div></div>
        </div>`,
    }));
  }

  // Server & Mod Control (/Server)
  if (pathname === "/Server") {
    if (!isAdmin) return redirectResp("/dashboard", [flashCookie("warning", "Access Denied!", isSecure)]);
    if (request.method === "POST") {
      const { fields } = await parseBody(request);
      if (fields.modname_form) {
        await dbRun(env.DB, "UPDATE `modname` SET `modname` = ? WHERE `id` = 1", [String(fields.modname || "WOLF VIP").trim()]);
        return redirectResp("/Server", [flashCookie("success", "Mod name updated!", isSecure)]);
      }
      if (fields.status_form) {
        const st = fields.radios === "on" ? "on" : "off";
        await dbRun(env.DB, "UPDATE `onoff` SET `status` = ?, `myinput` = ? WHERE `id` = 1", [st, String(fields.myInput || "")]);
        return redirectResp("/Server", [flashCookie("success", "Maintenance status updated!", isSecure)]);
      }
      if (fields._ftext_form || fields._ftext !== undefined) {
        const st = fields._ftextr === "Safe" ? "Safe" : "Anti-Cheat is High..!!";
        await dbRun(env.DB, "UPDATE `_ftext` SET `_ftext` = ?, `_status` = ? WHERE `id` = 1", [String(fields._ftext || ""), st]);
        return redirectResp("/Server", [flashCookie("success", "Floating status text updated!", isSecure)]);
      }
      if (fields.feature_form && isOwner) {
        const onoff = (k) => (fields[k] === "on" ? "on" : "off");
        const tier = ["basic", "plus", "pro"].includes(String(fields.Tier || "").toLowerCase()) ? String(fields.Tier).toLowerCase() : "pro";
        await dbRun(
          env.DB,
          "UPDATE `Feature` SET `ESP`=?,`Item`=?,`AIM`=?,`SilentAim`=?,`BulletTrack`=?,`Memory`=?,`Floating`=?,`Setting`=?,`Skin`=?,`VibBadge`=?,`Tier`=? WHERE `id` = 1",
          [onoff("ESP"), onoff("Item"), onoff("AIM"), onoff("SilentAim"), onoff("BulletTrack"), onoff("Memory"), onoff("Floating"), onoff("Setting"), onoff("Skin"), onoff("VibBadge"), tier]
        );
        return redirectResp("/Server", [flashCookie("success", "Global Mod Features updated!", isSecure)]);
      }
      if (fields.key_feature_form) {
        const keyId = Number(fields.target_key_id || 0);
        const kRow = await dbOne(env.DB, "SELECT * FROM `keys_code` WHERE `id_keys` = ?", [keyId]);
        if (kRow && (isOwner || kRow.registrator === user.username)) {
          const onoff = (k) => (fields["kf_" + k] === "on" ? "on" : "off");
          const tier = ["basic", "plus", "pro"].includes(String(fields.kf_Tier || "").toLowerCase()) ? String(fields.kf_Tier).toLowerCase() : "pro";
          const jsonFeat = JSON.stringify({
            ESP: onoff("ESP"), Item: onoff("Item"), AIM: onoff("AIM"), SilentAim: onoff("SilentAim"),
            BulletTrack: onoff("BulletTrack"), Floating: onoff("Floating"), Memory: onoff("Memory"),
            Setting: onoff("Setting"), Skin: onoff("Skin"), VibBadge: onoff("VibBadge"), Tier: tier,
          });
          await dbRun(env.DB, "UPDATE `keys_code` SET `features` = ?, `updated_at` = ? WHERE `id_keys` = ?", [jsonFeat, nowSql(), keyId]);
          return redirectResp("/Server", [flashCookie("success", `Updated features for key ${esc(kRow.user_key)}`, isSecure)]);
        }
      }
    }

    const [onoff, modname, ftext, feat, allKeys] = await Promise.all([
      dbOne(env.DB, "SELECT * FROM `onoff` WHERE `id` = 1"),
      dbOne(env.DB, "SELECT * FROM `modname` WHERE `id` = 1"),
      dbOne(env.DB, "SELECT * FROM `_ftext` WHERE `id` = 1"),
      dbOne(env.DB, "SELECT * FROM `Feature` WHERE `id` = 1"),
      isOwner
        ? dbAll(env.DB, "SELECT id_keys, user_key, features FROM `keys_code` ORDER BY id_keys DESC LIMIT 100")
        : dbAll(env.DB, "SELECT id_keys, user_key, features FROM `keys_code` WHERE registrator=? ORDER BY id_keys DESC LIMIT 100", [user.username]),
    ]);

    const featChecks = ["ESP", "Item", "AIM", "SilentAim", "BulletTrack", "Memory", "Floating", "Setting", "Skin", "VibBadge"].map((f) => {
      const ch = feat && feat[f] === "on" ? "checked" : "";
      return `<div class="col-6 col-md-4 mb-2"><label class="d-flex justify-content-between align-items-center bg-dark bg-opacity-25 p-2 rounded">
        <span>${f}</span>
        <span class="switch"><input type="checkbox" name="${f}" value="on" ${ch}><span class="slider"></span></span>
      </label></div>`;
    }).join("");

    const keyOpts = allKeys.map((k) => `<option value="${k.id_keys}">${esc(k.user_key)}</option>`).join("");

    return finishHtml(renderLayout({
      title: "Server Control",
      brand,
      user,
      currentPath: "/Server",
      flash,
      content: `
        <div class="row g-3">
          <div class="col-md-4"><div class="card"><div class="card-header">Mod Name</div><div class="card-body">
            <form method="POST" action="/Server"><input type="hidden" name="modname_form" value="1">
              <input class="form-control mb-3" name="modname" value="${esc(modname?.modname || "WOLF VIP")}">
              <button class="btn btn-light fw-bold w-100 rounded-pill" style="color:#4c1d95;">Save Name</button>
            </form>
          </div></div></div>
          <div class="col-md-4"><div class="card"><div class="card-header">Maintenance Mode</div><div class="card-body">
            <form method="POST" action="/Server"><input type="hidden" name="status_form" value="1">
              <div class="form-check form-switch mb-2"><input class="form-check-input" type="checkbox" name="radios" value="on" ${onoff?.status === "on" ? "checked" : ""}><label class="form-check-label">Maintenance ON</label></div>
              <input class="form-control mb-3" name="myInput" value="${esc(onoff?.myinput || "")}" placeholder="Maintenance message">
              <button class="btn btn-warning fw-bold w-100 rounded-pill">Update Status</button>
            </form>
          </div></div></div>
          <div class="col-md-4"><div class="card"><div class="card-header">Floating Status &amp; Credit</div><div class="card-body">
            <form method="POST" action="/Server"><input type="hidden" name="_ftext_form" value="1">
              <select class="form-select mb-2" name="_ftextr"><option value="Safe" ${ftext?._status === "Safe" ? "selected" : ""}>Safe</option><option value="Anti-Cheat" ${ftext?._status !== "Safe" ? "selected" : ""}>Anti-Cheat is High..!!</option></select>
              <input class="form-control mb-3" name="_ftext" value="${esc(ftext?._ftext || "")}">
              <button class="btn btn-info fw-bold w-100 rounded-pill">Save Floating Text</button>
            </form>
          </div></div></div>
          ${isOwner ? `<div class="col-12"><div class="card"><div class="card-header">Global Features (Feature Table)</div><div class="card-body">
            <form method="POST" action="/Server"><input type="hidden" name="feature_form" value="1">
              <div class="row">${featChecks}</div>
              <div class="row mt-2 align-items-end">
                <div class="col-md-4"><label class="form-label">Default Tier</label><select class="form-select" name="Tier">
                  <option value="basic" ${feat?.Tier === "basic" ? "selected" : ""}>basic</option>
                  <option value="plus" ${feat?.Tier === "plus" ? "selected" : ""}>plus</option>
                  <option value="pro" ${feat?.Tier === "pro" ? "selected" : ""}>pro</option>
                </select></div>
                <div class="col-md-8"><button class="btn btn-light fw-bold w-100 rounded-pill mt-2" style="color:#4c1d95;">Save Global Features</button></div>
              </div>
            </form>
          </div></div></div>` : ""}
          <div class="col-12"><div class="card"><div class="card-header">Per-Key Feature Override</div><div class="card-body">
            <form method="POST" action="/Server"><input type="hidden" name="key_feature_form" value="1">
              <div class="row g-2 mb-3">
                <div class="col-md-6"><label class="form-label">Select Key (Last 100)</label><select class="form-select" name="target_key_id">${keyOpts}</select></div>
                <div class="col-md-6"><label class="form-label">Key Tier</label><select class="form-select" name="kf_Tier"><option value="pro">pro</option><option value="plus">plus</option><option value="basic">basic</option></select></div>
              </div>
              <div class="row">${["ESP", "Item", "AIM", "SilentAim", "BulletTrack", "Memory", "Floating", "Setting", "Skin", "VibBadge"].map((f) =>
                `<div class="col-6 col-md-2 mb-2"><label class="d-flex justify-content-between bg-dark bg-opacity-25 p-2 rounded"><span>${f}</span><input type="checkbox" name="kf_${f}" value="on" checked></label></div>`
              ).join("")}</div>
              <button class="btn btn-outline-info fw-bold rounded-pill px-4 mt-2">Apply to Selected Key</button>
            </form>
          </div></div></div>
        </div>`,
    }));
  }

  // Referral Codes (/admin/create-referral)
  if (pathname === "/admin/create-referral") {
    if (!isAdmin) return redirectResp("/dashboard", [flashCookie("warning", "Access Denied!", isSecure)]);
    if (request.method === "POST") {
      const { fields } = await parseBody(request);
      const saldo = Math.max(0, Number(fields.set_saldo || 0));
      const days = Math.max(1, Number(fields.accExpire || 30));
      const accLevel = Math.min(3, Math.max(isOwner ? 1 : 3, Number(fields.accLevel || 3)));
      const refCode = randomToken(6);
      const now = nowSql();
      await dbRun(
        env.DB,
        "INSERT INTO `referral_code` (`code`,`Referral`,`level`,`set_saldo`,`used_by`,`created_by`,`created_at`,`updated_at`,`acc_expiration`) VALUES (?,?,?,?,?,?,?,?,?)",
        [hashPassword(refCode), refCode, accLevel, saldo, "", user.username, now, now, nowSql(days * 86400)]
      );
      return redirectResp("/admin/create-referral", [flashCookie("success", `Referral created: <code>${esc(refCode)}</code>`, isSecure)]);
    }
    const refs = await dbAll(env.DB, "SELECT * FROM `referral_code` ORDER BY `id_reff` DESC LIMIT 50");
    const rowsHtml = refs.map((r) => `<tr><td>#${r.id_reff}</td><td><code>${esc(r.Referral)}</code></td><td>${esc(levelName(r.level))}</td><td>$${r.set_saldo}</td><td>${esc(r.used_by || "Unused")}</td><td>${esc(r.acc_expiration || "")}</td></tr>`).join("");
    return finishHtml(renderLayout({
      title: "Referrals",
      brand,
      user,
      currentPath: pathname,
      flash,
      content: `
        <div class="row g-3">
          <div class="col-md-4"><div class="card"><div class="card-header">Create Referral</div><div class="card-body">
            <form method="POST" action="/admin/create-referral">
              <div class="mb-2"><label class="form-label">Initial Saldo ($)</label><input class="form-control" type="number" name="set_saldo" value="100" min="0"></div>
              <div class="mb-2"><label class="form-label">Account Days</label><select class="form-select" name="accExpire"><option value="1">1 Day</option><option value="7">7 Days</option><option value="30" selected>30 Days</option><option value="60">60 Days</option></select></div>
              <div class="mb-3"><label class="form-label">Level</label><select class="form-select" name="accLevel"><option value="3">Reseller</option>${isOwner ? `<option value="2">Admin</option>` : ""}</select></div>
              <button class="btn btn-light fw-bold w-100 rounded-pill" style="color:#4c1d95;">Generate Referral</button>
            </form>
          </div></div></div>
          <div class="col-md-8"><div class="card"><div class="card-header">Recent Referral Codes</div><div class="card-body table-responsive p-0">
            <table class="table table-sm mb-0"><thead><tr><th>ID</th><th>Code</th><th>Level</th><th>Saldo</th><th>Used By</th><th>Expires</th></tr></thead><tbody>${rowsHtml}</tbody></table>
          </div></div></div>
        </div>`,
    }));
  }

  // Manage Users
  if (pathname === "/admin/api/users") {
    if (!isAdmin) return jsonResp({ data: [] }, 403);
    const list = isOwner
      ? await dbAll(env.DB, "SELECT id_users AS id, username, fullname, saldo, level, status, uplink FROM `users` ORDER BY id_users DESC")
      : await dbAll(env.DB, "SELECT id_users AS id, username, fullname, saldo, level, status, uplink FROM `users` WHERE uplink=? ORDER BY id_users DESC", [user.username]);
    return jsonResp({ data: list.map((u) => ({ ...u, level: levelName(u.level) })) });
  }

  if (pathname === "/admin/manage-users") {
    if (!isOwner) return redirectResp("/dashboard", [flashCookie("warning", "Owner access only!", isSecure)]);
    const users = await dbAll(env.DB, "SELECT * FROM `users` ORDER BY id_users DESC");
    const rowsHtml = users.map((u) => `<tr>
      <td>${u.id_users}</td><td><strong>${esc(u.username)}</strong></td><td>${esc(u.fullname || "")}</td>
      <td>${esc(levelName(u.level))}</td><td>$${Number(u.saldo || 0)}</td>
      <td>${Number(u.status) === 1 ? '<span class="badge bg-success">Active</span>' : '<span class="badge bg-danger">Blocked</span>'}</td>
      <td><a href="/admin/user/${u.id_users}" class="btn btn-sm btn-outline-info">Edit</a></td>
    </tr>`).join("");
    return finishHtml(renderLayout({
      title: "Manage Users",
      brand,
      user,
      currentPath: pathname,
      flash,
      content: `<div class="card"><div class="card-header">Panel Users</div><div class="card-body table-responsive p-0">
        <table class="table table-hover mb-0"><thead><tr><th>ID</th><th>Username</th><th>Name</th><th>Role</th><th>Saldo</th><th>Status</th><th>Edit</th></tr></thead><tbody>${rowsHtml}</tbody></table>
      </div></div>`,
    }));
  }

  const userEditMatch = pathname.match(/^\/admin\/user\/(\d+)$/);
  if (userEditMatch) {
    if (!isOwner) return redirectResp("/dashboard", [flashCookie("warning", "Owner access only!", isSecure)]);
    const uid = Number(userEditMatch[1]);
    if (request.method === "POST") {
      const { fields } = await parseBody(request);
      await dbRun(
        env.DB,
        "UPDATE `users` SET `username`=?, `fullname`=?, `level`=?, `status`=?, `saldo`=?, `uplink`=?, `expiration_date`=?, `updated_at`=? WHERE `id_users`=?",
        [
          String(fields.username || "").trim(),
          String(fields.fullname || "").trim(),
          Number(fields.level || 3),
          Number(fields.status || 1),
          Math.max(0, Number(fields.saldo || 0)),
          String(fields.uplink || "Owner").trim(),
          String(fields.expiration || "").trim() || null,
          nowSql(),
          uid,
        ]
      );
      return redirectResp(`/admin/user/${uid}`, [flashCookie("success", "User updated!", isSecure)]);
    }
    const target = await dbOne(env.DB, "SELECT * FROM `users` WHERE `id_users` = ?", [uid]);
    if (!target) return redirectResp("/admin/manage-users", [flashCookie("danger", "User not found.", isSecure)]);
    return finishHtml(renderLayout({
      title: `Edit ${target.username}`,
      brand,
      user,
      currentPath: "/admin/manage-users",
      flash,
      content: `<div class="row justify-content-center"><div class="col-lg-6"><div class="card">
        <div class="card-header d-flex justify-content-between"><span>Edit User #${uid}</span><a href="/admin/manage-users" class="btn btn-sm btn-outline-light">Back</a></div>
        <div class="card-body"><form method="POST" action="/admin/user/${uid}">
          <div class="mb-2"><label class="form-label">Username</label><input class="form-control" name="username" value="${esc(target.username)}"></div>
          <div class="mb-2"><label class="form-label">Full Name</label><input class="form-control" name="fullname" value="${esc(target.fullname || "")}"></div>
          <div class="row g-2 mb-2">
            <div class="col-6"><label class="form-label">Role</label><select class="form-select" name="level"><option value="1" ${Number(target.level)===1?"selected":""}>Owner</option><option value="2" ${Number(target.level)===2?"selected":""}>Admin</option><option value="3" ${Number(target.level)===3?"selected":""}>Reseller</option></select></div>
            <div class="col-6"><label class="form-label">Status</label><select class="form-select" name="status"><option value="1" ${Number(target.status)===1?"selected":""}>Active</option><option value="0" ${Number(target.status)!==1?"selected":""}>Blocked</option></select></div>
          </div>
          <div class="row g-2 mb-2">
            <div class="col-6"><label class="form-label">Saldo</label><input class="form-control" type="number" name="saldo" value="${Number(target.saldo || 0)}"></div>
            <div class="col-6"><label class="form-label">Uplink</label><input class="form-control" name="uplink" value="${esc(target.uplink || "")}"></div>
          </div>
          <div class="mb-3"><label class="form-label">Expiration Date</label><input class="form-control" name="expiration" value="${esc(target.expiration_date || "")}"></div>
          <button class="btn btn-light fw-bold w-100 rounded-pill" style="color:#4c1d95;">Save User</button>
        </form></div>
      </div></div></div>`,
    }));
  }

  return null;
}
