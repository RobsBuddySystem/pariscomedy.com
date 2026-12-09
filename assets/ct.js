// pariscomedy.com first-party email-click attribution (2026-12-09).
//
// Loaded by /assets/track.js ONLY when the URL carries ?ct=<token> or the first-party
// cookie pc_ct is already set, so ordinary visitors never download it.
//
// What it does, and nothing else:
//   * remembers the email token (ct) and campaign (utm_campaign) in two first-party
//     cookies for 30 days (SameSite=Lax), then removes ct from the address bar;
//   * sends three kinds of beacon to OUR OWN API (POST /api/t): a page view, a
//     visible-time heartbeat every 15 s (capped at 30 min per page), and a click event
//     when a visitor follows a ticket / Reserve link (target HOST only, no URL);
//   * stores no IP, no name, no email address: the only identifiers are the token
//     (random, minted when the email was sent) and a random per-tab session id.
// No third party is contacted. Honours the analytics choice: if the visitor pressed
// "Reject" in the banner (localStorage pc_analytics_consent = 'denied'), or the browser
// sends Global Privacy Control / Do-Not-Track, it clears its cookies and does nothing.
(function () {
  'use strict';
  if (window.__pcCt) return;
  window.__pcCt = true;

  var TOKEN_RE = /^[A-Za-z0-9_-]{8,64}$/;
  var CAMP_RE = /^[A-Za-z0-9_.:-]{1,100}$/;
  var COOKIE_TOKEN = 'pc_ct';
  var COOKIE_CAMP = 'pc_ct_c';
  var MAX_AGE = 30 * 24 * 3600;          // 30 days
  var HEARTBEAT_MS = 15000;              // beat every 15 s while visible
  var PAGE_CAP_MS = 30 * 60 * 1000;      // stop counting after 30 min on one page
  var DEFAULT_API = 'https://api.pariscomedy.com';

  function readCookie(name) {
    try {
      var m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : '';
    } catch (_) { return ''; }
  }
  function writeCookie(name, value) {
    try {
      document.cookie = name + '=' + encodeURIComponent(value) + '; max-age=' + MAX_AGE +
        '; path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
    } catch (_) { /* cookies disabled */ }
  }
  function clearCookies() {
    try {
      document.cookie = COOKIE_TOKEN + '=; max-age=0; path=/; SameSite=Lax';
      document.cookie = COOKIE_CAMP + '=; max-age=0; path=/; SameSite=Lax';
    } catch (_) { /* ignore */ }
  }

  // ---- opt-out ------------------------------------------------------------
  var optedOut = false;
  try { if (localStorage.getItem('pc_analytics_consent') === 'denied') optedOut = true; } catch (_) { /* ignore */ }
  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' ||
      window.doNotTrack === '1') optedOut = true;
  if (optedOut) { clearCookies(); return; }

  // ---- token + campaign ---------------------------------------------------
  var params = new URLSearchParams(location.search);
  var urlToken = params.get('ct') || '';
  var urlCamp = params.get('utm_campaign') || '';
  var token = TOKEN_RE.test(urlToken) ? urlToken : readCookie(COOKIE_TOKEN);
  if (!TOKEN_RE.test(token)) return;
  var campaign = CAMP_RE.test(urlCamp) ? urlCamp : readCookie(COOKIE_CAMP);
  if (!CAMP_RE.test(campaign)) campaign = '';
  writeCookie(COOKIE_TOKEN, token);
  if (campaign) writeCookie(COOKIE_CAMP, campaign);

  // The token identifies one recipient: do not leave it in the address bar where it can be
  // bookmarked, shared or pasted onward.
  if (urlToken) {
    try {
      params.delete('ct');
      var q = params.toString();
      history.replaceState(history.state, '', location.pathname + (q ? '?' + q : '') + location.hash);
    } catch (_) { /* ignore */ }
  }

  // ---- session id: same random per-tab id track.js uses --------------------
  var sid = '';
  try {
    sid = sessionStorage.getItem('pc_sid') || '';
    if (!sid) {
      sid = Math.random().toString(36).slice(2) + Date.now().toString(36);
      sessionStorage.setItem('pc_sid', sid);
    }
  } catch (_) { sid = Math.random().toString(36).slice(2); }

  var apiBase = DEFAULT_API;
  var path = location.pathname;

  function send(ev, ms, target) {
    try {
      var body = JSON.stringify({
        ct: token, sid: sid, e: ev, p: path, c: campaign,
        r: ev === 'pv' ? (document.referrer || '').slice(0, 300) : '',
        ms: ms || 0, t: target || ''
      });
      // text/plain keeps this a "simple" CORS request (no preflight); the server parses JSON itself.
      var blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
      if (navigator.sendBeacon && navigator.sendBeacon(apiBase + '/api/t', blob)) return;
      fetch(apiBase + '/api/t', { method: 'POST', body: body, keepalive: true,
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' } }).catch(function () {});
    } catch (_) { /* best effort only */ }
  }

  // ---- visible-time heartbeat ---------------------------------------------
  var counted = 0;          // ms already reported for this page
  var lastTick = null;      // timestamp since which the page has been visible, or null when hidden

  function beat() {
    if (lastTick === null || counted >= PAGE_CAP_MS) { lastTick = null; return; }
    var now = Date.now();
    var d = Math.min(now - lastTick, HEARTBEAT_MS + 5000, PAGE_CAP_MS - counted);
    lastTick = now;
    if (d >= 1000) { counted += d; send('hb', d); }
  }
  function onVisibility() {
    if (document.visibilityState === 'visible') {
      if (lastTick === null) lastTick = Date.now();
    } else {
      beat();
      lastTick = null;
    }
  }

  // ---- ticket / Reserve click detection ------------------------------------
  var TICKET_HOSTS = /(^|\.)(billetreduc\.com|eventbrite\.[a-z.]+|helloasso\.com|weezevent\.com|shotgun\.live|fnacspectacles\.com|ticketmaster\.[a-z.]+|seetickets\.[a-z.]+|dice\.fm|tickettailor\.com|bookingshake\.com|tickets?\.[a-z0-9.-]+|billetterie\.[a-z0-9.-]+)$/i;
  var TICKET_WORDS = /\b(reserve|reserv[ée]r?|book(?:\s+now)?|tickets?|billets?|buy)\b/i;

  function hostOf(url) {
    try { return new URL(url, location.href).hostname.toLowerCase(); } catch (_) { return ''; }
  }
  // /r.html?kind=show&id=..&url=<ticket url> is our outbound redirect: the real target is in url=
  function resolveTarget(a) {
    var href = a.getAttribute('href') || '';
    var u;
    try { u = new URL(href, location.href); } catch (_) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    if (u.hostname === location.hostname && /\/r\.html$/.test(u.pathname)) {
      var dest = u.searchParams.get('url') || '';
      var h = hostOf(dest);
      return h ? { host: h, viaRedirect: true } : null;
    }
    return { host: u.hostname.toLowerCase(), viaRedirect: false };
  }
  function isReserveClick(a) {
    var t = resolveTarget(a);
    if (!t) return null;
    var marked = a.hasAttribute('data-pc-reserve') || /(^|\s)(reserve|btn-reserve|ticket-btn|featured-card-btn)(\s|$)/.test(a.className || '');
    var sameSite = t.host === location.hostname;
    if (sameSite && !marked) return null;                     // internal navigation is not a reservation
    if (TICKET_HOSTS.test(t.host) || t.viaRedirect || marked) return t.host;
    return TICKET_WORDS.test((a.textContent || '').slice(0, 80)) ? t.host : null;   // outbound "Get tickets" etc.
  }
  function onClick(ev) {
    try {
      var el = ev.target;
      var a = el && el.closest ? el.closest('a[href]') : null;
      if (!a) return;
      var host = isReserveClick(a);
      if (host) send('click', 0, host);
    } catch (_) { /* never interfere with navigation */ }
  }

  // ---- start (API base from /api-config.json, same source track.js uses) ----
  function start() {
    send('pv', 0, '');
    document.addEventListener('click', onClick, true);
    document.addEventListener('auxclick', onClick, true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', function () { beat(); lastTick = null; });
    if (document.visibilityState === 'visible') lastTick = Date.now();
    setInterval(function () { if (document.visibilityState === 'visible') beat(); }, HEARTBEAT_MS);
  }
  fetch('/api-config.json', { cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .catch(function () { return {}; })
    .then(function (c) {
      if (c && typeof c.api === 'string' && /^https?:\/\//.test(c.api)) apiBase = c.api.replace(/\/+$/, '');
      start();
    });
})();
