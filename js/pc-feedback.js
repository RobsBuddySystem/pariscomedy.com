/* pc-feedback.js - floating "Feedback" button on every pariscomedy.com page.
   Opens a small form (message + email) and POSTs to the site API /api/feedback with the
   current page path. The API requires a valid email, so the widget asks for it as required.
   No tracking, no cookies. A plain <a href="/feedback.html"> link sits in every footer as
   the no-JS fallback. French pages (html lang="fr") get "Votre avis". */
(function () {
  'use strict';
  if (window.__pcFeedback) return;
  window.__pcFeedback = true;
  if (window.top !== window.self) return; // never inside an embed/iframe

  var lang = (document.documentElement.getAttribute('lang') || 'en').toLowerCase().slice(0, 2);
  var fr = lang === 'fr';
  var T = fr ? {
    btn: 'Votre avis', title: 'Votre avis', intro: 'Dites-nous ce qui marche, ce qui ne marche pas, ou ce que vous voudriez voir.',
    msg: 'Votre message', msgPh: 'Votre message (5 caractères minimum)', email: 'Votre e-mail (obligatoire, pour pouvoir vous répondre)',
    send: 'Envoyer', cancel: 'Fermer', sending: 'Envoi…', thanks: 'Merci ! Votre avis a bien été envoyé.',
    errEmail: 'Merci d’indiquer un e-mail valide.', errMsg: 'Votre message doit faire au moins 5 caractères.',
    errNet: 'Envoi impossible pour le moment. Réessayez, ou écrivez via la page Avis.', errRate: 'Trop d’envois, réessayez dans un moment.',
    page: 'Page'
  } : {
    btn: 'Feedback', title: 'Send us feedback', intro: 'Tell us what works, what is broken, or what you would like to see.',
    msg: 'Your message', msgPh: 'Your message (5 characters minimum)', email: 'Your email (required, so we can reply)',
    send: 'Send', cancel: 'Close', sending: 'Sending…', thanks: 'Thank you! Your feedback was sent.',
    errEmail: 'Please enter a valid email.', errMsg: 'Your message must be at least 5 characters.',
    errNet: 'Could not send right now. Please try again, or use the Feedback page.', errRate: 'Too many submissions, please try again shortly.',
    page: 'Page'
  };

  var API = 'https://api.pariscomedy.com';
  var modal, btn, lastFocus;

  function css() {
    var s = document.createElement('style');
    s.textContent =
      '.pc-fb-btn{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:9998;background:#D4AF37;color:#0A2540;border:0;border-radius:999px;padding:10px 16px;font:700 14px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.35);min-height:44px}' +
      '.pc-fb-btn:hover{filter:brightness(1.08)}.pc-fb-btn:focus-visible{outline:3px solid #fff;outline-offset:2px}' +
      '@media(max-width:480px){.pc-fb-btn{right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));padding:10px 14px;font-size:13px}}' +
      '@media print{.pc-fb-btn,.pc-fb-modal{display:none!important}}' +
      '.pc-fb-modal{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.6);display:none;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}' +
      '.pc-fb-modal.pc-open{display:flex}' +
      '.pc-fb-card{background:#111827;color:#f0f0f0;border:1px solid #2d3b52;border-radius:12px;max-width:440px;width:100%;max-height:92vh;overflow:auto;padding:20px;box-sizing:border-box;font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}' +
      '.pc-fb-card h2{margin:0 0 6px;font-size:18px;color:#fff}.pc-fb-card p{margin:0 0 12px;color:#cbd5e1;font-size:14px}' +
      '.pc-fb-card label{display:block;margin:10px 0 4px;font-size:13px;font-weight:600;color:#cbd5e1}' +
      '.pc-fb-card textarea,.pc-fb-card input[type=email]{width:100%;box-sizing:border-box;background:#0b1220;color:#f0f0f0;border:1px solid #3a4a63;border-radius:8px;padding:10px;font:inherit}' +
      '.pc-fb-card textarea{min-height:110px;resize:vertical}' +
      '.pc-fb-row{display:flex;gap:10px;margin-top:14px;align-items:center;flex-wrap:wrap}' +
      '.pc-fb-send{background:#D4AF37;color:#0A2540;border:0;border-radius:8px;padding:10px 18px;font-weight:700;font-size:14px;font-family:inherit;cursor:pointer;min-height:44px}' +
      '.pc-fb-send[disabled]{opacity:.6;cursor:default}' +
      '.pc-fb-close{background:transparent;color:#cbd5e1;border:1px solid #3a4a63;border-radius:8px;padding:10px 16px;font-weight:600;font-size:14px;font-family:inherit;cursor:pointer;min-height:44px}' +
      '.pc-fb-status{font-size:13px;min-height:18px;margin-top:10px}.pc-fb-status.ok{color:#86efac}.pc-fb-status.err{color:#fca5a5}' +
      '.pc-fb-meta{font-size:12px;color:#94a3b8;margin-top:8px;word-break:break-all}' +
      '.pc-fb-hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}';
    document.head.appendChild(s);
  }

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text) e.textContent = text;
    return e;
  }

  function pagePath() { return (location.pathname + location.search).slice(0, 200); }

  function build() {
    btn = el('button', { type: 'button', 'class': 'pc-fb-btn', 'aria-haspopup': 'dialog', 'data-pc-feedback': 'button' }, T.btn);
    btn.addEventListener('click', open);

    modal = el('div', { 'class': 'pc-fb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pc-fb-title' });
    var card = el('div', { 'class': 'pc-fb-card' });
    card.appendChild(el('h2', { id: 'pc-fb-title' }, T.title));
    card.appendChild(el('p', null, T.intro));
    var form = el('form', { novalidate: 'novalidate' });
    form.appendChild(el('label', { 'for': 'pc-fb-msg' }, T.msg));
    var ta = el('textarea', { id: 'pc-fb-msg', name: 'message', required: 'required', maxlength: '5000', placeholder: T.msgPh });
    form.appendChild(ta);
    form.appendChild(el('label', { 'for': 'pc-fb-email' }, T.email));
    form.appendChild(el('input', { type: 'email', id: 'pc-fb-email', name: 'email', required: 'required', autocomplete: 'email', maxlength: '200' }));
    var hp = el('div', { 'class': 'pc-fb-hp', 'aria-hidden': 'true' });
    hp.appendChild(el('input', { type: 'text', id: 'pc-fb-website', name: 'website', tabindex: '-1', autocomplete: 'off' }));
    form.appendChild(hp);
    var row = el('div', { 'class': 'pc-fb-row' });
    var send = el('button', { type: 'submit', 'class': 'pc-fb-send' }, T.send);
    var close = el('button', { type: 'button', 'class': 'pc-fb-close' }, T.cancel);
    row.appendChild(send); row.appendChild(close);
    form.appendChild(row);
    var status = el('div', { 'class': 'pc-fb-status', role: 'status', 'aria-live': 'polite' });
    form.appendChild(status);
    form.appendChild(el('div', { 'class': 'pc-fb-meta' }, T.page + ': ' + pagePath()));
    card.appendChild(form);
    modal.appendChild(card);

    close.addEventListener('click', hide);
    modal.addEventListener('click', function (e) { if (e.target === modal) hide(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && modal.classList.contains('pc-open')) hide(); });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var message = ta.value.trim();
      var email = form.elements.email.value.trim();
      function setStatus(t, cls) { status.textContent = t; status.className = 'pc-fb-status' + (cls ? ' ' + cls : ''); }
      if (message.length < 5) { setStatus(T.errMsg, 'err'); ta.focus(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setStatus(T.errEmail, 'err'); form.elements.email.focus(); return; }
      send.disabled = true; setStatus(T.sending);
      fetch(API + '/api/feedback', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '', email: email, kind: 'other', message: message, page: pagePath(), website: form.elements.website.value })
      }).then(function (r) {
        if (r.ok) { setStatus(T.thanks, 'ok'); ta.value = ''; setTimeout(hide, 2200); }
        else if (r.status === 429) { setStatus(T.errRate, 'err'); }
        else if (r.status === 400) { setStatus(T.errEmail + ' / ' + T.errMsg, 'err'); }
        else { setStatus(T.errNet, 'err'); }
      }).catch(function () { setStatus(T.errNet, 'err'); }).then(function () { send.disabled = false; });
    });

    document.body.appendChild(btn);
    document.body.appendChild(modal);
  }

  function open() {
    lastFocus = document.activeElement;
    modal.classList.add('pc-open');
    var ta = modal.querySelector('textarea'); if (ta) ta.focus();
  }
  function hide() {
    modal.classList.remove('pc-open');
    var st = modal.querySelector('.pc-fb-status'); if (st) { st.textContent = ''; st.className = 'pc-fb-status'; }
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function init() {
    if (!document.body) return;
    if (/^\/feedback(\.html)?$/.test(location.pathname)) return; // the Feedback page IS the form
    css(); build();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
