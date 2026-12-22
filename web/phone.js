// Phone setup page logic (served by the hub at http://<pc>:8765/phone#key=...)
(() => {
  'use strict';
  const root = document.getElementById('setup');
  const $ = (id) => document.getElementById(id);
  const httpsPort = root.dataset.httpsPort;
  const httpsOn = root.dataset.httpsOn === 'true';
  const hashKey = new URLSearchParams(location.hash.slice(1)).get('key');
  let key = hashKey || '';
  try {
    if (hashKey) localStorage.setItem('tb.setupKey', hashKey);
    else key = localStorage.getItem('tb.setupKey') || '';
  } catch (e) { /* private mode */ }

  const host = location.hostname;
  const pair = key ? '#pair=' + encodeURIComponent(key) : '';
  // CA fingerprint: from the QR code (trusted: it was on your PC's screen), else the one this page was served with.
  const fp = (new URLSearchParams(location.hash.slice(1)).get('fp') || root.dataset.fp || '').toLowerCase();
  const isAndroid = /Android/.test(navigator.userAgent);
  if (isAndroid && root.dataset.apk === 'true' && httpsOn && fp && key) {
    const q = new URLSearchParams({ host, port: httpsPort, http: root.dataset.httpPort, key, fp, name: root.dataset.pc || '' });
    const fallback = encodeURIComponent(`http://${location.host}/TaskBridge.apk`);
    $('open-app').href = `intent://pair?${q}#Intent;scheme=taskbridge;package=app.taskbridge.android;S.browser_fallback_url=${fallback};end`;
    $('android-app').hidden = false;
  }
  $('pc-name').textContent = root.dataset.pc || 'your PC';
  $('code').textContent = key || 'scan the QR code on your PC to fill this in';
  $('open-secure').href = `https://${host}:${httpsPort}/${pair}`;
  $('open-basic').href = `http://${location.host}/${pair}`;

  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document)) $('howto-ios').open = true;
  else if (/Android/.test(ua)) $('howto-android').open = true;

  if (!httpsOn) {
    $('step-cert').hidden = true;
    $('step-open').hidden = true;
    document.querySelector('.lead').textContent = 'Secure mode is not available on your PC right now, so use basic mode below.';
  }

  async function check() {
    const out = $('check-result');
    out.className = 'result';
    out.textContent = 'Checking…';
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    try {
      // Succeeds only if the phone trusts the PC's certificate.
      await fetch(`https://${host}:${httpsPort}/api/ping`, { mode: 'no-cors', cache: 'no-store', signal: ctl.signal });
      out.className = 'result good';
      out.textContent = '✓ Your phone trusts your PC. Go to step 2.';
      $('step-cert').classList.add('done');
      return true;
    } catch (e) {
      out.className = 'result bad';
      out.textContent = 'Not trusted yet. Finish step 1, then check again.';
      return false;
    } finally {
      clearTimeout(t);
    }
  }
  $('check').addEventListener('click', check);
  if (httpsOn) check().then((ok) => { if (!ok) $('check-result').textContent = ''; });
})();
