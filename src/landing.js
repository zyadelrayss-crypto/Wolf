import { htmlResp } from "./db.js";

export function handleCorporateSite(pathname) {
  // Only expose classic corporate routes on the root domain (wolfconfig.com / www.wolfconfig.com)
  const allowed = ["/", "/about", "/services", "/contact", "/privacy", "/terms"];
  if (!allowed.includes(pathname)) {
    return new Response(null, { status: 302, headers: { Location: "/" } });
  }

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>WolfConfig Solutions — Enterprise System Configuration &amp; Cloud Software</title>
  <link rel="icon" type="image/x-icon" href="/favicon.ico">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Georgia, "Times New Roman", serif;
      color: #1f2937;
      background-color: #f8fafc;
      line-height: 1.65;
    }
    .sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; }
    header {
      background-color: #ffffff;
      border-bottom: 1px solid #e2e8f0;
      position: sticky;
      top: 0;
      z-index: 20;
    }
    .nav-wrap {
      max-width: 1080px;
      margin: 0 auto;
      padding: 16px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .brand {
      font-size: 1.25rem;
      font-weight: 700;
      color: #1b365d;
      text-decoration: none;
      letter-spacing: 0.02em;
    }
    .brand span { color: #475569; font-weight: 400; }
    nav { display: flex; gap: 24px; align-items: center; }
    nav a {
      text-decoration: none;
      color: #334155;
      font-size: 0.95rem;
      font-weight: 500;
    }
    nav a:hover { color: #1b365d; }
    .hero {
      background: linear-gradient(180deg, #1b365d 0%, #152b4a 100%);
      color: #ffffff;
      padding: 84px 24px;
      border-bottom: 4px solid #b8860b;
    }
    .container { max-width: 1080px; margin: 0 auto; padding: 0 24px; }
    .hero-inner { max-width: 720px; }
    .eyebrow {
      text-transform: uppercase;
      letter-spacing: 0.14em;
      font-size: 0.78rem;
      color: #cbd5e1;
      margin-bottom: 12px;
      font-weight: 600;
    }
    h1 {
      font-size: 2.5rem;
      line-height: 1.2;
      font-weight: 700;
      margin-bottom: 18px;
    }
    .hero p {
      font-size: 1.08rem;
      color: #e2e8f0;
      margin-bottom: 28px;
    }
    .btn-primary {
      display: inline-block;
      background-color: #ffffff;
      color: #1b365d;
      padding: 12px 26px;
      border-radius: 4px;
      text-decoration: none;
      font-weight: 600;
      font-size: 0.95rem;
    }
    .btn-primary:hover { background-color: #f1f5f9; }
    .section { padding: 64px 0; }
    .section-white { background-color: #ffffff; border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; }
    .section-title {
      font-size: 1.75rem;
      color: #1b365d;
      margin-bottom: 10px;
    }
    .section-sub {
      color: #64748b;
      max-width: 640px;
      margin-bottom: 36px;
      font-size: 0.98rem;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 24px;
    }
    .card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 28px;
    }
    .card h3 {
      color: #1b365d;
      font-size: 1.15rem;
      margin-bottom: 10px;
    }
    .card p { color: #475569; font-size: 0.94rem; }
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 20px;
      text-align: center;
    }
    .stat-num { font-size: 2rem; font-weight: 700; color: #1b365d; }
    .stat-lbl { color: #64748b; font-size: 0.88rem; }
    .contact-box {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 32px;
      max-width: 640px;
    }
    .form-row { margin-bottom: 16px; }
    .form-row label { display: block; font-size: 0.88rem; color: #334155; margin-bottom: 6px; font-weight: 600; }
    .form-row input, .form-row textarea {
      width: 100%;
      padding: 10px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      font-size: 0.95rem;
      font-family: inherit;
    }
    .btn-submit {
      background-color: #1b365d;
      color: #ffffff;
      border: none;
      padding: 11px 24px;
      border-radius: 4px;
      font-size: 0.95rem;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-submit:hover { background-color: #152b4a; }
    footer {
      background-color: #0f172a;
      color: #94a3b8;
      padding: 28px 24px;
      font-size: 0.86rem;
    }
    .footer-wrap {
      max-width: 1080px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 12px;
    }
    @media (max-width: 640px) {
      h1 { font-size: 1.85rem; }
      nav { gap: 14px; font-size: 0.86rem; }
    }
  </style>
</head>
<body>
  <header class="sans">
    <div class="nav-wrap">
      <a class="brand" href="/">WolfConfig<span> Solutions</span></a>
      <nav>
        <a href="#services">Services</a>
        <a href="#about">About</a>
        <a href="#contact">Contact</a>
      </nav>
    </div>
  </header>

  <section class="hero">
    <div class="container">
      <div class="hero-inner">
        <div class="eyebrow sans">Infrastructure &amp; Software Engineering</div>
        <h1>Reliable System Configuration &amp; Cloud Deployment</h1>
        <p class="sans">WolfConfig Solutions provides structured configuration management, automated deployment pipelines, and edge infrastructure engineering for growing digital teams.</p>
        <a href="#contact" class="btn-primary sans">Request a Consultation</a>
      </div>
    </div>
  </section>

  <section id="services" class="section">
    <div class="container">
      <h2 class="section-title">Core Services</h2>
      <p class="section-sub sans">Practical engineering solutions focused on stability, maintainability, and predictable operations.</p>
      <div class="grid">
        <div class="card">
          <h3>Configuration Management</h3>
          <p class="sans">Standardized environment templates, version-controlled deployment profiles, and reproducible server builds across hybrid infrastructure.</p>
        </div>
        <div class="card">
          <h3>Edge &amp; Cloud Architecture</h3>
          <p class="sans">Low-latency CDN routing, serverless APIs, and distributed storage architecture designed for high availability and clean failover.</p>
        </div>
        <div class="card">
          <h3>Automation &amp; Diagnostics</h3>
          <p class="sans">Automated health verification, telemetry pipelines, and release validation workflows that catch configuration drift early.</p>
        </div>
      </div>
    </div>
  </section>

  <section id="about" class="section section-white">
    <div class="container">
      <h2 class="section-title">About WolfConfig</h2>
      <p class="section-sub sans">Built around disciplined engineering standards—clear documentation, minimal overhead, and reliable production systems.</p>
      <div class="stats sans">
        <div class="card"><div class="stat-num">99.9%</div><div class="stat-lbl">Target Uptime</div></div>
        <div class="card"><div class="stat-num">Global</div><div class="stat-lbl">Edge Delivery</div></div>
        <div class="card"><div class="stat-num">24/7</div><div class="stat-lbl">Automated Monitoring</div></div>
      </div>
    </div>
  </section>

  <section id="contact" class="section">
    <div class="container">
      <h2 class="section-title">Contact Us</h2>
      <p class="section-sub sans">Have a project or infrastructure inquiry? Reach us at <strong>contact@wolfconfig.com</strong> or send a message below.</p>
      <div class="contact-box sans">
        <form onsubmit="event.preventDefault();document.getElementById('cMsg').style.display='block';this.reset();">
          <div class="form-row"><label>Full Name</label><input type="text" required placeholder="Your name"></div>
          <div class="form-row"><label>Work Email</label><input type="email" required placeholder="name@company.com"></div>
          <div class="form-row"><label>Project Summary</label><textarea rows="4" required placeholder="Briefly describe your requirements..."></textarea></div>
          <button type="submit" class="btn-submit">Send Inquiry</button>
          <p id="cMsg" style="display:none;margin-top:12px;color:#15803d;font-weight:600;">Thank you. Your inquiry has been recorded.</p>
        </form>
      </div>
    </div>
  </section>

  <footer class="sans">
    <div class="footer-wrap">
      <div>&copy; 2026 WolfConfig Solutions. All rights reserved.</div>
      <div>contact@wolfconfig.com</div>
    </div>
  </footer>
</body>
</html>`;
  return htmlResp(html);
}
