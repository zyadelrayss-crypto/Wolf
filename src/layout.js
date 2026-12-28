import { esc } from "./db.js";

export function levelName(lvl) {
  const n = Number(lvl);
  if (n === 1) return "Owner";
  if (n === 2) return "Admin";
  if (n === 3) return "Reseller";
  return "Unknown";
}

export function renderAlert(flash) {
  if (!flash || !flash.msg) return "";
  const map = {
    success: "alert-success",
    danger: "alert-danger",
    warning: "alert-warning",
    info: "alert-info",
  };
  const cls = map[flash.type] || "alert-info";
  return `<div class="alert ${cls} alert-dismissible fade show shadow-sm" role="alert" style="border-radius:12px;">
    ${flash.msg}
    <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
  </div>`;
}

export function renderLayout({
  title = "Panel",
  brand = "WOLF PANEL",
  user = null,
  currentPath = "/",
  flash = null,
  showNav = true,
  headExtra = "",
  scriptsExtra = "",
  content = "",
}) {
  const isAuthPage = !showNav || currentPath === "/" || currentPath === "/login" || currentPath === "/register";
  const isOwner = user && Number(user.level) === 1;
  const isAdmin = user && (Number(user.level) === 1 || Number(user.level) === 2);

  const navLink = (href, icon, label) => {
    const active = currentPath === href || (href !== "/dashboard" && currentPath.startsWith(href)) ? " active" : "";
    return `<li class="nav-item"><a class="nav-link${active}" href="${href}"><i class="bi ${icon}"></i><span>${esc(label)}</span></a></li>`;
  };

  const navHtml = (!isAuthPage && user) ? `
    <div class="menu-button" id="menuToggle" title="Menu">
      <span></span><span></span><span></span>
    </div>
    <div class="sidebar-overlay" id="sidebarOverlay"></div>
    <aside class="sidebar" id="sidebar">
      <div class="sidebar-header">
        <div class="d-flex align-items-center justify-content-between">
          <div>
            <div style="font-weight:800;letter-spacing:.08em;font-size:1.05rem;color:#fde68a;">
              <i class="bi bi-shield-fill-check me-1"></i> ${esc(brand)}
            </div>
            <small class="text-white-50">${esc(user.username)} • ${esc(levelName(user.level))} • $${Number(user.saldo || 0)}</small>
          </div>
          <button class="btn btn-sm text-white-50" id="closeSidebar" style="background:none;border:none;font-size:1.3rem;">&times;</button>
        </div>
      </div>
      <div class="sidebar-menu p-3" style="overflow-y:auto;flex:1;">
        <ul class="nav flex-column gap-1">
          ${navLink("/dashboard", "bi-speedometer2", "Dashboard")}
          ${navLink("/keys", "bi-key-fill", "List Keys")}
          ${navLink("/keys/generate", "bi-plus-circle-fill", "Generate Keys")}
          ${isAdmin ? navLink("/Server", "bi-hdd-network-fill", "Server & Mod Control") : ""}
          ${isAdmin ? navLink("/admin/create-referral", "bi-ticket-perforated-fill", "Referral Codes") : ""}
          ${isOwner ? navLink("/admin/manage-users", "bi-people-fill", "Manage Users") : ""}
          ${isOwner ? navLink("/admin/launcher", "bi-cloud-upload-fill", "Launcher Files & CDN") : ""}
          ${isOwner ? navLink("/admin/launcher/ui", "bi-palette-fill", "Launcher UI Config") : ""}
          ${isOwner ? navLink("/admin/vault", "bi-box-seam-fill", "File Vault") : ""}
          ${navLink("/New", "bi-gift-fill", "Free Key Portal")}
          ${navLink("/settings", "bi-gear-fill", "Account Settings")}
          <li class="nav-item mt-3 pt-2 border-top border-light border-opacity-10">
            <a class="nav-link text-danger" href="/logout"><i class="bi bi-box-arrow-right"></i><span>Logout</span></a>
          </li>
        </ul>
      </div>
    </aside>
  ` : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&family=Kanit:wght@400;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.2/css/all.min.css">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.css">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/limonte-sweetalert2/11.1.0/sweetalert2.min.css">
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <link rel="stylesheet" href="/assets/css/natacode.css">
  <link rel="icon" type="image/x-icon" href="/favicon.ico">
  <title>${esc(brand)} - ${esc(title)}</title>
  ${headExtra}
  <script src="https://code.jquery.com/jquery-3.7.1.min.js"></script>
  <style>
    :root { --primary-color: #5d3f9f; --accent-color: #a78bfa; --sidebar-bg: rgba(26, 17, 48, 0.88); }
    body {
      font-family: 'Poppins', sans-serif !important;
      margin: 0; padding: 0; min-height: 100vh; color: #f8f7ff; overflow-x: hidden;
      background:
        radial-gradient(circle at 18% 20%, rgba(167, 139, 250, 0.25) 0%, transparent 45%),
        radial-gradient(circle at 82% 75%, rgba(13, 202, 240, 0.16) 0%, transparent 45%),
        linear-gradient(135deg, #160c2e 0%, #2d1b4e 50%, #1c1038 100%);
      background-attachment: fixed;
    }
    .particles { position: fixed; inset: 0; pointer-events: none; z-index: 0; }
    .particle { position: absolute; width: 4px; height: 4px; background: rgba(255,255,255,.45); border-radius: 50%; animation: float 16s infinite linear; }
    @keyframes float { 0% { transform: translateY(0) translateX(0); opacity:0;} 15% {opacity:.9;} 85%{opacity:.9;} 100% { transform: translateY(-100vh) translateX(80px); opacity:0; } }
    .container { position: relative; z-index: 1; }
    .card, .cyber-card {
      background-color: rgba(65, 42, 118, 0.72) !important;
      backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
      border: 1px solid rgba(255,255,255,0.14); border-radius: 16px;
      box-shadow: 0 10px 35px rgba(0,0,0,0.35); color: #fff; margin-bottom: 20px;
    }
    .card-header {
      background: linear-gradient(135deg, rgba(93, 63, 159, 0.65), rgba(62, 38, 112, 0.85)) !important;
      border-bottom: 1px solid rgba(255,255,255,0.12); color: #fff !important; font-weight: 600;
      border-top-left-radius: 16px !important; border-top-right-radius: 16px !important;
    }
    .form-control, .form-select, textarea.form-control {
      background-color: rgba(255,255,255,0.1) !important; border: 1px solid rgba(255,255,255,0.22) !important;
      color: #fff !important; border-radius: 10px;
    }
    .form-control::placeholder { color: rgba(255,255,255,0.55) !important; }
    .form-select option { background-color: #2c1950; color: #fff; }
    .table { color: #f1f5f9 !important; --bs-table-bg: transparent; --bs-table-striped-bg: rgba(255,255,255,0.03); }
    .table td, .table th { border-color: rgba(255,255,255,0.1) !important; vertical-align: middle; }
    .menu-button {
      position: fixed; right: 24px; bottom: 24px; width: 58px; height: 58px; border-radius: 50%;
      background: rgba(93, 63, 159, 0.9); border: 1px solid rgba(255,255,255,0.25);
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px;
      cursor: pointer; z-index: 1040; box-shadow: 0 6px 20px rgba(0,0,0,.45); transition: .25s;
    }
    .menu-button span { width: 22px; height: 2px; background: #fff; border-radius: 2px; transition: .25s; }
    .menu-button:hover { transform: scale(1.08); border-color: #0dcaf0; }
    .sidebar-overlay { position: fixed; inset: 0; background: rgba(10,6,22,.45); backdrop-filter: blur(5px); opacity: 0; visibility: hidden; transition: .3s; z-index: 1045; }
    .sidebar-overlay.active { opacity: 1; visibility: visible; }
    .sidebar {
      position: fixed; top: 0; bottom: 0; right: -340px; width: 300px; background: var(--sidebar-bg);
      backdrop-filter: blur(20px); border-left: 1px solid rgba(255,255,255,0.12);
      z-index: 1050; display: flex; flex-direction: column; transition: right .32s cubic-bezier(.19,1,.22,1);
    }
    .sidebar.active { right: 0; }
    .sidebar-header { padding: 18px 20px; border-bottom: 1px solid rgba(255,255,255,0.1); }
    .sidebar .nav-link {
      color: #e2e8f0; display: flex; align-items: center; gap: 10px; padding: 10px 14px;
      border-radius: 10px; transition: .2s; font-size: .92rem; text-decoration: none;
    }
    .sidebar .nav-link:hover, .sidebar .nav-link.active { background: rgba(167,139,250,0.22); color: #fff; }
    .switch { position: relative; display: inline-block; width: 42px; height: 22px; }
    .switch input { opacity: 0; width: 0; height: 0; }
    .slider { position: absolute; cursor: pointer; inset: 0; background: rgba(255,255,255,.22); border-radius: 22px; transition: .3s; }
    .slider:before { position: absolute; content:""; width:14px; height:14px; left:4px; bottom:4px; background:#fff; border-radius:50%; transition:.3s; }
    input:checked + .slider { background: #a78bfa; }
    input:checked + .slider:before { transform: translateX(20px); }
    .dataTables_wrapper .dataTables_length select, .dataTables_wrapper .dataTables_filter input {
      background: rgba(255,255,255,.12) !important; border: 1px solid rgba(255,255,255,.22) !important; color: #fff !important; border-radius: 8px;
    }
    .dataTables_wrapper .dataTables_info, .dataTables_wrapper .dataTables_length, .dataTables_wrapper .dataTables_filter { color: #e2e8f0 !important; }
  </style>
</head>
<body>
  <div class="particles" id="particles"></div>
  ${navHtml}
  <main>
    <div class="container py-4">
      ${renderAlert(flash)}
      ${content}
    </div>
  </main>
  <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/limonte-sweetalert2/11.1.0/sweetalert2.all.min.js"></script>
  <script src="/assets/js/natacode.js"></script>
  <script>
    (function(){
      var p = document.getElementById('particles');
      if (p) {
        for (var i=0;i<14;i++){
          var el = document.createElement('div');
          el.className='particle';
          el.style.left=(Math.random()*100)+'%';
          el.style.top=(Math.random()*100)+'%';
          el.style.animationDuration=(12+Math.random()*16)+'s';
          el.style.animationDelay=(Math.random()*8)+'s';
          p.appendChild(el);
        }
      }
      var btn = document.getElementById('menuToggle'), sb = document.getElementById('sidebar'), ov = document.getElementById('sidebarOverlay'), cl = document.getElementById('closeSidebar');
      function toggle(force){
        if(!sb||!ov) return;
        var open = (typeof force==='boolean') ? force : !sb.classList.contains('active');
        sb.classList.toggle('active', open);
        ov.classList.toggle('active', open);
      }
      if(btn) btn.addEventListener('click', function(){ toggle(); });
      if(ov) ov.addEventListener('click', function(){ toggle(false); });
      if(cl) cl.addEventListener('click', function(){ toggle(false); });
    })();
  </script>
  ${scriptsExtra}
</body>
</html>`;
}
