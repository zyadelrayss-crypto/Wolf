import { md5 } from "./crypto.js";
import { dbOne, dbRun, htmlResp, jsonResp, nowSql, parseBody, parseSqlDateMs } from "./db.js";

const FEATURE_KEYS = ["ESP", "Item", "AIM", "SilentAim", "BulletTrack", "Floating", "Memory", "Setting", "Skin", "VibBadge"];

async function loadStaticCfg(env) {
  const [onoff, modname, ftext, feature] = await Promise.all([
    dbOne(env.DB, "SELECT * FROM `onoff` WHERE `id` = 1"),
    dbOne(env.DB, "SELECT * FROM `modname` WHERE `id` = 1"),
    dbOne(env.DB, "SELECT * FROM `_ftext` WHERE `id` = 1"),
    dbOne(env.DB, "SELECT * FROM `Feature` WHERE `id` = 1"),
  ]);
  const feat = {
    ESP: "on", Item: "on", AIM: "on", SilentAim: "off", BulletTrack: "off",
    Floating: "on", Memory: "on", Setting: "on", Skin: "on", VibBadge: "on", Tier: "pro",
    ...(feature || {}),
  };
  const tier = String(feat.Tier || "basic").toLowerCase().trim();
  feat.Tier = ["basic", "plus", "pro"].includes(tier) ? tier : "basic";
  return {
    onoff: onoff || { status: "off", myinput: "" },
    modname: modname || { modname: "WOLF VIP" },
    ftext: ftext || { _status: "Safe", _ftext: "WOLF SERVER :- 100% SAFE" },
    feature: feat,
  };
}

export async function handleConnect(ctx) {
  const { request, env } = ctx;
  const url = new URL(request.url);
  if (request.method !== "POST") {
    return htmlResp(`<!doctype html><html><body style="background:#160c2e;color:#f8fafc;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;">
      <div style="text-align:center"><h2>WOLF VIP API</h2><p>Endpoint active on wolfconfig.com/connect</p></div>
    </body></html>`);
  }

  const { fields } = await parseBody(request);
  const game = String(fields.game || url.searchParams.get("game") || "").trim();
  const uKey = String(fields.user_key || url.searchParams.get("user_key") || "").trim();
  const sDev = String(fields.serial || url.searchParams.get("serial") || "").trim();

  if (!/^[A-Za-z0-9_-]+$/.test(game) || uKey.length < 1 || uKey.length > 36 || !/^[A-Za-z0-9_-]+$/.test(sDev)) {
    return jsonResp({ status: false, reason: "Bad Parameter" });
  }

  const cfg = await loadStaticCfg(env);
  if (String(cfg.onoff.status || "").toLowerCase() === "on") {
    return jsonResp({ status: true, reason: cfg.onoff.myinput || "" });
  }

  const keyRow = await dbOne(
    env.DB,
    "SELECT * FROM `keys_code` WHERE `user_key` = ? AND `game` = ? LIMIT 1",
    [uKey, game]
  );
  if (!keyRow) {
    return jsonResp({ status: false, reason: "USER OR Games NOT Register" });
  }
  if (Number(keyRow.status) !== 1) {
    return jsonResp({ status: false, reason: "User Blocked" });
  }

  const duration = Number(keyRow.duration || 0);
  let expired = keyRow.expired_date ? String(keyRow.expired_date) : "";
  const nowStr = nowSql();

  if (!expired || expired.startsWith("0000-00-00")) {
    expired = nowSql(duration * 3600);
    await dbRun(env.DB, "UPDATE `keys_code` SET `expired_date` = ?, `updated_at` = ? WHERE `id_keys` = ?", [expired, nowStr, keyRow.id_keys]);
  } else {
    const expMs = parseSqlDateMs(expired);
    if (expMs !== null && expMs <= Date.now()) {
      return jsonResp({ status: false, reason: "Expired Key" });
    }
  }

  const maxDev = Number(keyRow.max_devices || 1);
  const rawDevs = String(keyRow.devices || "");
  const devList = rawDevs ? rawDevs.split(",").map((s) => s.trim()).filter(Boolean) : [];
  if (!devList.includes(sDev)) {
    if (devList.length >= maxDev) {
      return jsonResp({ status: false, reason: "MAX Devices ReachED" });
    }
    devList.push(sDev);
    await dbRun(
      env.DB,
      "UPDATE `keys_code` SET `devices` = ?, `updated_at` = ? WHERE `id_keys` = ?",
      [devList.join(","), nowStr, keyRow.id_keys]
    );
  }

  const modFeat = { ...cfg.feature };
  let tierVal = modFeat.Tier;
  if (keyRow.features) {
    try {
      const kf = JSON.parse(String(keyRow.features));
      if (kf && typeof kf === "object") {
        for (const fk of FEATURE_KEYS) {
          if (kf[fk] !== undefined) {
            modFeat[fk] = kf[fk] === "on" ? "on" : "off";
          }
        }
        if (kf.Tier) {
          const kt = String(kf.Tier).toLowerCase().trim();
          if (["basic", "plus", "pro"].includes(kt)) tierVal = kt;
        }
      }
    } catch {}
  }

  const staticWords = env.KEY_STATIC_SECRET || "Vm8Lk7Uj2JmsjCPVPVjrLa7zgfx3uz9E";
  const real = `${game}-${uKey}-${sDev}-${staticWords}`;
  const rng = Math.floor(Date.now() / 1000);

  return jsonResp({
    status: true,
    data: {
      real,
      token: md5(real),
      modname: cfg.modname.modname || "WOLF VIP",
      mod_status: cfg.ftext._status || "Safe",
      credit: cfg.ftext._ftext || "",
      ESP: modFeat.ESP || "on",
      Item: modFeat.Item || "off",
      AIM: modFeat.AIM || "on",
      SilentAim: modFeat.SilentAim || "off",
      BulletTrack: modFeat.BulletTrack || "off",
      Floating: modFeat.Floating || "off",
      Memory: modFeat.Memory || "off",
      Setting: modFeat.Setting || "off",
      Skin: modFeat.Skin || "on",
      VibBadge: modFeat.VibBadge || "on",
      Tier: tierVal,
      expired_date: expired,
      EXP: expired,
      exdate: expired,
      device: maxDev,
      rng,
    },
  });
}
