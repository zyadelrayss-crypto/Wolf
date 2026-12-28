-- ============================================================================
-- WolF Panel (wolfconfig.com) - Cloudflare D1 (SQLite) Complete Schema
-- Clean fresh install with WolF defaults
-- ============================================================================

DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id_users` INTEGER PRIMARY KEY AUTOINCREMENT,
  `fullname` TEXT DEFAULT NULL,
  `username` TEXT NOT NULL UNIQUE,
  `email` TEXT NOT NULL DEFAULT '',
  `reset_link_token` TEXT NOT NULL DEFAULT '',
  `exp_date` TEXT NOT NULL DEFAULT '',
  `level` INTEGER NOT NULL DEFAULT 3,
  `saldo` INTEGER DEFAULT 0,
  `status` INTEGER DEFAULT 1,
  `uplink` TEXT DEFAULT NULL,
  `password` TEXT NOT NULL,
  `user_ip` TEXT NOT NULL DEFAULT '',
  `created_at` TEXT DEFAULT NULL,
  `updated_at` TEXT DEFAULT NULL,
  `expiration_date` TEXT DEFAULT NULL
);

DROP TABLE IF EXISTS `keys_code`;
CREATE TABLE `keys_code` (
  `id_keys` INTEGER PRIMARY KEY AUTOINCREMENT,
  `game` TEXT NOT NULL DEFAULT 'PUBG',
  `user_key` TEXT DEFAULT NULL UNIQUE,
  `duration` INTEGER DEFAULT 24,
  `expired_date` TEXT DEFAULT NULL,
  `max_devices` INTEGER DEFAULT 1,
  `devices` TEXT DEFAULT NULL,
  `status` INTEGER DEFAULT 1,
  `registrator` TEXT DEFAULT NULL,
  `features` TEXT DEFAULT NULL,
  `created_at` TEXT DEFAULT NULL,
  `updated_at` TEXT DEFAULT NULL
);
CREATE INDEX `idx_keys_registrator` ON `keys_code` (`registrator`);
CREATE INDEX `idx_keys_user_key_game` ON `keys_code` (`user_key`, `game`);

DROP TABLE IF EXISTS `history`;
CREATE TABLE `history` (
  `id_history` INTEGER PRIMARY KEY AUTOINCREMENT,
  `keys_id` TEXT DEFAULT NULL,
  `user_do` TEXT DEFAULT NULL,
  `info` TEXT NOT NULL DEFAULT '',
  `created_at` TEXT DEFAULT NULL,
  `updated_at` TEXT DEFAULT NULL
);

DROP TABLE IF EXISTS `referral_code`;
CREATE TABLE `referral_code` (
  `id_reff` INTEGER PRIMARY KEY AUTOINCREMENT,
  `code` TEXT NOT NULL DEFAULT '',
  `Referral` TEXT NOT NULL UNIQUE,
  `level` INTEGER NOT NULL DEFAULT 3,
  `set_saldo` INTEGER NOT NULL DEFAULT 0,
  `used_by` TEXT NOT NULL DEFAULT '',
  `created_by` TEXT NOT NULL DEFAULT 'Owner',
  `created_at` TEXT DEFAULT NULL,
  `updated_at` TEXT DEFAULT NULL,
  `acc_expiration` TEXT DEFAULT NULL
);

DROP TABLE IF EXISTS `onoff`;
CREATE TABLE `onoff` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `status` TEXT NOT NULL DEFAULT 'off',
  `myinput` TEXT NOT NULL DEFAULT ''
);

DROP TABLE IF EXISTS `modname`;
CREATE TABLE `modname` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `modname` TEXT NOT NULL DEFAULT 'WOLF VIP'
);

DROP TABLE IF EXISTS `_ftext`;
CREATE TABLE `_ftext` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `_status` TEXT NOT NULL DEFAULT 'Safe',
  `_ftext` TEXT NOT NULL DEFAULT 'WOLF SERVER - 100% SAFE'
);

DROP TABLE IF EXISTS `Feature`;
CREATE TABLE `Feature` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `ESP` TEXT NOT NULL DEFAULT 'on',
  `Item` TEXT NOT NULL DEFAULT 'on',
  `SilentAim` TEXT NOT NULL DEFAULT 'off',
  `AIM` TEXT NOT NULL DEFAULT 'on',
  `BulletTrack` TEXT NOT NULL DEFAULT 'off',
  `Memory` TEXT NOT NULL DEFAULT 'on',
  `Floating` TEXT NOT NULL DEFAULT 'on',
  `Setting` TEXT NOT NULL DEFAULT 'on',
  `Skin` TEXT NOT NULL DEFAULT 'on',
  `Tier` TEXT NOT NULL DEFAULT 'pro',
  `VibBadge` TEXT NOT NULL DEFAULT 'on'
);

DROP TABLE IF EXISTS `credit`;
CREATE TABLE `credit` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `name` TEXT NOT NULL DEFAULT 'WolF'
);

DROP TABLE IF EXISTS `lib`;
CREATE TABLE `lib` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `file` TEXT NOT NULL DEFAULT '',
  `file_type` TEXT NOT NULL DEFAULT '',
  `file_size` TEXT NOT NULL DEFAULT '',
  `time` TEXT NOT NULL DEFAULT ''
);

DROP TABLE IF EXISTS `launcher_files`;
CREATE TABLE `launcher_files` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `kind` TEXT NOT NULL,
  `edition` TEXT NOT NULL DEFAULT '',
  `file_name` TEXT NOT NULL,
  `stored_name` TEXT NOT NULL DEFAULT '',
  `file_size` INTEGER NOT NULL DEFAULT 0,
  `sha256` TEXT NOT NULL,
  `version_code` INTEGER NOT NULL DEFAULT 0,
  `version_name` TEXT NOT NULL DEFAULT '',
  `external_url` TEXT NOT NULL DEFAULT '',
  `updated_at` TEXT NOT NULL,
  UNIQUE (`kind`, `edition`)
);

DROP TABLE IF EXISTS `launcher_ui_config`;
CREATE TABLE `launcher_ui_config` (
  `id` INTEGER PRIMARY KEY DEFAULT 1,
  `app_title` TEXT NOT NULL DEFAULT 'WOLF VIP LAUNCHER',
  `app_subtitle` TEXT NOT NULL DEFAULT 'Shizuku Loader • PUBG Mobile 4.7',
  `badge_text` TEXT NOT NULL DEFAULT 'WOLF VIP',
  `app_version` TEXT NOT NULL DEFAULT 'V9.4',
  `launch_btn_text` TEXT NOT NULL DEFAULT 'تفعيل الملفات وتشغيل PUBG',
  `clean_btn_text` TEXT NOT NULL DEFAULT 'تنظيف وإرجاع اللعبة رسمي',
  `accent_color` TEXT NOT NULL DEFAULT '#A78BFA',
  `notice_text` TEXT DEFAULT '',
  `maintenance` INTEGER NOT NULL DEFAULT 0,
  `maintenance_msg` TEXT DEFAULT '',
  `pak_loads_remote_lua` INTEGER NOT NULL DEFAULT 1,
  `updated_at` TEXT NOT NULL
);

DROP TABLE IF EXISTS `launcher_vault`;
CREATE TABLE `launcher_vault` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `slug` TEXT NOT NULL,
  `title` TEXT NOT NULL,
  `description` TEXT NOT NULL DEFAULT '',
  `target_filename` TEXT NOT NULL,
  `target_location` TEXT NOT NULL DEFAULT 'paks',
  `edition` TEXT NOT NULL DEFAULT 'all',
  `stored_name` TEXT NOT NULL DEFAULT '',
  `file_size` INTEGER NOT NULL DEFAULT 0,
  `sha256` TEXT NOT NULL,
  `version` INTEGER NOT NULL DEFAULT 1,
  `is_active` INTEGER NOT NULL DEFAULT 1,
  `sort_order` INTEGER NOT NULL DEFAULT 0,
  `external_url` TEXT NOT NULL DEFAULT '',
  `updated_at` TEXT NOT NULL
);
CREATE INDEX `idx_vault_slug_ed` ON `launcher_vault` (`slug`, `edition`);

DROP TABLE IF EXISTS `public_web_key_logs`;
CREATE TABLE `public_web_key_logs` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `plan` TEXT NOT NULL,
  `user_key` TEXT NOT NULL,
  `duration_hours` INTEGER NOT NULL DEFAULT 1,
  `source_ip` TEXT NOT NULL DEFAULT '',
  `client_id` TEXT NOT NULL DEFAULT '',
  `user_agent` TEXT NOT NULL DEFAULT '',
  `created_at` TEXT NOT NULL
);
CREATE INDEX `idx_pub_ip_created` ON `public_web_key_logs` (`source_ip`, `created_at`);

DROP TABLE IF EXISTS `public_support_reports`;
CREATE TABLE `public_support_reports` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `ticket_code` TEXT NOT NULL UNIQUE,
  `telegram` TEXT NOT NULL DEFAULT '',
  `phone` TEXT NOT NULL DEFAULT '',
  `email` TEXT NOT NULL DEFAULT '',
  `description` TEXT NOT NULL DEFAULT '',
  `image_path` TEXT NOT NULL DEFAULT '',
  `source_ip` TEXT NOT NULL DEFAULT '',
  `tg_sent` INTEGER NOT NULL DEFAULT 0,
  `tg_message_id` INTEGER NOT NULL DEFAULT 0,
  `tg_error` TEXT NOT NULL DEFAULT '',
  `email_sent` INTEGER NOT NULL DEFAULT 0,
  `admin_reply` TEXT DEFAULT NULL,
  `replied_at` TEXT DEFAULT NULL,
  `created_at` TEXT NOT NULL
);

DROP TABLE IF EXISTS `public_support_settings`;
CREATE TABLE `public_support_settings` (
  `setting_key` TEXT PRIMARY KEY NOT NULL,
  `setting_val` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL
);

DROP TABLE IF EXISTS `bot_users`;
CREATE TABLE `bot_users` (
  `telegram_id` INTEGER PRIMARY KEY NOT NULL,
  `username` TEXT NOT NULL DEFAULT '',
  `full_name` TEXT NOT NULL DEFAULT '',
  `free_claimed` INTEGER NOT NULL DEFAULT 0,
  `code_credits` INTEGER NOT NULL DEFAULT 0,
  `wins_count` INTEGER NOT NULL DEFAULT 0,
  `total_wins` INTEGER NOT NULL DEFAULT 0,
  `total_codes_issued` INTEGER NOT NULL DEFAULT 0,
  `current_key` TEXT NOT NULL DEFAULT '',
  `key_created_at` TEXT DEFAULT NULL,
  `created_at` TEXT DEFAULT NULL,
  `updated_at` TEXT NOT NULL
);

DROP TABLE IF EXISTS `bot_win_images`;
CREATE TABLE `bot_win_images` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `telegram_id` INTEGER NOT NULL,
  `verify_code` TEXT NOT NULL DEFAULT '',
  `player_name` TEXT NOT NULL DEFAULT '',
  `pubg_uid` TEXT NOT NULL DEFAULT '',
  `player_rank` TEXT NOT NULL DEFAULT '',
  `game_map` TEXT NOT NULL DEFAULT '',
  `game_mode` TEXT NOT NULL DEFAULT '',
  `kills` INTEGER DEFAULT NULL,
  `match_id` TEXT NOT NULL DEFAULT '',
  `match_ts` TEXT NOT NULL DEFAULT '',
  `file_unique_id` TEXT NOT NULL DEFAULT '',
  `tg_file_id` TEXT NOT NULL DEFAULT '',
  `is_doc` INTEGER NOT NULL DEFAULT 0,
  `admin_msg_id` INTEGER NOT NULL DEFAULT 0,
  `sha256` TEXT NOT NULL UNIQUE,
  `dhash` TEXT NOT NULL DEFAULT '',
  `created_at` TEXT NOT NULL
);

DROP TABLE IF EXISTS `bot_key_logs`;
CREATE TABLE `bot_key_logs` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `telegram_id` INTEGER NOT NULL,
  `user_key` TEXT NOT NULL,
  `is_free` INTEGER NOT NULL DEFAULT 0,
  `created_at` TEXT NOT NULL
);

DROP TABLE IF EXISTS `bot_settings`;
CREATE TABLE `bot_settings` (
  `skey` TEXT PRIMARY KEY NOT NULL,
  `sval` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL
);

DROP TABLE IF EXISTS `bot_match_codes`;
CREATE TABLE `bot_match_codes` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `verify_code` TEXT NOT NULL UNIQUE,
  `player_key` TEXT NOT NULL DEFAULT '',
  `player_name` TEXT NOT NULL DEFAULT '',
  `pubg_uid` TEXT NOT NULL DEFAULT '',
  `player_rank` TEXT NOT NULL DEFAULT '',
  `game_map` TEXT NOT NULL DEFAULT '',
  `game_mode` TEXT NOT NULL DEFAULT '',
  `kills` INTEGER NOT NULL DEFAULT 0,
  `match_id` TEXT NOT NULL DEFAULT '',
  `match_ts` TEXT NOT NULL DEFAULT '',
  `image_path` TEXT NOT NULL DEFAULT '',
  `fb_status` TEXT NOT NULL DEFAULT 'none',
  `fb_posted_at` TEXT DEFAULT NULL,
  `used` INTEGER NOT NULL DEFAULT 0,
  `used_by_tg_id` INTEGER NOT NULL DEFAULT 0,
  `used_submission_id` INTEGER NOT NULL DEFAULT 0,
  `used_at` TEXT DEFAULT NULL,
  `source_ip` TEXT NOT NULL DEFAULT '',
  `created_at` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL
);

DROP TABLE IF EXISTS `bot_referrals`;
CREATE TABLE `bot_referrals` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `inviter_tg_id` INTEGER NOT NULL,
  `invited_tg_id` INTEGER NOT NULL UNIQUE,
  `invited_name` TEXT NOT NULL DEFAULT '',
  `invited_username` TEXT NOT NULL DEFAULT '',
  `points_awarded` INTEGER NOT NULL DEFAULT 5,
  `credit_consumed_key` TEXT NOT NULL DEFAULT '',
  `status` TEXT NOT NULL DEFAULT 'active',
  `created_at` TEXT NOT NULL,
  `revoked_at` TEXT DEFAULT NULL
);

-- Default WolF Seed Data
INSERT INTO `onoff` (`id`, `status`, `myinput`) VALUES (1, 'off', '');
INSERT INTO `modname` (`id`, `modname`) VALUES (1, 'WOLF VIP');
INSERT INTO `_ftext` (`id`, `_status`, `_ftext`) VALUES (1, 'Safe', 'WOLF SERVER :- 100% SAFE');
INSERT INTO `Feature` (`id`, `ESP`, `Item`, `SilentAim`, `AIM`, `BulletTrack`, `Memory`, `Floating`, `Setting`, `Skin`, `Tier`, `VibBadge`)
VALUES (1, 'on', 'on', 'off', 'on', 'off', 'on', 'on', 'on', 'on', 'pro', 'on');
INSERT INTO `credit` (`id`, `name`) VALUES (1, 'WolF');
INSERT INTO `launcher_ui_config` (
  `id`, `app_title`, `app_subtitle`, `badge_text`, `app_version`,
  `launch_btn_text`, `clean_btn_text`, `accent_color`, `notice_text`,
  `maintenance`, `maintenance_msg`, `pak_loads_remote_lua`, `updated_at`
) VALUES (
  1, 'WOLF VIP LAUNCHER', 'Shizuku Loader • PUBG Mobile 4.7', 'WOLF', 'V9.4',
  'تفعيل الملفات وتشغيل PUBG', 'تنظيف وإرجاع اللعبة رسمي', '#A78BFA', '',
  0, '', 1, datetime('now')
);

-- Existing admin/reseller accounts
INSERT OR IGNORE INTO `users` (`id_users`, `fullname`, `username`, `email`, `reset_link_token`, `exp_date`, `level`, `saldo`, `status`, `uplink`, `password`, `user_ip`, `created_at`, `updated_at`, `expiration_date`) VALUES
(1, 'Admin Mr ZE', 'AdminMrZE', 'support@t35m.com', 'a886a84c38036225b4bcabfd81e7d1f0582', '2023-07-23 01:22:54', 1, 2147228724, 1, 'admin', '$2y$08$bkzwSJ47amBBzahibVavxOIqKOh0ua7dZyJxHcb5mkJpulGqYwJdy', '42.109.149.*', '2022-06-22 22:15:21', '2026-12-25 06:14:59', '2050-01-01 00:00:00'),
(2, 'zead', 'RRXc', '', '', '', 2, 9999499, 1, 'AdminMrZE', '$2y$08$f1ZWFvwvkGiPZ6yHspCWHubv6Xoozfc2YdzJZrRwt6Kz.u9TuT9aK', '156.197.135.66', '2026-11-24 06:48:11', '2026-11-25 07:07:33', '2029-01-23 06:47:30'),
(3, 'zead1213', 'zezo111122', '', '', '', 3, 5, 1, 'AdminMrZE', '$2y$08$UC3gGOT6/90Rs7SH.ByX9uQF/VOsPhbz.4Y.O36N1UnA/ad/riefq', '156.197.135.66', '2026-11-24 07:11:17', '2026-11-24 07:11:17', '2026-12-09 07:10:43');
