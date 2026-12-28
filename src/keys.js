import { randomToken } from "./crypto.js";
import { dbAll, dbOne, dbRun, esc, flashCookie, htmlResp, jsonResp, nowSql, parseBody, parseCookies, readFlash, redirectResp, buildSetCookie } from "./db.js";
import { renderLayout } from "./layout.js";

const DURATIONS = {
  2: "2 Hours — $10/Device",
  5: "5 Hours — $20/Device",
  24: "1 Day — $80/Device",
  72: "3 Days — $150/Device",
  168: "7 Days — $250/Device",
  336: "14 Days — $350/Device",
  720: "30 Days — $500/Device",
};

const PRICES = { 2: 10, 5: 20, 24: 80, 72: 150, 168: 250, 336: 350, 720: 500 };

function fmtDuration(dur) {
  const d = Number(dur || 0);
  if (d === 1) return "1 Hour";
  if (d >= 2 && d < 24) return `${d} Hours`;
  if (d === 24) return "1 Day";
  if (d > 24) return `${Number((d / 24).toFixed(1))} Days`;
  return `${d} Hours`;
}

export async function handleKeys(ctx, pathname, user) {
  const { request, env } = ctx;
  const isSecure = new URL(request.url).protocol === "https:";
  const brand = env.SITE_BRAND || "WOLF PANEL";
  const isOwner = Number(user.level) === 1;
  const url = new URL(request.url);
  const cookies = parseCookies(request);
  const flash = readFlash(cookies);
  const clearFlash = cookies.wolf_flash ? [buildSetCookie("wolf_flash", "", 0, isSecure)] : [];

  // JSON DataTables API
  if (pathname === "/keys/api") {
    const sp = url.searchParams;
    let bodyFields = {};
    if (request.method === "POST") {
      ({ fields: bodyFields } = await parseBody(request));
    }
    const getParam = (k, def = "") => bodyFields[k] ?? sp.get(k) ?? def;
    const draw = Number(getParam("draw", 0)) || 0;
    const searchVal = String(getParam("search[value]", "") || "").trim();
    const start = Math.max(0, Number(getParam("start", 0)) || 0);
    const length = Math.min(200, Math.max(10, Number(getParam("length", 25)) || 25));
    const orderIdx = Number(getParam("order[0][column]", 0)) || 0;
    const orderDir = String(getParam("order[0][dir]", "desc")).toLowerCase() === "asc" ? "ASC" : "DESC";
    const orderCols = ["id_keys", "game", "user_key", "devices", "duration", "expired_date"];
    const orderCol = orderCols[orderIdx] || "id_keys";

    const scopeSql = isOwner ? "1=1" : "`registrator` = ?";
    const scopeArgs = isOwner ? [] : [user.username];
    const totRow = await dbOne(env.DB, `SELECT COUNT(*) AS cnt FROM \`keys_code\` WHERE ${scopeSql}`, scopeArgs);
    const recordsTotal = Number(totRow?.cnt || 0);

    let whereSql = scopeSql;
    const whereArgs = [...scopeArgs];
    if (searchVal) {
      const like = `%${searchVal}%`;
      whereSql += " AND (`user_key` LIKE ? OR `game` LIKE ? OR `devices` LIKE ? OR `registrator` LIKE ? OR CAST(`id_keys` AS TEXT) LIKE ?)";
      whereArgs.push(like, like, like, like, like);
    }
    const filtRow = await dbOne(env.DB, `SELECT COUNT(*) AS cnt FROM \`keys_code\` WHERE ${whereSql}`, whereArgs);
    const recordsFiltered = Number(filtRow?.cnt || 0);

    const rows = await dbAll(
      env.DB,
      `SELECT id_keys, game, user_key, duration, expired_date, max_devices, devices, status, registrator FROM \`keys_code\` WHERE ${whereSql} ORDER BY ${orderCol} ${orderDir} LIMIT ? OFFSET ?`,
      [...whereArgs, length, start]
    );

    const data = rows.map((r) => {
      const devs = String(r.devices || "").split(",").map((s) => s.trim()).filter(Boolean);
      return {
        id: String(r.id_keys),
        game: String(r.game || "PUBG"),
        user_key: String(r.user_key || ""),
        duration: fmtDuration(r.duration),
        expired: r.expired_date && !String(r.expired_date).startsWith("0000") ? String(r.expired_date) : "Not Started",
        max_devices: String(r.max_devices || 1),
        devices: devs.length,
        status: Number(r.status) === 1 ? "Active" : "Inactive",
        registrator: String(r.registrator || ""),
      };
    });
    return jsonResp({ draw, recordsTotal, recordsFiltered, data });
  }

  // Reset single key devices (AJAX)
  if (pathname === "/keys/reset") {
    const uk = String(url.searchParams.get("userkey") || "").trim();
    const doReset = url.searchParams.get("reset");
    const row = await dbOne(env.DB, "SELECT * FROM `keys_code` WHERE `user_key` = ? LIMIT 1", [uk]);
    if (!row) return jsonResp({ registered: false, keys: uk });
    const devs = String(row.devices || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (doReset && (isOwner || row.registrator === user.username)) {
      await dbRun(env.DB, "UPDATE `keys_code` SET `devices` = NULL, `updated_at` = ? WHERE `id_keys` = ?", [nowSql(), row.id_keys]);
      return jsonResp({ registered: true, keys: uk, reset: true, devices_total: 0, devices_max: Number(row.max_devices || 1) });
    }
    return jsonResp({ registered: true, keys: uk, devices_total: devs.length, devices_max: Number(row.max_devices || 1) });
  }

  if (pathname === "/keys/deleteExp") {
    if (!isOwner) return redirectResp("/keys", [flashCookie("danger", "Owner only!", isSecure)]);
    await dbRun(env.DB, "DELETE FROM `keys_code` WHERE `expired_date` IS NOT NULL AND `expired_date` != '' AND `expired_date` < ?", [nowSql()]);
    return redirectResp("/keys", [flashCookie("success", "Deleted expired keys.", isSecure)]);
  }

  if (pathname === "/keys/deleteUnused") {
    if (!isOwner) return redirectResp("/keys", [flashCookie("danger", "Owner only!", isSecure)]);
    await dbRun(env.DB, "DELETE FROM `keys_code` WHERE `expired_date` IS NULL OR `expired_date` = ''");
    return redirectResp("/keys", [flashCookie("success", "Deleted unused keys.", isSecure)]);
  }

  if (pathname === "/keys/resetAll") {
    if (!isOwner) return redirectResp("/keys", [flashCookie("danger", "Owner only!", isSecure)]);
    await dbRun(env.DB, "UPDATE `keys_code` SET `devices` = NULL, `updated_at` = ?", [nowSql()]);
    return redirectResp("/keys", [flashCookie("success", "Reset all device bindings.", isSecure)]);
  }

  if (pathname === "/keys/deleteOne") {
    const uk = String(url.searchParams.get("userkey") || "").trim();
    const row = await dbOne(env.DB, "SELECT * FROM `keys_code` WHERE `user_key` = ? LIMIT 1", [uk]);
    if (row && (isOwner || row.registrator === user.username)) {
      await dbRun(env.DB, "DELETE FROM `keys_code` WHERE `id_keys` = ?", [row.id_keys]);
      return redirectResp("/keys", [flashCookie("success", `Deleted key ${esc(uk)}.`, isSecure)]);
    }
    return redirectResp("/keys", [flashCookie("danger", "Key not found or access denied.", isSecure)]);
  }

  // Generate Keys
  if (pathname === "/keys/generate") {
    if (request.method === "POST") {
      const { fields } = await parseBody(request);
      const game = String(fields.game || "PUBG").trim();
      const maxDev = Math.max(1, Number(fields.max_devices || 1));
      const drtn = Number(fields.duration || 24);
      const customOn = fields.custominput === "custom";
      const cusLicense = String(fields.cuslicense || "").trim();
      const loopMap = { "1": 5, "2": 10, "3": 50, "4": 100, "5": 1 };
      const count = customOn ? 1 : (loopMap[String(fields.loopcount || "5")] || 1);

      const unitPrice = PRICES[drtn] || 10;
      const totalPrice = isOwner ? 0 : (unitPrice * maxDev * count);
      const newSaldo = Number(user.saldo || 0) - totalPrice;
      if (newSaldo < 0) {
        return redirectResp("/keys/generate", [flashCookie("warning", "Insufficient balance (saldo).", isSecure)]);
      }

      const planTier = String(fields.plan_tier || "pro").toLowerCase().trim();
      const vibBadge = fields.vib_badge === "on" ? "on" : "off";
      let featObj = { VibBadge: vibBadge };
      if (planTier === "basic") {
        featObj = { ESP: "on", Item: "off", AIM: "off", SilentAim: "off", BulletTrack: "off", Floating: "off", Memory: "off", Setting: "off", Skin: "off", VibBadge: vibBadge, Tier: "basic" };
      } else if (planTier === "plus") {
        featObj = { ESP: "on", Item: "off", AIM: "off", SilentAim: "off", BulletTrack: "off", Floating: "off", Memory: "off", Setting: "off", Skin: "on", VibBadge: vibBadge, Tier: "plus" };
      } else {
        featObj = { ESP: "on", Item: "off", AIM: "on", SilentAim: "off", BulletTrack: "off", Floating: "off", Memory: "on", Setting: "on", Skin: "on", VibBadge: vibBadge, Tier: "pro" };
      }
      const featJson = JSON.stringify(featObj);

      const generated = [];
      const now = nowSql();
      for (let i = 0; i < count; i++) {
        let lic = `${user.username}-${drtn}-${randomToken(5)}`;
        if (customOn) {
          if (cusLicense.length < 4 || cusLicense.length > 30) {
            return redirectResp("/keys/generate", [flashCookie("danger", "Custom key must be 4-30 characters.", isSecure)]);
          }
          const exists = await dbOne(env.DB, "SELECT id_keys FROM `keys_code` WHERE `user_key` = ? LIMIT 1", [cusLicense]);
          if (exists) {
            return redirectResp("/keys/generate", [flashCookie("danger", "Custom key already exists!", isSecure)]);
          }
          lic = cusLicense;
        }
        await dbRun(
          env.DB,
          "INSERT INTO `keys_code` (`game`,`user_key`,`duration`,`max_devices`,`status`,`registrator`,`features`,`created_at`,`updated_at`) VALUES (?,?,?,?,1,?,?,?,?)",
          [game, lic, drtn, maxDev, user.username, featJson, now, now]
        );
        generated.push(lic);
      }

      if (!isOwner && totalPrice > 0) {
        await dbRun(env.DB, "UPDATE `users` SET `saldo` = ?, `updated_at` = ? WHERE `id_users` = ?", [newSaldo, now, user.id_users]);
      }
      await dbRun(
        env.DB,
        "INSERT INTO `history` (`keys_id`,`user_do`,`info`,`created_at`,`updated_at`) VALUES (?,?,?,?,?)",
        [generated[0] || "", user.username, `${game}|${generated.length}x|${drtn}h|${maxDev}dev`, now, now]
      );

      const preview = generated.slice(0, 10).map((k) => `<code>${esc(k)}</code>`).join("<br>");
      return redirectResp("/keys/generate", [
        flashCookie("success", `Generated ${generated.length} key(s) successfully!<br>${preview}`, isSecure),
      ]);
    }

    const durOpts = Object.entries(DURATIONS).map(([h, lbl]) => `<option value="${h}">${esc(lbl)}</option>`).join("");
    const html = renderLayout({
      title: "Generate Keys",
      brand,
      user,
      currentPath: pathname,
      flash,
      content: `
      <div class="row justify-content-center">
        <div class="col-lg-8">
          <div class="card">
            <div class="card-header d-flex justify-content-between align-items-center">
              <span><i class="bi bi-plus-circle-fill me-2"></i>Generate WolF Keys</span>
              <span class="badge bg-warning text-dark">Saldo: $${Number(user.saldo || 0)}</span>
            </div>
            <div class="card-body">
              <form method="POST" action="/keys/generate">
                <div class="row g-3">
                  <div class="col-md-6">
                    <label class="form-label">Game</label>
                    <select name="game" class="form-select"><option value="PUBG">PUBG Mobile</option></select>
                  </div>
                  <div class="col-md-6">
                    <label class="form-label">Duration</label>
                    <select name="duration" class="form-select">${durOpts}</select>
                  </div>
                  <div class="col-md-4">
                    <label class="form-label">Max Devices</label>
                    <input type="number" name="max_devices" class="form-control" value="1" min="1" max="100" required>
                  </div>
                  <div class="col-md-4">
                    <label class="form-label">Quantity</label>
                    <select name="loopcount" class="form-select">
                      <option value="5">1 Key</option>
                      <option value="1">5 Keys</option>
                      <option value="2">10 Keys</option>
                      <option value="3">50 Keys</option>
                      <option value="4">100 Keys</option>
                    </select>
                  </div>
                  <div class="col-md-4">
                    <label class="form-label">Plan Tier</label>
                    <select name="plan_tier" class="form-select">
                      <option value="pro" selected>PRO (Full)</option>
                      <option value="plus">PLUS (ESP + Skins)</option>
                      <option value="basic">BASIC (ESP Only)</option>
                    </select>
                  </div>
                  <div class="col-md-6">
                    <div class="form-check mt-2">
                      <input class="form-check-input" type="checkbox" name="custominput" value="custom" id="customCheck">
                      <label class="form-check-label" for="customCheck">Custom Key Name</label>
                    </div>
                    <input type="text" name="cuslicense" class="form-control mt-2" placeholder="WOLF-CUSTOM-123">
                  </div>
                  <div class="col-md-6 d-flex align-items-center">
                    <div class="form-check mt-3">
                      <input class="form-check-input" type="checkbox" name="vib_badge" value="on" id="vibCheck" checked>
                      <label class="form-check-label" for="vibCheck">VIP Badge Overlay</label>
                    </div>
                  </div>
                </div>
                <button class="btn btn-light fw-bold w-100 mt-4 py-2 rounded-pill" style="color:#4c1d95;">Generate Key(s)</button>
              </form>
            </div>
          </div>
        </div>
      </div>`,
    });
    const headers = new Headers({ "Content-Type": "text/html; charset=utf-8" });
    for (const c of clearFlash) headers.append("Set-Cookie", c);
    return new Response(html, { status: 200, headers });
  }

  // Edit Key (GET /keys/:id or POST /keys/edit)
  if (pathname === "/keys/edit" && request.method === "POST") {
    const { fields } = await parseBody(request);
    const idKeys = Number(fields.id_keys || 0);
    const dKey = await dbOne(env.DB, "SELECT * FROM `keys_code` WHERE `id_keys` = ? LIMIT 1", [idKeys]);
    if (!dKey || (!isOwner && dKey.registrator !== user.username)) {
      return redirectResp("/keys", [flashCookie("danger", "Key not found or access denied.", isSecure)]);
    }
    const status = Number(fields.status) === 1 ? 1 : 0;
    if (isOwner) {
      const devicesClean = String(fields.devices || "").split(/\r?\n|,/).map((s) => s.replace(/[^A-Za-z0-9_-]/g, "").trim()).filter(Boolean).join(",");
      await dbRun(
        env.DB,
        "UPDATE `keys_code` SET `game`=?, `user_key`=?, `duration`=?, `max_devices`=?, `status`=?, `registrator`=?, `expired_date`=?, `devices`=?, `updated_at`=? WHERE `id_keys`=?",
        [
          String(fields.game || "PUBG"),
          String(fields.user_key || dKey.user_key).trim(),
          Math.max(1, Number(fields.duration || dKey.duration)),
          Math.max(1, Number(fields.max_devices || dKey.max_devices)),
          status,
          String(fields.registrator || dKey.registrator),
          fields.expired_date ? String(fields.expired_date).trim() : null,
          devicesClean || null,
          nowSql(),
          idKeys,
        ]
      );
    } else {
      await dbRun(env.DB, "UPDATE `keys_code` SET `status`=?, `updated_at`=? WHERE `id_keys`=?", [status, nowSql(), idKeys]);
    }
    return redirectResp(`/keys/${idKeys}`, [flashCookie("success", "Key updated successfully!", isSecure)]);
  }

  const editMatch = pathname.match(/^\/keys\/(\d+)$/);
  if (editMatch) {
    const id = Number(editMatch[1]);
    const k = await dbOne(env.DB, "SELECT * FROM `keys_code` WHERE `id_keys` = ? LIMIT 1", [id]);
    if (!k || (!isOwner && k.registrator !== user.username)) {
      return redirectResp("/keys", [flashCookie("danger", "Key not found or restricted.", isSecure)]);
    }
    const devText = String(k.devices || "").split(",").map((s) => s.trim()).filter(Boolean).join("\n");
    const html = renderLayout({
      title: `Edit Key #${id}`,
      brand,
      user,
      currentPath: "/keys",
      flash,
      content: `
      <div class="row justify-content-center"><div class="col-lg-7">
        <div class="card">
          <div class="card-header d-flex justify-content-between">
            <span>Edit Key #${id}</span>
            <a href="/keys" class="btn btn-sm btn-outline-light">Back</a>
          </div>
          <div class="card-body">
            <form method="POST" action="/keys/edit">
              <input type="hidden" name="id_keys" value="${id}">
              <div class="mb-3"><label class="form-label">User Key</label><input class="form-control" name="user_key" value="${esc(k.user_key)}" ${isOwner ? "" : "readonly"}></div>
              <div class="row g-3 mb-3">
                <div class="col-md-4"><label class="form-label">Game</label><input class="form-control" name="game" value="${esc(k.game)}" ${isOwner ? "" : "readonly"}></div>
                <div class="col-md-4"><label class="form-label">Duration (hours)</label><input class="form-control" type="number" name="duration" value="${Number(k.duration || 24)}" ${isOwner ? "" : "readonly"}></div>
                <div class="col-md-4"><label class="form-label">Max Devices</label><input class="form-control" type="number" name="max_devices" value="${Number(k.max_devices || 1)}" ${isOwner ? "" : "readonly"}></div>
              </div>
              <div class="row g-3 mb-3">
                <div class="col-md-6">
                  <label class="form-label">Status</label>
                  <select class="form-select" name="status">
                    <option value="1" ${Number(k.status) === 1 ? "selected" : ""}>Active (1)</option>
                    <option value="0" ${Number(k.status) !== 1 ? "selected" : ""}>Blocked (0)</option>
                  </select>
                </div>
                <div class="col-md-6"><label class="form-label">Expired Date</label><input class="form-control" name="expired_date" value="${esc(k.expired_date || "")}" placeholder="YYYY-MM-DD HH:MM:SS" ${isOwner ? "" : "readonly"}></div>
              </div>
              <div class="mb-3"><label class="form-label">Registrator</label><input class="form-control" name="registrator" value="${esc(k.registrator || "")}" ${isOwner ? "" : "readonly"}></div>
              <div class="mb-3"><label class="form-label">Devices (one per line)</label><textarea class="form-control" name="devices" rows="3" ${isOwner ? "" : "readonly"}>${esc(devText)}</textarea></div>
              <button class="btn btn-light fw-bold w-100 rounded-pill" style="color:#4c1d95;">Save Changes</button>
            </form>
          </div>
        </div>
      </div></div>`,
    });
    const headers = new Headers({ "Content-Type": "text/html; charset=utf-8" });
    for (const c of clearFlash) headers.append("Set-Cookie", c);
    return new Response(html, { status: 200, headers });
  }

  // Default: List Keys (/keys)
  const adminBtns = isOwner ? `
    <div class="btn-group btn-group-sm">
      <a href="/keys/deleteUnused" class="btn btn-outline-warning" onclick="return confirm('Delete all unused keys?')">Del Unused</a>
      <a href="/keys/deleteExp" class="btn btn-outline-danger" onclick="return confirm('Delete all expired keys?')">Del Expired</a>
      <a href="/keys/resetAll" class="btn btn-outline-info" onclick="return confirm('Reset devices on ALL keys?')">Reset All</a>
    </div>` : "";
  const html = renderLayout({
    title: "Keys",
    brand,
    user,
    currentPath: "/keys",
    flash,
    headExtra: `<link rel="stylesheet" href="https://cdn.datatables.net/1.13.8/css/dataTables.bootstrap5.min.css">`,
    scriptsExtra: `
      <script src="https://cdn.datatables.net/1.13.8/js/jquery.dataTables.min.js"></script>
      <script src="https://cdn.datatables.net/1.13.8/js/dataTables.bootstrap5.min.js"></script>
      <script>
        $(function(){
          var dt = $('#keysTable').DataTable({
            processing: true, serverSide: true, pageLength: 25,
            order: [[0,'desc']],
            ajax: { url: '/keys/api', type: 'POST' },
            columns: [
              { data: 'id' }, { data: 'game' },
              { data: 'user_key', render: function(d){ return '<code>'+$('<div>').text(d).html()+'</code>'; } },
              { data: null, render: function(r){ return r.devices + ' / ' + r.max_devices; } },
              { data: 'duration' }, { data: 'expired' },
              { data: 'status', render: function(d){ return d==='Active' ? '<span class="badge bg-success">Active</span>' : '<span class="badge bg-danger">Blocked</span>'; } },
              { data: null, orderable:false, render: function(r){
                return '<a href="/keys/'+r.id+'" class="btn btn-xs btn-sm btn-outline-info me-1"><i class="bi bi-pencil"></i></a>' +
                  '<button class="btn btn-sm btn-outline-warning me-1" onclick="resetDev(\\''+r.user_key+'\\')"><i class="bi bi-arrow-clockwise"></i></button>' +
                  '<a href="/keys/deleteOne?userkey='+encodeURIComponent(r.user_key)+'" class="btn btn-sm btn-outline-danger" onclick="return confirm(\\'Delete key?\\')"><i class="bi bi-trash"></i></a>';
              }}
            ]
          });
          window.resetDev = function(k){
            $.getJSON('/keys/reset?reset=1&userkey='+encodeURIComponent(k), function(res){
              if(res.reset){ Swal.fire('Done','Devices reset for '+k,'success'); dt.ajax.reload(null,false); }
            });
          };
        });
      </script>`,
    content: `
      <div class="card">
        <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <span><i class="bi bi-key-fill me-2"></i>Registered Keys</span>
          <div class="d-flex gap-2 align-items-center">
            ${adminBtns}
            <a href="/keys/generate" class="btn btn-sm btn-light fw-bold" style="color:#4c1d95;"><i class="bi bi-plus-lg"></i> New Key</a>
          </div>
        </div>
        <div class="card-body table-responsive">
          <table id="keysTable" class="table table-striped table-hover w-100">
            <thead><tr><th>#</th><th>Game</th><th>Key</th><th>Devices</th><th>Duration</th><th>Expired</th><th>Status</th><th>Action</th></tr></thead>
          </table>
        </div>
      </div>`,
  });
  const headers = new Headers({ "Content-Type": "text/html; charset=utf-8" });
  for (const c of clearFlash) headers.append("Set-Cookie", c);
  return new Response(html, { status: 200, headers });
}
