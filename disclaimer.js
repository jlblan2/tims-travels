// Disclaimer shown on first use; the app stays covered until the user accepts.
// Load with <script src="disclaimer.js" data-app="Name"></script> before the app's scripts.
// The apps share one origin (jlblan2.github.io), so acceptance is remembered per app.
// window.showDisclaimer() shows it again (e.g. from Settings).
(function () {
  const script = document.currentScript;
  const app = (script && script.dataset.app) || document.title || 'This application';
  const KEY = 'disclaimer.' + app + '.v1';

  const TEXT = [
    app + ' is provided "as is", without warranty of any kind, express or implied, including ' +
      'any warranty of accuracy, reliability or fitness for a particular purpose.',
    'N. Tesla, Inc. and the developer assume no responsibility or liability to the user of this ' +
      'application, or to anyone else, for its use, or for any loss, damage, injury or death ' +
      'arising from its use, from the information it provides, or from being unable to use it.',
    'The user is responsible for using due diligence: checking all information against official ' +
      'sources, charts, forecasts and equipment, and using sound judgment. The user assumes all ' +
      'risk of using this application.',
  ];

  function accepted() {
    try { return localStorage.getItem(KEY) === 'accepted'; } catch (e) { return false; }
  }

  // The text is drawn inside a shadow root, in plain divs, not <p> paragraphs. On a page that is
  // nearly all map (Locate), Safari on newer iPhones took the three paragraphs for an article and
  // jumped straight to its Summarize / Reader view, covering the app. Article finders read the
  // page's own DOM and do not look inside shadow roots.
  function show(mustAccept) {
    if (document.getElementById('disclaimerOverlay')) return;
    const host = document.createElement('div');
    host.id = 'disclaimerOverlay';
    const root = host.attachShadow ? host.attachShadow({ mode: 'closed' }) : host;
    const css = document.createElement('style');
    css.textContent =
      ':host,.wrap{position:fixed;inset:0;z-index:2147483000}' +
      '.wrap{background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;' +
      'padding:max(16px,env(safe-area-inset-top)) 16px max(16px,env(safe-area-inset-bottom));box-sizing:border-box;' +
      'font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}' +
      '.dbox{background:#11161d;color:#e8edf3;border:1px solid #3a4655;border-radius:12px;' +
      'max-width:520px;width:100%;max-height:100%;overflow:auto;-webkit-overflow-scrolling:touch;' +
      'overscroll-behavior:contain;padding:20px;box-sizing:border-box}' +
      '.dtitle{margin:0 0 12px;font-size:20px;font-weight:700;color:#ffcc4d}' +
      '.dtext{margin:0 0 12px}' +
      'button{display:block;width:100%;margin-top:8px;padding:14px;font:inherit;font-size:17px;' +
      'font-weight:600;border:0;border-radius:10px;background:#1f7a3d;color:#fff;cursor:pointer}' +
      '@media print{.wrap{display:none}}';
    const wrap = document.createElement('div');
    wrap.className = 'wrap';
    wrap.setAttribute('role', 'alertdialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', 'Disclaimer');
    const box = document.createElement('div');
    box.className = 'dbox';
    const h = document.createElement('div');
    h.className = 'dtitle';
    h.setAttribute('role', 'heading');
    h.setAttribute('aria-level', '2');
    h.textContent = 'Disclaimer';
    box.appendChild(h);
    TEXT.forEach((t) => { const d = document.createElement('div'); d.className = 'dtext'; d.textContent = t; box.appendChild(d); });
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = mustAccept ? 'I understand and accept' : 'Close';
    btn.addEventListener('click', () => {
      if (mustAccept) { try { localStorage.setItem(KEY, 'accepted'); } catch (e) { /* asked again next time */ } }
      host.remove();
    });
    box.appendChild(btn);
    wrap.appendChild(box);
    root.appendChild(css);
    root.appendChild(wrap);
    document.body.appendChild(host);
    btn.focus({ preventScroll: true });
  }

  window.showDisclaimer = () => show(!accepted());

  if (!accepted()) {
    if (document.body) show(true);
    else document.addEventListener('DOMContentLoaded', () => show(true));
  }
})();
