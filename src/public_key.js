import { hmacSha256Hex, randomToken } from "./crypto.js";
import { clientIp, dbOne, dbRun, esc, htmlResp, jsonResp, nowSql, parseBody } from "./db.js";
import { renderLayout } from "./layout.js";

const RATE_MAX_KEYS = 6;
const REPORT_RATE_MAX = 10;
const PLANS = {
  "1h": { hours: 1, titleAr: "مفتاح مجاني — ساعة واحدة", title: "Free 1 Hour Key" },
  "3h": { hours: 3, titleAr: "مفتاح مجاني — 3 ساعات", title: "Free 3 Hours Key" },
};
const FREE_FEATURES = '{"ESP":"on","Item":"off","AIM":"on","SilentAim":"off","BulletTrack":"off","Floating":"off","Memory":"on","Setting":"on","Skin":"on","Tier":"pro"}';

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept, X-Requested-With",
    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
  };
}

async function issueKeyForPlan(env, request, planKey, clientId = "") {
  const plan = PLANS[planKey];
  if (!plan) return { ok: false, code: 400, error: "invalid_plan", message: "الباقة المطلوبة غير صالحة." };

  const ip = clientIp(request);
  const cutoff = nowSql(-3600);
  const rec = await dbOne(env.DB, "SELECT COUNT(*) AS cnt FROM `public_web_key_logs` WHERE `source_ip`=? AND `created_at`>=?", [ip, cutoff]);
  if (Number(rec?.cnt || 0) >= RATE_MAX_KEYS) {
    return { ok: false, code: 429, error: "rate_limited", message: "تم استهلاك الحد الأقصى للمفاتيح المجانية في هذه الساعة. حاول لاحقاً." };
  }

  const prefix = planKey === "3h" ? (env.FREE_KEY_3H_PREFIX || "WOLF-3H-") : (env.FREE_KEY_1H_PREFIX || "WOLF-1H-");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let issuedKey = "";
  const now = nowSql();

  for (let i = 0; i < 20; i++) {
    const candidate = prefix + randomToken(6, alphabet);
    const exists = await dbOne(env.DB, "SELECT id_keys FROM `keys_code` WHERE `user_key`=? LIMIT 1", [candidate]);
    if (!exists) {
      await dbRun(
        env.DB,
        "INSERT INTO `keys_code` (`game`,`user_key`,`duration`,`max_devices`,`status`,`registrator`,`features`,`created_at`,`updated_at`) VALUES ('PUBG',?,?,1,1,'WEB_FREE',?,?,?)",
        [candidate, plan.hours, FREE_FEATURES, now, now]
      );
      issuedKey = candidate;
      break;
    }
  }
  if (!issuedKey) return { ok: false, code: 500, error: "generation_failed", message: "تعذر إنشاء المفتاح الآن." };

  const ua = String(request.headers.get("User-Agent") || "").slice(0, 255);
  await dbRun(
    env.DB,
    "INSERT INTO `public_web_key_logs` (`plan`,`user_key`,`duration_hours`,`source_ip`,`client_id`,`user_agent`,`created_at`) VALUES (?,?,?,?,?,?,?)",
    [planKey, issuedKey, plan.hours, ip, String(clientId || "").slice(0, 64), ua, now]
  );

  return {
    ok: true,
    code: 200,
    plan: planKey,
    key: issuedKey,
    duration_hours: plan.hours,
    max_devices: 1,
    tier: "PRO",
    badge_tier: "pro",
    title: plan.title,
    title_ar: plan.titleAr,
    features: ["ESP", "Aimbot", "All Skins", "Memory Features", "Graphics Settings", "PRO Badge"],
  };
}

export async function handlePublicKey(ctx, pathname) {
  const { request, env } = ctx;
  const method = request.method.toUpperCase();
  const url = new URL(request.url);
  const brand = env.SITE_BRAND || "WOLF PANEL";

  if (method === "OPTIONS" && pathname.startsWith("/public-key/")) {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  if (pathname === "/public-key/issue") {
    const { fields } = method === "POST" ? await parseBody(request) : { fields: {} };
    const plan = String(fields.plan || url.searchParams.get("plan") || "").toLowerCase().trim();
    const clientId = String(fields.client_id || url.searchParams.get("client_id") || "");
    const res = await issueKeyForPlan(env, request, plan, clientId);
    const code = res.code || 200;
    delete res.code;
    return jsonResp(res, code, corsHeaders());
  }

  if (pathname === "/public-key/claim") {
    const plan = String(url.searchParams.get("plan") || "1h").toLowerCase().trim();
    const res = await issueKeyForPlan(env, request, plan);
    const body = res.ok
      ? `<p class="text-white-50 small">المدة: ${res.duration_hours} ساعة • يبدأ عند أول تشغيل • خطة PRO</p>
         <div class="p-3 rounded mb-3 font-monospace fs-5 fw-bold text-warning" style="background:rgba(0,0,0,0.45);border:1px dashed rgba(253,230,138,0.5);" id="k">${esc(res.key)}</div>
         <button class="btn btn-warning fw-bold w-100 rounded-pill mb-2" onclick="navigator.clipboard.writeText(document.getElementById('k').innerText);this.innerText='تم النسخ ✅'">نسخ المفتاح</button>`
      : `<div class="alert alert-danger">${esc(res.message || "Error")}</div>`;
    return htmlResp(renderLayout({
      title: "Free Key",
      brand,
      showNav: false,
      content: `<div class="d-flex justify-content-center align-items-center" style="min-height:80vh;" dir="rtl">
        <div class="card p-4 text-center" style="max-width:460px;width:100%;">
          <span class="badge bg-success mb-2 align-self-center">WOLF • FREE KEY</span>
          <h4 class="fw-bold mb-2">${esc(res.title_ar || "تعذر استخراج المفتاح")}</h4>
          ${body}
          <a href="/New" class="btn btn-outline-light rounded-pill mt-2">العودة لبوابة المفاتيح</a>
        </div>
      </div>`,
    }), res.code || 200);
  }

  if (pathname === "/public-key/report" && method === "POST") {
    const ip = clientIp(request);
    const recent = await dbOne(env.DB, "SELECT COUNT(*) AS cnt FROM `public_support_reports` WHERE `source_ip`=? AND `created_at`>=?", [ip, nowSql(-3600)]);
    if (Number(recent?.cnt || 0) >= REPORT_RATE_MAX) {
      return jsonResp({ ok: false, message: "تم إرسال عدة بلاغات خلال الساعة الحالية، انتظر قليلاً." }, 429, corsHeaders());
    }
    const { fields, formData } = await parseBody(request);
    const tg = String(fields.telegram || "").trim();
    const phone = String(fields.phone || "").trim();
    const email = String(fields.email || "").trim();
    const desc = String(fields.description || "").trim();
    if (!tg && !phone && !email) {
      return jsonResp({ ok: false, message: "يجب كتابة وسيلة تواصل واحدة على الأقل." }, 422, corsHeaders());
    }
    if (desc.length < 5) {
      return jsonResp({ ok: false, message: "يرجى كتابة وصف واضح للمشكلة." }, 422, corsHeaders());
    }

    const ticket = "WLF-" + randomToken(6, "ABCDEFGHJKLMNPQRSTUVWXYZ23456789");
    const now = nowSql();
    let tgSent = 0;
    let tgMsgId = 0;
    let tgErr = "";
    const botToken = env.REPORT_BOT_TOKEN || "";
    const chatId = env.REPORT_CHANNEL_ID || "";
    if (botToken && chatId) {
      try {
        const text = `🐺 WolF Support Ticket: ${ticket}\nTG: ${tg || "-"}\nPhone: ${phone || "-"}\nEmail: ${email || "-"}\n\n${desc}`;
        const f = formData ? formData.get("screenshot") : null;
        let tgRes;
        if (f && typeof f !== "string") {
          const outFd = new FormData();
          outFd.append("chat_id", chatId);
          outFd.append("photo", f, f.name || "report.png");
          outFd.append("caption", text.slice(0, 1000));
          tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, { method: "POST", body: outFd });
        } else {
          tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: chatId, text }),
          });
        }
        const j = await tgRes.json();
        if (j?.ok) {
          tgSent = 1;
          tgMsgId = Number(j.result?.message_id || 0);
        } else {
          tgErr = String(j?.description || "tg_error").slice(0, 200);
        }
      } catch (e) {
        tgErr = String(e?.message || e).slice(0, 200);
      }
    }

    await dbRun(
      env.DB,
      "INSERT INTO `public_support_reports` (`ticket_code`,`telegram`,`phone`,`email`,`description`,`image_path`,`source_ip`,`tg_sent`,`tg_message_id`,`tg_error`,`created_at`) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      [ticket, tg, phone, email, desc, "", ip, tgSent, tgMsgId, tgErr, now]
    );
    return jsonResp({ ok: true, ticket, tg_sent: tgSent === 1, message: `تم استلام البلاغ بنجاح (${ticket}).` }, 200, corsHeaders());
  }

  // Public Free Key & Support Portal (/New)
  return htmlResp(renderLayout({
    title: "WolF Keys & Support",
    brand,
    showNav: false,
    content: `
      <div class="py-3" dir="rtl">
        <div class="d-flex justify-content-between align-items-center mb-4">
          <h3 class="fw-bold mb-0" style="color:#fde68a;"><i class="bi bi-shield-fill-check me-2"></i>WOLF VIP — بوابة المفاتيح المجانية</h3>
          <a href="/login" class="btn btn-outline-light btn-sm rounded-pill">دخول المشرفين</a>
        </div>
        <div class="row g-3 mb-4">
          <div class="col-md-6"><div class="card p-4 text-center h-100">
            <span class="badge bg-info text-dark align-self-center mb-2">PRO • 1 HOUR</span>
            <h4 class="fw-bold">مفتاح تجريبي ساعة</h4>
            <p class="text-white-50 small">يعمل على جهاز واحد • كشف + إيم + سكنات + جرافيك</p>
            <a href="/public-key/claim?plan=1h" class="btn btn-light fw-bold rounded-pill mt-auto" style="color:#4c1d95;">استخراج مفتاح 1 ساعة</a>
          </div></div>
          <div class="col-md-6"><div class="card p-4 text-center h-100">
            <span class="badge bg-warning text-dark align-self-center mb-2">PRO • 3 HOURS</span>
            <h4 class="fw-bold">مفتاح مجاني 3 ساعات</h4>
            <p class="text-white-50 small">يعمل على جهاز واحد • باقة PRO كاملة</p>
            <a href="/public-key/claim?plan=3h" class="btn btn-warning fw-bold rounded-pill mt-auto">استخراج مفتاح 3 ساعات</a>
          </div></div>
        </div>
        <div class="card p-4">
          <h5 class="fw-bold mb-3"><i class="bi bi-bug-fill me-2 text-warning"></i>إبلاغ عن مشكلة / دعم فني</h5>
          <form id="repForm">
            <div class="row g-2 mb-2">
              <div class="col-md-4"><input class="form-control" name="telegram" placeholder="تيليجرام @username"></div>
              <div class="col-md-4"><input class="form-control" name="phone" placeholder="رقم واتساب/هاتف"></div>
              <div class="col-md-4"><input class="form-control" name="email" type="email" placeholder="البريد الإلكتروني"></div>
            </div>
            <textarea class="form-control mb-2" name="description" rows="3" required placeholder="اشرح المشكلة بوضوح..."></textarea>
            <input class="form-control mb-3" type="file" name="screenshot" accept="image/*">
            <button class="btn btn-info fw-bold rounded-pill px-4" type="submit">إرسال البلاغ</button>
          </form>
          <div id="repMsg" class="mt-2"></div>
        </div>
      </div>
      <script>
        document.getElementById('repForm').addEventListener('submit', async function(e){
          e.preventDefault();
          var r = await fetch('/public-key/report', { method:'POST', body: new FormData(this) });
          var j = await r.json();
          document.getElementById('repMsg').innerHTML = '<div class="alert alert-'+(j.ok?'success':'danger')+'">'+j.message+'</div>';
          if(j.ok) this.reset();
        });
      </script>`,
  }));
}
