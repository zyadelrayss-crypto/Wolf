export const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id_users INTEGER PRIMARY KEY AUTOINCREMENT,
    fullname TEXT DEFAULT NULL,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL DEFAULT '',
    reset_link_token TEXT NOT NULL DEFAULT '',
    exp_date TEXT NOT NULL DEFAULT '',
    level INTEGER NOT NULL DEFAULT 3,
    saldo INTEGER DEFAULT 0,
    status INTEGER DEFAULT 1,
    uplink TEXT DEFAULT NULL,
    password TEXT NOT NULL,
    user_ip TEXT NOT NULL DEFAULT '',
    created_at TEXT DEFAULT NULL,
    updated_at TEXT DEFAULT NULL,
    expiration_date TEXT DEFAULT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS keys_code (
    id_keys INTEGER PRIMARY KEY AUTOINCREMENT,
    game TEXT NOT NULL DEFAULT 'PUBG',
    user_key TEXT DEFAULT NULL UNIQUE,
    duration INTEGER DEFAULT 24,
    expired_date TEXT DEFAULT NULL,
    max_devices INTEGER DEFAULT 1,
    devices TEXT DEFAULT NULL,
    status INTEGER DEFAULT 1,
    registrator TEXT DEFAULT NULL,
    features TEXT DEFAULT NULL,
    created_at TEXT DEFAULT NULL,
    updated_at TEXT DEFAULT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_keys_registrator ON keys_code (registrator)`,
  `CREATE INDEX IF NOT EXISTS idx_keys_user_key_game ON keys_code (user_key, game)`,
  `CREATE TABLE IF NOT EXISTS history (
    id_history INTEGER PRIMARY KEY AUTOINCREMENT,
    keys_id TEXT DEFAULT NULL,
    user_do TEXT DEFAULT NULL,
    info TEXT NOT NULL DEFAULT '',
    created_at TEXT DEFAULT NULL,
    updated_at TEXT DEFAULT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS referral_code (
    id_reff INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL DEFAULT '',
    Referral TEXT NOT NULL UNIQUE,
    level INTEGER NOT NULL DEFAULT 3,
    set_saldo INTEGER NOT NULL DEFAULT 0,
    used_by TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT 'Owner',
    created_at TEXT DEFAULT NULL,
    updated_at TEXT DEFAULT NULL,
    acc_expiration TEXT DEFAULT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS onoff (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    status TEXT NOT NULL DEFAULT 'off',
    myinput TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS modname (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    modname TEXT NOT NULL DEFAULT 'WOLF VIP'
  )`,
  `CREATE TABLE IF NOT EXISTS _ftext (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    _status TEXT NOT NULL DEFAULT 'Safe',
    _ftext TEXT NOT NULL DEFAULT 'WOLF SERVER :- 100% SAFE'
  )`,
  `CREATE TABLE IF NOT EXISTS Feature (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ESP TEXT NOT NULL DEFAULT 'on',
    Item TEXT NOT NULL DEFAULT 'on',
    SilentAim TEXT NOT NULL DEFAULT 'off',
    AIM TEXT NOT NULL DEFAULT 'on',
    BulletTrack TEXT NOT NULL DEFAULT 'off',
    Memory TEXT NOT NULL DEFAULT 'on',
    Floating TEXT NOT NULL DEFAULT 'on',
    Setting TEXT NOT NULL DEFAULT 'on',
    Skin TEXT NOT NULL DEFAULT 'on',
    Tier TEXT NOT NULL DEFAULT 'pro',
    VibBadge TEXT NOT NULL DEFAULT 'on'
  )`,
  `CREATE TABLE IF NOT EXISTS credit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL DEFAULT 'WolF'
  )`,
  `CREATE TABLE IF NOT EXISTS lib (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file TEXT NOT NULL DEFAULT '',
    file_type TEXT NOT NULL DEFAULT '',
    file_size TEXT NOT NULL DEFAULT '',
    time TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS launcher_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    edition TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL,
    stored_name TEXT NOT NULL DEFAULT '',
    file_size INTEGER NOT NULL DEFAULT 0,
    sha256 TEXT NOT NULL,
    version_code INTEGER NOT NULL DEFAULT 0,
    version_name TEXT NOT NULL DEFAULT '',
    external_url TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    UNIQUE (kind, edition)
  )`,
  `CREATE TABLE IF NOT EXISTS launcher_ui_config (
    id INTEGER PRIMARY KEY DEFAULT 1,
    app_title TEXT NOT NULL DEFAULT 'WOLF VIP',
    app_subtitle TEXT NOT NULL DEFAULT 'WOLF CONFIG',
    badge_text TEXT NOT NULL DEFAULT 'WOLF',
    app_version TEXT NOT NULL DEFAULT '4.7.2',
    launch_btn_text TEXT NOT NULL DEFAULT 'تشغيل',
    clean_btn_text TEXT NOT NULL DEFAULT 'إيقاف',
    setup_btn_text TEXT NOT NULL DEFAULT 'Install & Activate',
    accent_color TEXT NOT NULL DEFAULT '#D4AF37',
    notice_text TEXT DEFAULT '',
    maintenance INTEGER NOT NULL DEFAULT 0,
    maintenance_msg TEXT DEFAULT '',
    shizuku_auto_prompt INTEGER NOT NULL DEFAULT 1,
    edition_versions TEXT NOT NULL DEFAULT '{}',
    pak_loads_remote_lua INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS launcher_vault (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    target_filename TEXT NOT NULL,
    target_location TEXT NOT NULL DEFAULT 'paks',
    edition TEXT NOT NULL DEFAULT 'all',
    stored_name TEXT NOT NULL DEFAULT '',
    file_size INTEGER NOT NULL DEFAULT 0,
    sha256 TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    external_url TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_vault_slug_ed ON launcher_vault (slug, edition)`,
  `CREATE TABLE IF NOT EXISTS public_web_key_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan TEXT NOT NULL,
    user_key TEXT NOT NULL,
    duration_hours INTEGER NOT NULL DEFAULT 1,
    source_ip TEXT NOT NULL DEFAULT '',
    client_id TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pub_ip_created ON public_web_key_logs (source_ip, created_at)`,
  `CREATE TABLE IF NOT EXISTS public_support_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_code TEXT NOT NULL UNIQUE,
    telegram TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    image_path TEXT NOT NULL DEFAULT '',
    source_ip TEXT NOT NULL DEFAULT '',
    tg_sent INTEGER NOT NULL DEFAULT 0,
    tg_message_id INTEGER NOT NULL DEFAULT 0,
    tg_error TEXT NOT NULL DEFAULT '',
    email_sent INTEGER NOT NULL DEFAULT 0,
    admin_reply TEXT DEFAULT NULL,
    replied_at TEXT DEFAULT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS public_support_settings (
    setting_key TEXT PRIMARY KEY NOT NULL,
    setting_val TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS bot_users (
    telegram_id INTEGER PRIMARY KEY NOT NULL,
    username TEXT NOT NULL DEFAULT '',
    full_name TEXT NOT NULL DEFAULT '',
    free_claimed INTEGER NOT NULL DEFAULT 0,
    code_credits INTEGER NOT NULL DEFAULT 0,
    wins_count INTEGER NOT NULL DEFAULT 0,
    total_wins INTEGER NOT NULL DEFAULT 0,
    total_codes_issued INTEGER NOT NULL DEFAULT 0,
    current_key TEXT NOT NULL DEFAULT '',
    key_created_at TEXT DEFAULT NULL,
    created_at TEXT DEFAULT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS bot_win_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    telegram_id INTEGER NOT NULL,
    verify_code TEXT NOT NULL DEFAULT '',
    player_name TEXT NOT NULL DEFAULT '',
    pubg_uid TEXT NOT NULL DEFAULT '',
    player_rank TEXT NOT NULL DEFAULT '',
    game_map TEXT NOT NULL DEFAULT '',
    game_mode TEXT NOT NULL DEFAULT '',
    kills INTEGER DEFAULT NULL,
    match_id TEXT NOT NULL DEFAULT '',
    match_ts TEXT NOT NULL DEFAULT '',
    file_unique_id TEXT NOT NULL DEFAULT '',
    tg_file_id TEXT NOT NULL DEFAULT '',
    is_doc INTEGER NOT NULL DEFAULT 0,
    admin_msg_id INTEGER NOT NULL DEFAULT 0,
    sha256 TEXT NOT NULL UNIQUE,
    dhash TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS bot_key_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    telegram_id INTEGER NOT NULL,
    user_key TEXT NOT NULL,
    is_free INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS bot_settings (
    skey TEXT PRIMARY KEY NOT NULL,
    sval TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS bot_match_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    verify_code TEXT NOT NULL UNIQUE,
    player_key TEXT NOT NULL DEFAULT '',
    player_name TEXT NOT NULL DEFAULT '',
    pubg_uid TEXT NOT NULL DEFAULT '',
    player_rank TEXT NOT NULL DEFAULT '',
    game_map TEXT NOT NULL DEFAULT '',
    game_mode TEXT NOT NULL DEFAULT '',
    kills INTEGER NOT NULL DEFAULT 0,
    match_id TEXT NOT NULL DEFAULT '',
    match_ts TEXT NOT NULL DEFAULT '',
    image_path TEXT NOT NULL DEFAULT '',
    fb_status TEXT NOT NULL DEFAULT 'none',
    fb_posted_at TEXT DEFAULT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    used_by_tg_id INTEGER NOT NULL DEFAULT 0,
    used_submission_id INTEGER NOT NULL DEFAULT 0,
    used_at TEXT DEFAULT NULL,
    source_ip TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS bot_referrals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    inviter_tg_id INTEGER NOT NULL,
    invited_tg_id INTEGER NOT NULL UNIQUE,
    invited_name TEXT NOT NULL DEFAULT '',
    invited_username TEXT NOT NULL DEFAULT '',
    points_awarded INTEGER NOT NULL DEFAULT 5,
    credit_consumed_key TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    revoked_at TEXT DEFAULT NULL
  )`,
  `INSERT OR IGNORE INTO onoff (id, status, myinput) VALUES (1, 'off', '')`,
  `INSERT OR IGNORE INTO modname (id, modname) VALUES (1, 'WOLF VIP')`,
  `INSERT OR IGNORE INTO _ftext (id, _status, _ftext) VALUES (1, 'Safe', 'WOLF SERVER :- 100% SAFE')`,
  `INSERT OR IGNORE INTO Feature (id, ESP, Item, SilentAim, AIM, BulletTrack, Memory, Floating, Setting, Skin, Tier, VibBadge) VALUES (1, 'on', 'on', 'off', 'on', 'off', 'on', 'on', 'on', 'on', 'pro', 'on')`,
  `INSERT OR IGNORE INTO credit (id, name) VALUES (1, 'WolF')`,
  `INSERT OR IGNORE INTO launcher_ui_config (id, app_title, app_subtitle, badge_text, app_version, launch_btn_text, clean_btn_text, setup_btn_text, accent_color, notice_text, maintenance, maintenance_msg, shizuku_auto_prompt, edition_versions, pak_loads_remote_lua, updated_at) VALUES (1, 'WOLF VIP', 'WOLF CONFIG', 'WOLF', '4.7.2', 'تشغيل', 'إيقاف', 'Install & Activate', '#D4AF37', '', 0, '', 1, '{}', 0, datetime('now'))`,
];

let schemaReady = false;

export async function ensureSchema(db) {
  if (schemaReady) return;
  const check = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").first().catch(() => null);
  const checkBot = check ? await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='bot_referrals'").first().catch(() => null) : null;
  if (check && checkBot) {
    schemaReady = true;
    return;
  }
  if (typeof db.batch === "function") {
    await db.batch(SCHEMA_STATEMENTS.map((s) => db.prepare(s)));
  } else {
    for (const s of SCHEMA_STATEMENTS) {
      await db.prepare(s).run();
    }
  }
  schemaReady = true;
}
