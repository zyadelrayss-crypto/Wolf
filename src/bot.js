import { hmacSha256Hex, randomToken, timingSafeEq } from "./crypto.js";
import { clientIp, dbAll, dbOne, dbRun, jsonResp, nowSql, parseBody } from "./db.js";

const DEFAULT_BOT_SECRET = "ecb83ba36bee0efe9245fcc6d8eebe36bb0520a821b2ce8c";
const DEFAULT_MOD_SECRET = "zm_9f4a2e8c1d7b6053a9e4c21f8b7d306a94c51e28d7f0b3a6";
const WINS_REQUIRED = 5;
const KEY_DURATION_HOURS = 72;
const KEY_FEATURES_JSON = '{"ESP":"on","Item":"off","AIM":"off","SilentAim":"off","BulletTrack":"off","Floating":"off","Memory":"off","Setting":"off","Skin":"off","Tier":"basic"}';

function isBotAuthorized(request, env, fields = {}) {
  const expected = String(env.BOT_SECRET || DEFAULT_BOT_SECRET);
  const got = String(request.headers.get("X-Bot-Secret") || fields.bot_secret || "").trim();
  return got !== "" && timingSafeEq(got, expected);
}

async function getOrCreateBotUser(db, tgId, username = "", fullName = "") {
  let row = await dbOne(db, "SELECT * FROM `bot_users` WHERE `telegram_id`=? LIMIT 1", [tgId]);
  const now = nowSql();
  if (!row) {
    await dbRun(
      db,
      "INSERT INTO `bot_users` (`telegram_id`,`username`,`full_name`,`free_claimed`,`code_credits`,`wins_count`,`total_wins`,`total_codes_issued`,`current_key`,`created_at`,`updated_at`) VALUES (?,?,?,0,0,0,0,0,'',?,?)",
      [tgId, username.slice(0, 64), fullName.slice(0, 128), now, now]
    );
    row = await dbOne(db, "SELECT * FROM `bot_users` WHERE `telegram_id`=? LIMIT 1", [tgId]);
  } else if ((username && username !== row.username) || (fullName && fullName !== row.full_name)) {
    await dbRun(
      db,
      "UPDATE `bot_users` SET `username`=?, `full_name`=?, `updated_at`=? WHERE `telegram_id`=?",
      [username ? username.slice(0, 64) : row.username, fullName ? fullName.slice(0, 128) : row.full_name, now, tgId]
    );
  }
  return row;
}

async function keyMeta(db, keyStr) {
  if (!keyStr) return null;
  const k = await dbOne(db, "SELECT * FROM `keys_code` WHERE `user_key`=? LIMIT 1", [keyStr]);
  if (!k) return null;
  return {
    user_key: k.user_key,
    duration: Number(k.duration || 0),
    expired_date: k.expired_date || null,
    status: Number(k.status || 0),
    devices: k.devices || "",
  };
}

export async function handleBotApi(ctx, pathname) {
  const { request, env } = ctx;
  const { fields } = await parseBody(request);
  const url = new URL(request.url);
  const get = (k, def = "") => (fields[k] !== undefined ? String(fields[k]) : (url.searchParams.get(k) ?? def));

  // Public mod-ingest endpoints signed by MOD_INGEST_SECRET HMAC
  if (pathname === "/bot/register-match") {
    const verifyCode = String(get("verify_code")).toUpperCase().replace(/[^A-Z0-9-]/g, "").trim();
    const killsStr = String(get("kills")).trim();
    const tsStr = String(request.headers.get("X-Mod-Timestamp") || get("ts")).trim();
    const sigStr = String(request.headers.get("X-Mod-Signature") || get("sig")).toLowerCase().trim();
    if (!verifyCode || !/^\d{1,2}$/.test(killsStr)) return jsonResp({ ok: false, error: "invalid_payload" }, 400);
    const killsVal = parseInt(killsStr, 10);
    if (!/^\d{9,12}$/.test(tsStr)) return jsonResp({ ok: false, error: "invalid_timestamp" }, 401);
    const tsVal = parseInt(tsStr, 10);
    if (Math.abs(Math.floor(Date.now() / 1000) - tsVal) > 1800) return jsonResp({ ok: false, error: "expired_timestamp" }, 401);
    const expectedSig = await hmacSha256Hex(env.MOD_INGEST_SECRET || DEFAULT_MOD_SECRET, `${verifyCode}|${killsVal}|${tsVal}`);
    if (!timingSafeEq(sigStr, expectedSig)) return jsonResp({ ok: false, error: "invalid_signature" }, 403);

    const ip = clientIp(request);
    const now = nowSql();
    const existing = await dbOne(env.DB, "SELECT * FROM `bot_match_codes` WHERE `verify_code`=? LIMIT 1", [verifyCode]);
    if (existing) {
      if (Number(existing.used) !== 0) return jsonResp({ ok: false, error: "code_already_registered" }, 409);
      const bestKills = Math.max(Number(existing.kills || 0), killsVal);
      await dbRun(env.DB, "UPDATE `bot_match_codes` SET `kills`=?, `updated_at`=? WHERE `id`=?", [bestKills, now, existing.id]);
      return jsonResp({ ok: true, already_registered: true, verify_code: verifyCode, kills: bestKills });
    }
    await dbRun(
      env.DB,
      "INSERT INTO `bot_match_codes` (`verify_code`,`player_key`,`player_name`,`pubg_uid`,`player_rank`,`game_map`,`game_mode`,`kills`,`match_id`,`match_ts`,`image_path`,`fb_status`,`used`,`source_ip`,`created_at`,`updated_at`) VALUES (?,?,?,?,?,?,?,?,?,?,?,'none',0,?,?,?)",
      [verifyCode, get("player_key").slice(0, 64), get("player_name").slice(0, 128), get("pubg_uid").slice(0, 32), get("player_rank").slice(0, 64), get("game_map").slice(0, 64), get("game_mode").slice(0, 64), killsVal, get("match_id").slice(0, 64), get("match_ts").slice(0, 32), "", ip, now, now]
    );
    return jsonResp({ ok: true, verify_code: verifyCode, kills: killsVal, created_at: now });
  }

  if (pathname === "/bot/stage-feedback") {
    const verifyCode = String(get("verify_code")).toUpperCase().replace(/[^A-Z0-9-]/g, "").trim();
    const tsStr = String(request.headers.get("X-Mod-Timestamp") || get("ts")).trim();
    const sigStr = String(request.headers.get("X-Mod-Signature") || get("sig")).toLowerCase().trim();
    const expectedSig = await hmacSha256Hex(env.MOD_INGEST_SECRET || DEFAULT_MOD_SECRET, `${verifyCode}|feedback|${tsStr}`);
    const altSig = await hmacSha256Hex(env.MOD_INGEST_SECRET || DEFAULT_MOD_SECRET, `${verifyCode}|${get("kills", "0")}|${tsStr}`);
    if (!timingSafeEq(sigStr, expectedSig) && !timingSafeEq(sigStr, altSig) && !isBotAuthorized(request, env, fields)) {
      return jsonResp({ ok: false, error: "invalid_signature" }, 403);
    }
    const now = nowSql();
    await dbRun(
      env.DB,
      `INSERT INTO bot_match_codes (verify_code,player_key,player_name,game_map,game_mode,kills,fb_status,source_ip,created_at,updated_at)
       VALUES (?,?,?,?,?,?,'pending',?,?,?)
       ON CONFLICT(verify_code) DO UPDATE SET fb_status='pending', updated_at=excluded.updated_at`,
      [verifyCode, get("player_key"), get("player_name"), get("game_map"), get("game_mode"), Number(get("kills", 0)), clientIp(request), now, now]
    );
    return jsonResp({ ok: true, verify_code: verifyCode, fb_status: "pending" });
  }

  // Bot-authenticated endpoints
  if (!isBotAuthorized(request, env, fields)) {
    return jsonResp({ ok: false, error: "unauthorized" }, 403);
  }

  if (pathname === "/bot/status") {
    const tgId = Number(get("telegram_id", 0));
    if (tgId <= 0) return jsonResp({ ok: false, error: "invalid_telegram_id" });
    const u = await getOrCreateBotUser(env.DB, tgId, get("username"), get("full_name"));
    return jsonResp({
      ok: true,
      telegram_id: tgId,
      free_claimed: Number(u.free_claimed) === 1,
      code_credits: Number(u.code_credits || 0),
      available_codes: (Number(u.free_claimed) === 0 ? 1 : 0) + Number(u.code_credits || 0),
      wins_count: Number(u.wins_count || 0),
      wins_required: WINS_REQUIRED,
      total_wins: Number(u.total_wins || 0),
      current_key: u.current_key || "",
      key_meta: await keyMeta(env.DB, u.current_key),
    });
  }

  if (pathname === "/bot/get-code" || pathname === "/bot/claim-free") {
    const tgId = Number(get("telegram_id", 0));
    if (tgId <= 0) return jsonResp({ ok: false, error: "invalid_telegram_id" });
    const u = await getOrCreateBotUser(env.DB, tgId, get("username"), get("full_name"));
    const freeClaimed = Number(u.free_claimed) === 1;
    const credits = Math.max(0, Number(u.code_credits || 0));
    if (freeClaimed && credits <= 0) {
      return jsonResp({ ok: false, reason: "no_credits", free_claimed: true, code_credits: 0, available_codes: 0, wins_count: Number(u.wins_count || 0), wins_required: WINS_REQUIRED, current_key: u.current_key || "", key_meta: await keyMeta(env.DB, u.current_key) });
    }
    const isFree = !freeClaimed;
    const newCredits = isFree ? credits : credits - 1;
    const prefix = env.BOT_KEY_PREFIX || "WOLF BASIC-";
    const newKey = prefix + randomToken(8, "ABCDEFGHJKLMNPQRSTUVWXYZ23456789");
    const now = nowSql();
    await dbRun(env.DB, "INSERT INTO `keys_code` (`game`,`user_key`,`duration`,`max_devices`,`status`,`registrator`,`features`,`created_at`,`updated_at`) VALUES ('PUBG',?,?,1,1,'TG_BOT',?,?,?)", [newKey, KEY_DURATION_HOURS, KEY_FEATURES_JSON, now, now]);
    await dbRun(env.DB, "UPDATE `bot_users` SET `free_claimed`=1, `code_credits`=?, `total_codes_issued`=`total_codes_issued`+1, `current_key`=?, `key_created_at`=?, `updated_at`=? WHERE `telegram_id`=?", [newCredits, newKey, now, now, tgId]);
    await dbRun(env.DB, "INSERT INTO `bot_key_logs` (`telegram_id`,`user_key`,`is_free`,`created_at`) VALUES (?,?,?,?)", [tgId, newKey, isFree ? 1 : 0, now]);
    return jsonResp({ ok: true, is_free: isFree, key: newKey, duration_hours: KEY_DURATION_HOURS, free_claimed: true, code_credits: newCredits, available_codes: newCredits, wins_count: Number(u.wins_count || 0), wins_required: WINS_REQUIRED });
  }

  if (pathname === "/bot/submit-win") {
    const tgId = Number(get("telegram_id", 0));
    const vCode = String(get("verify_code")).toUpperCase().replace(/[^A-Z0-9-]/g, "").trim();
    const sha = String(get("sha256")).toLowerCase().trim();
    const dhash = String(get("dhash")).toLowerCase().trim();
    if (tgId <= 0 || !sha) return jsonResp({ ok: false, error: "invalid_payload" }, 400);
    const u = await getOrCreateBotUser(env.DB, tgId, get("username"), get("full_name"));
    const dup = await dbOne(env.DB, "SELECT id FROM `bot_win_images` WHERE `sha256`=? LIMIT 1", [sha]);
    if (dup) return jsonResp({ ok: false, reason: "duplicate_image" });
    if (vCode) {
      const mc = await dbOne(env.DB, "SELECT * FROM `bot_match_codes` WHERE `verify_code`=? LIMIT 1", [vCode]);
      if (!mc) return jsonResp({ ok: false, reason: "code_not_found" });
      if (Number(mc.used) !== 0) return jsonResp({ ok: false, reason: "code_already_used" });
      await dbRun(env.DB, "UPDATE `bot_match_codes` SET `used`=1, `used_by_tg_id`=?, `used_at`=?, `updated_at`=? WHERE `id`=?", [tgId, nowSql(), nowSql(), mc.id]);
    }
    const now = nowSql();
    await dbRun(
      env.DB,
      "INSERT INTO `bot_win_images` (`telegram_id`,`verify_code`,`player_name`,`pubg_uid`,`player_rank`,`game_map`,`game_mode`,`kills`,`match_id`,`match_ts`,`file_unique_id`,`tg_file_id`,`is_doc`,`admin_msg_id`,`sha256`,`dhash`,`created_at`) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [tgId, vCode, get("player_name"), get("pubg_uid"), get("player_rank"), get("game_map"), get("game_mode"), get("kills") ? Number(get("kills")) : null, get("match_id"), get("match_ts"), get("file_unique_id"), get("tg_file_id"), Number(get("is_doc", 0)), Number(get("admin_msg_id", 0)), sha, dhash, now]
    );
    let newWins = Number(u.wins_count || 0) + 1;
    let earned = false;
    let credits = Number(u.code_credits || 0);
    if (newWins >= WINS_REQUIRED) {
      newWins -= WINS_REQUIRED;
      credits += 1;
      earned = true;
    }
    await dbRun(env.DB, "UPDATE `bot_users` SET `wins_count`=?, `total_wins`=`total_wins`+1, `code_credits`=?, `updated_at`=? WHERE `telegram_id`=?", [newWins, credits, now, tgId]);
    return jsonResp({ ok: true, earned_credit: earned, wins_count: newWins, wins_required: WINS_REQUIRED, code_credits: credits, total_wins: Number(u.total_wins || 0) + 1 });
  }

  if (pathname === "/bot/admin-lookup") {
    const query = get("query").trim();
    const u = /^\d+$/.test(query)
      ? await dbOne(env.DB, "SELECT * FROM `bot_users` WHERE `telegram_id`=? LIMIT 1", [Number(query)])
      : await dbOne(env.DB, "SELECT * FROM `bot_users` WHERE `username`=? OR `current_key`=? LIMIT 1", [query.replace(/^@/, ""), query]);
    return jsonResp({ ok: Boolean(u), user: u || null });
  }

  if (pathname === "/bot/referral-award") {
    const inviter = Number(get("inviter_tg_id", 0));
    const invited = Number(get("invited_tg_id", 0));
    const pts = Math.max(1, Number(get("points", 5)));
    if (inviter <= 0 || invited <= 0 || inviter === invited) return jsonResp({ ok: false, error: "invalid_ids" }, 400);
    const exists = await dbOne(env.DB, "SELECT id FROM `bot_referrals` WHERE `invited_tg_id`=? LIMIT 1", [invited]);
    if (exists) return jsonResp({ ok: false, error: "already_referred" });
    await getOrCreateBotUser(env.DB, inviter);
    const now = nowSql();
    await dbRun(env.DB, "INSERT INTO `bot_referrals` (`inviter_tg_id`,`invited_tg_id`,`invited_name`,`invited_username`,`points_awarded`,`status`,`created_at`) VALUES (?,?,?,?,?,'active',?)", [inviter, invited, get("invited_name"), get("invited_username"), pts, now]);
    await dbRun(env.DB, "UPDATE `bot_users` SET `code_credits`=`code_credits`+1, `updated_at`=? WHERE `telegram_id`=?", [now, inviter]);
    return jsonResp({ ok: true, inviter_tg_id: inviter, invited_tg_id: invited });
  }

  if (pathname === "/bot/referral-revoke") {
    const invited = Number(get("invited_tg_id", 0));
    const ref = await dbOne(env.DB, "SELECT * FROM `bot_referrals` WHERE `invited_tg_id`=? AND `status`='active' LIMIT 1", [invited]);
    if (!ref) return jsonResp({ ok: false, error: "not_found" });
    await dbRun(env.DB, "UPDATE `bot_referrals` SET `status`='revoked', `revoked_at`=? WHERE `id`=?", [nowSql(), ref.id]);
    await dbRun(env.DB, "UPDATE `bot_users` SET `code_credits`=MAX(0,`code_credits`-1), `updated_at`=? WHERE `telegram_id`=?", [nowSql(), ref.inviter_tg_id]);
    return jsonResp({ ok: true, revoked: invited });
  }

  if (pathname === "/bot/referral-list") {
    const inviter = Number(get("inviter_tg_id", 0));
    const rows = await dbAll(env.DB, "SELECT * FROM `bot_referrals` WHERE `inviter_tg_id`=? ORDER BY id DESC LIMIT 50", [inviter]);
    return jsonResp({ ok: true, referrals: rows });
  }

  if (pathname === "/bot/due-feedback") {
    const rows = await dbAll(env.DB, "SELECT * FROM `bot_match_codes` WHERE `fb_status`='pending' ORDER BY id ASC LIMIT 20");
    return jsonResp({ ok: true, items: rows });
  }

  if (pathname === "/bot/mark-feedback-done") {
    const vCode = get("verify_code").trim();
    await dbRun(env.DB, "UPDATE `bot_match_codes` SET `fb_status`='done', `fb_posted_at`=?, `updated_at`=? WHERE `verify_code`=?", [nowSql(), nowSql(), vCode]);
    return jsonResp({ ok: true, verify_code: vCode });
  }

  return jsonResp({ ok: true, endpoint: pathname });
}
