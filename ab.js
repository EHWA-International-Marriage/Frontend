// Firebase A/B Testing: Remote Config picks the variant, Analytics reports which one converted.
// Elements marked data-ab="<param>" get that Remote Config text; the HTML text stays as the default/fallback.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-app.js';
import { getRemoteConfig, ensureInitialized, fetchAndActivate, getValue } from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-remote-config.js';
import { getAnalytics, logEvent } from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-analytics.js';

const config = __FIREBASE_CONFIG__; // set by scripts/build.mjs from FIREBASE_CONFIG; empty = A/B test off

if (config.apiKey) {
  const app = initializeApp(config);
  // Attach the experiment info the SDK passes to gtag onto every event. Must run before getAnalytics().
  window.dataLayer = window.dataLayer || [];
  // Kept for the tab session: /consult/ sends consult_click before the SDK has passed the info again
  const expProps = JSON.parse(sessionStorage.getItem('ab_exp') || '{}');
  window.gtag = function (cmd, name, params) {
    if (cmd === 'config' && params?.user_properties) {
      Object.assign(expProps, params.user_properties);
      sessionStorage.setItem('ab_exp', JSON.stringify(expProps));
    }
    if (cmd === 'event' && Object.keys(expProps).length) {
      arguments[2] = { ...params, user_properties: { ...expProps, ...params?.user_properties } };
    }
    window.dataLayer.push(arguments);
  };

  const analytics = getAnalytics(app);

  // Goals first, so they are recorded even if Remote Config fails.
  // The click is only flagged; it is sent on /consult/ because a send during navigation gets cut off.
  const CLICK_FLAG = 'ab_consult_click';
  document.addEventListener('click', e => {
    if (e.target.closest('a[href="/consult/"]')) sessionStorage.setItem(CLICK_FLAG, '1');
  });
  let ab = {}; // variant labels, passed on each event: values set with gtag('set') did not reach the events
  window.addEventListener('consult:submitted', () => logEvent(analytics, 'consult_submit', ab));

  let rc;
  const tagVariants = () => {
    ab = {
      ab_variant: 'lead_text:' + getValue(rc, 'hero_lead_variant').asString(),
      ab_cta: 'cta_text:' + getValue(rc, 'hero_cta_variant').asString(),
    };
  };
  const nodes = [...document.querySelectorAll('[data-ab]')];
  try {
    rc = getRemoteConfig(app);
    rc.settings.minimumFetchIntervalMillis = 3600000;
    rc.defaultConfig = {
      ...Object.fromEntries(nodes.map(n => [n.dataset.ab, n.textContent.trim()])),
      // Variant labels (A/B/C) are set per variant in the console; Remote Config exposes no variant id of its own
      hero_lead_variant: 'none',
      hero_cta_variant: 'none',
    };
    await ensureInitialized(rc); // cached values only, no network: what the visitor saw on the previous page
    tagVariants();
  } catch (e) {
    console.warn('A/B variant unknown:', e);
  }

  if (location.pathname === '/consult/' && sessionStorage.getItem(CLICK_FLAG)) {
    sessionStorage.removeItem(CLICK_FLAG);
    logEvent(analytics, 'consult_click', ab);
  }

  try {
    await fetchAndActivate(rc);
    nodes.forEach(n => { n.textContent = getValue(rc, n.dataset.ab).asString(); });
    tagVariants();
  } catch (e) {
    console.warn('A/B test off:', e); // the page works with its default text
  }
}
