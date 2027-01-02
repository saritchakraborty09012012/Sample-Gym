const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%2307080a'/%3E%3Ctext x='32' y='43' text-anchor='middle' font-family='Arial Black,Arial' font-size='30' font-weight='900' fill='%23c8f53b'%3ET3%3C/text%3E%3C/svg%3E";

const BASE_CSS = `
*{box-sizing:border-box}
html,body{margin:0;min-height:100%}
body{font-family:"Manrope","Segoe UI",system-ui,-apple-system,sans-serif;background:#07080a;color:#f5f7f2;-webkit-font-smoothing:antialiased;line-height:1.5;overflow-x:hidden}
body::before{content:"";position:fixed;inset:0;z-index:-2;background:radial-gradient(900px 520px at 18% -8%,rgba(200,245,59,.16),transparent 64%),radial-gradient(760px 520px at 108% 104%,rgba(47,123,255,.12),transparent 60%),linear-gradient(180deg,#07080a 0%,#0b0d10 100%)}
body::after{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;opacity:.35;background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px);background-size:48px 48px;mask-image:linear-gradient(180deg,#000,transparent 82%)}
.shell{min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:28px 16px}
.card{width:min(100%,540px);padding:34px 32px 30px;border:1px solid rgba(200,245,59,.22);border-radius:22px;background:linear-gradient(180deg,rgba(24,28,34,.96),rgba(12,14,17,.97));box-shadow:0 28px 80px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.05)}
.eyebrow{display:inline-flex;align-items:center;gap:9px;margin:0 0 20px;padding:7px 12px;border:1px solid #3a4351;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#c8f53b;background:rgba(200,245,59,.06)}
.dot{width:7px;height:7px;border-radius:50%;background:#c8f53b;box-shadow:0 0 0 4px rgba(200,245,59,.14)}
h1{margin:0 0 14px;font-family:"Saira Condensed","Arial Narrow",Impact,sans-serif;font-size:clamp(48px,11vw,74px);font-weight:900;line-height:.88;letter-spacing:-.015em;text-transform:uppercase;color:#f5f7f2}
h1 .t3{color:#c8f53b}
h1 .gym{display:block;font-size:.62em;letter-spacing:.06em;margin-top:6px}
h2{margin:0 0 12px;font-family:"Saira Condensed","Arial Narrow",Impact,sans-serif;font-size:clamp(38px,9vw,56px);font-weight:800;line-height:.95;text-transform:uppercase;color:#f5f7f2}
.lead{margin:0 0 24px;color:#b9c1ca;font-size:15.5px;max-width:44ch}
.rules{display:grid;gap:10px;margin:0 0 24px}
.rule{display:flex;gap:13px;align-items:flex-start;padding:12px 14px;border:1px solid rgba(58,67,81,.7);border-radius:13px;background:rgba(7,8,10,.42)}
.num{flex:0 0 auto;width:26px;height:26px;display:grid;place-items:center;border-radius:8px;background:rgba(200,245,59,.12);color:#c8f53b;font-size:12px;font-weight:900}
.rule strong{display:block;color:#f5f7f2;font-size:13.5px;font-weight:800;letter-spacing:.01em}
.rule span{display:block;color:#9aa3ad;font-size:12.5px;line-height:1.45;margin-top:1px}
.message{margin:0 0 16px;padding:12px 14px;border:1px solid rgba(242,138,46,.5);border-radius:12px;background:rgba(242,138,46,.1);color:#ffd0a6;font-size:13px;font-weight:600}
.message[hidden]{display:none}
button{width:100%;min-height:56px;display:inline-flex;align-items:center;justify-content:center;gap:12px;padding:0 20px;border:0;border-radius:13px;background:#c8f53b;color:#07080a;font:inherit;font-size:15px;font-weight:900;letter-spacing:.02em;cursor:pointer;transition:transform .16s ease,background .16s ease,box-shadow .16s ease;box-shadow:0 10px 30px rgba(200,245,59,.18)}
button:hover{background:#e2ff6b;transform:translateY(-1px);box-shadow:0 14px 34px rgba(200,245,59,.26)}
button:active{transform:translateY(0)}
button:focus-visible{outline:3px solid #f5f7f2;outline-offset:3px}
button:disabled{cursor:wait;opacity:.72;transform:none;box-shadow:none}
button svg{width:19px;height:19px;flex:0 0 auto}
.spinner{display:none;width:17px;height:17px;border:2px solid rgba(7,8,10,.28);border-top-color:#07080a;border-radius:50%;animation:spin .7s linear infinite}
button.busy .spinner{display:block}
button.busy svg{display:none}
@keyframes spin{to{transform:rotate(360deg)}}
.fine{margin:14px 0 0;color:#7f8993;font-size:11.5px;text-align:center;line-height:1.5}
.foot{margin:18px 0 0;padding-top:16px;border-top:1px solid rgba(58,67,81,.55);color:#7f8993;font-size:11px;letter-spacing:.1em;text-transform:uppercase;text-align:center}
@media (max-width:420px){.card{padding:26px 20px 24px;border-radius:18px}.shell{padding:18px 12px}.lead{font-size:14.5px}.rule{padding:11px 12px}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

function shell(title: string, body: string, script = ''): string {
  return `<!DOCTYPE html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow,noarchive,nosnippet">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#07080a">
<title>${title}</title>
<link rel="icon" href="${FAVICON}">
<style>${BASE_CSS}</style>
</head>
<body>
${body}
${script}
</body>
</html>`;
}

function errorText(status: string | null | undefined): string {
  if (status === 'invalid') return 'This invitation is invalid, expired, or has already been used. Please ask for a fresh link.';
  if (status === 'unavailable') return 'Preview access is temporarily unavailable. Please try again in a moment.';
  return '';
}

export function renderInvitationPage(token: string, status?: string | null): string {
  const initialError = errorText(status);
  const message = initialError
    ? `<p id="message" class="message" role="alert">${initialError}</p>`
    : '<p id="message" class="message" role="alert" hidden></p>';
  const safeToken = token.replace(/[^A-Za-z0-9_-]/g, '');

  const body = `<main class="shell">
  <section class="card" aria-labelledby="title">
    <p class="eyebrow"><span class="dot" aria-hidden="true"></span> Private client preview</p>
    <h1 id="title">Club <span class="t3">T3</span> <span class="gym">GYM</span></h1>
    <p class="lead">You have a private invitation to preview the Club T3 GYM website. Open it once and explore the full site.</p>
    <div class="rules">
      <div class="rule"><span class="num" aria-hidden="true">1</span><div><strong>One use only</strong><span>This link stops working the moment it is opened.</span></div></div>
      <div class="rule"><span class="num" aria-hidden="true">2</span><div><strong>4-hour access</strong><span>Browse, refresh and use every part of the website for 4 hours.</span></div></div>
      <div class="rule"><span class="num" aria-hidden="true">3</span><div><strong>Do not forward</strong><span>Send it only to the intended person. Anyone else is blocked.</span></div></div>
    </div>
    ${message}
    <form id="redeem-form" method="post" action="/api/preview/redeem">
      <input type="hidden" name="token" value="${safeToken}">
      <button id="open-button" type="submit"><span class="spinner" aria-hidden="true"></span><span id="open-label">Open private preview</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
    </form>
    <p class="fine">Opening redeems this single-use invitation for this browser. It cannot be used on another device or browser afterwards.</p>
    <p class="foot">Confidential preview &middot; Club T3 GYM</p>
  </section>
</main>`;

  const script = `<script>
(function () {
  var form = document.getElementById('redeem-form');
  var button = document.getElementById('open-button');
  var label = document.getElementById('open-label');
  var message = document.getElementById('message');
  if (!form || !button || !label || !message || !window.fetch) return;
  var busy = false;
  function showError(text) {
    message.textContent = text;
    message.hidden = false;
  }
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (busy) return;
    busy = true;
    button.disabled = true;
    button.classList.add('busy');
    label.textContent = 'Opening preview...';
    message.hidden = true;
    var tokenInput = form.elements.namedItem('token');
    var token = tokenInput && 'value' in tokenInput ? tokenInput.value : '';
    try {
      var response = await fetch('/api/preview/redeem', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'accept': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({ token: token })
      });
      if (response.ok) {
        window.location.replace('/');
        return;
      }
      showError(response.status === 503
        ? 'Preview access is temporarily unavailable. Please try again in a moment.'
        : 'This invitation is invalid, expired, or has already been used. Please ask for a fresh link.');
    } catch (error) {
      form.submit();
      return;
    }
    busy = false;
    button.disabled = false;
    button.classList.remove('busy');
    label.textContent = 'Open private preview';
  });
})();
</script>`;

  return shell('Private preview | Club T3 GYM', body, script);
}

export function renderAccessWallPage(): string {
  const body = `<main class="shell">
  <section class="card" aria-labelledby="title">
    <p class="eyebrow"><span class="dot" aria-hidden="true"></span> Private preview</p>
    <h2 id="title">This website is private.</h2>
    <p class="lead">Access is open only through a valid Club T3 GYM invitation link. Each invitation works once and gives the browser that opens it a 4-hour preview session.</p>
    <div class="rules">
      <div class="rule"><span class="num" aria-hidden="true">1</span><div><strong>Already opened it?</strong><span>Return in the same browser during your 4-hour session to continue browsing.</span></div></div>
      <div class="rule"><span class="num" aria-hidden="true">2</span><div><strong>Need access?</strong><span>Ask the person who shared the preview to send you a fresh single-use invitation.</span></div></div>
    </div>
    <p class="fine">If you received this link from someone else, it has already been used or has expired.</p>
    <p class="foot">Confidential preview &middot; Club T3 GYM</p>
  </section>
</main>`;
  return shell('Private preview | Club T3 GYM', body);
}