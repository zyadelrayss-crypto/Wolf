# دليل تشغيل سيرفر **WolF** على **wolfconfig.com** (Cloudflare Pages + D1 + KV + Freehostia `/dl/`)

## 1) ما تم تجهيزه
- `e:\pybg\server\wolfconfig.com` : مشروع **Cloudflare Pages + Functions** كامل (لوحة الأكواد `WolF Panel`، `/connect`، `/keys`، `/Server`، `/admin/launcher`، `/launcher/manifest`، `/New` + `/public-key/*`، `/bot/*`، `/f/:sha/:name` CDN).
- `d1_wolfconfig_schema.sql` : جداول D1 نظيفة ببداية WolF + حسابات الإدارة الحالية.
- `d1_wolfconfig_migrated.sql` : نفس الجداول + كل الأكواد والمستخدمين وبوت التليجرام المنقولة من القاعدة السابقة (تم التحقق منها بالكامل على SQLite).
- `e:\pybg\server\wolfconfig-cdn-worker` : ووركر CDN اختياري لـ `cdn.wolfconfig.com` (مع أن الموقع الرئيسي `wolfconfig.com/f/...` يدعم KV CDN مباشرة).
- `e:\pybg\server\wolfconfig-freehostia-dl\dl` : ملفات تحويل `/dl/` لو حابب تربط فري هوستيا بالتحميل المباشر بدون استهلاك مساحته.

---

## 2) خطوات التفعيل على Cloudflare (مرة واحدة)
من داخل المجلد `e:\pybg\server\wolfconfig.com`:

```powershell
cd e:\pybg\server\wolfconfig.com
npm install
npx wrangler login
```

### أ) إنشاء قاعدة البيانات D1 ورفع الجداول
```powershell
npx wrangler d1 create wolfconfig-db
```
انسخ `database_id` وضعه في `wrangler.toml` مكان `REPLACE_WITH_YOUR_D1_DATABASE_ID`، ثم شغّل واحد من الاثنين:
- **قاعدة بالبيانات والأكواد السابقة (المستحسن):**
  ```powershell
  npx wrangler d1 execute wolfconfig-db --remote --file=d1_wolfconfig_migrated.sql
  ```
- **أو قاعدة نظيفة جديدة:**
  ```powershell
  npx wrangler d1 execute wolfconfig-db --remote --file=d1_wolfconfig_schema.sql
  ```

### ب) إنشاء مساحة تخزين الملفات KV
```powershell
npx wrangler kv namespace create WOLF_CDN_FILES
```
انسخ `id` وضعه في `wrangler.toml` مكان `REPLACE_WITH_YOUR_KV_NAMESPACE_ID` (ونفسه في `wolfconfig-cdn-worker\wrangler.toml` لو هترفع ووركر `cdn.wolfconfig.com`).

### ج) رفع Cloudflare Pages وربط الدومين `wolfconfig.com`
```powershell
npx wrangler pages project create wolfconfig --production-branch=main
npx wrangler pages deploy public --project-name=wolfconfig
```
بعدين من **Cloudflare Dashboard → Workers & Pages → wolfconfig**:
1. **Custom domains** → أضف `wolfconfig.com` و `www.wolfconfig.com`.
2. **Settings → Bindings** → اتأكد إن:
   - `DB` مربوطة بـ `wolfconfig-db` (D1)
   - `CDN_FILES` مربوطة بـ `WOLF_CDN_FILES` (KV)
3. **Settings → Variables & Secrets** → يفضّل تعيين أسرارك:
   - `SESSION_SECRET` (أي نص عشوائي طويل)
   - `CDN_ADMIN_TOKEN` (نفس التوكن اللي في `wolfconfig-cdn-worker` لو هتستعمله)
   - `BOT_SECRET` / `REPORT_BOT_TOKEN` (لو تستخدم بوت التقارير/تيليجرام)

---

## 3) رفع ملفات اللانشر (DEX + PAK 64/32 + Lua)
ادخل `https://wolfconfig.com/login` → القائمة الجانبية → **Launcher Files & CDN**:
- تقدر تختار مجلد `UPLOAD_READY` كله وتضغط **Sync Selected UPLOAD_READY Folder**، وهيترفع تلقائياً على Cloudflare KV ويتسجل في `wolfconfig.com/launcher/manifest`.
