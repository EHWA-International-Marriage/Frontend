// Firebase A/B Testing: Remote Config picks the variant, Analytics reports which one converted.
// Elements marked data-ab="<param>" get that Remote Config text; the HTML text stays as the default/fallback.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import { getRemoteConfig, fetchAndActivate, getValue } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-remote-config.js';
import { getAnalytics, logEvent } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-analytics.js';

const config = __FIREBASE_CONFIG__; // set by scripts/build.mjs from FIREBASE_CONFIG; empty = A/B test off
if (config.apiKey) {
  try {
    const app = initializeApp(config);
    const analytics = getAnalytics(app);
    const rc = getRemoteConfig(app);
    rc.settings.minimumFetchIntervalMillis = 3600000;
    const nodes = [...document.querySelectorAll('[data-ab]')];
    rc.defaultConfig = Object.fromEntries(nodes.map(n => [n.dataset.ab, n.textContent]));
    await fetchAndActivate(rc);
    nodes.forEach(n => { n.textContent = getValue(rc, n.dataset.ab).asString(); });
    // Goals to pick in the Firebase A/B Testing console
    document.addEventListener('click', e => { if (e.target.closest('a[href="/consult/"]')) logEvent(analytics, 'consult_click'); });
    window.addEventListener('consult:submitted', () => logEvent(analytics, 'consult_submit'));
  } catch (e) { console.warn('A/B test off:', e); } // the page works with its default text
}
