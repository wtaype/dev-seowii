// src/core/servicios/linksHubData.js
// 🔗 Fuente única de verdad para el Hub de Links Directos (Cloudflare + Firebase + App Check + APIs)
// Cero IDs reales quemados: todas las URLs se arman en cliente con los datos del desarrollador.

export const HUB_GROUPS = [
  { id: 'cf', icono: 'fa-solid fa-cloud', tone: 'cf' },
  { id: 'fb', icono: 'fa-solid fa-fire', tone: 'fb' },
  { id: 'ac', icono: 'fa-solid fa-shield-halved', tone: 'ac' },
  { id: 'api', icono: 'fa-solid fa-bolt', tone: 'api' }
];

export const HUB_LINKS = [
  // ── CLOUDFLARE (9) ──
  {
    id: 'btnWorkers',
    group: 'cf',
    icono: 'fa-solid fa-cloud-bolt',
    tpl: 'https://dash.cloudflare.com/{cf}/workers-and-pages',
    fallback: 'https://dash.cloudflare.com/'
  },
  {
    id: 'btnRedeploy',
    group: 'cf',
    icono: 'fa-solid fa-rotate',
    tpl: 'https://dash.cloudflare.com/{cf}/workers/services/view/{proj}/production/settings',
    acct: 'https://dash.cloudflare.com/{cf}/workers-and-pages',
    fallback: 'https://dash.cloudflare.com/'
  },
  {
    id: 'btnAnalytics',
    group: 'cf',
    icono: 'fa-solid fa-chart-line',
    tpl: 'https://dash.cloudflare.com/{cf}/web-analytics/sites',
    fallback: 'https://dash.cloudflare.com/'
  },
  {
    id: 'btnEmail',
    group: 'cf',
    icono: 'fa-solid fa-envelope',
    tpl: 'https://dash.cloudflare.com/{cf}/email-service/routing',
    fallback: 'https://dash.cloudflare.com/'
  },
  {
    id: 'btnAddRoutingEmails',
    group: 'cf',
    icono: 'fa-solid fa-user-plus',
    tpl: 'https://dash.cloudflare.com/{cf}/email-service/routing/destination-addresses?page=1',
    fallback: 'https://dash.cloudflare.com/'
  },
  {
    id: 'btnCustomContacto',
    group: 'cf',
    icono: 'fa-solid fa-at',
    tpl: 'https://dash.cloudflare.com/{cf}/email-service/routing/{zone}/routing-rules/new',
    acct: 'https://dash.cloudflare.com/{cf}/email-service/routing',
    fallback: 'https://dash.cloudflare.com/'
  },
  {
    id: 'btnR2',
    group: 'cf',
    icono: 'fa-solid fa-key',
    tpl: 'https://dash.cloudflare.com/{cf}/r2/api-tokens',
    fallback: 'https://dash.cloudflare.com/'
  },
  {
    id: 'btnD1Create',
    group: 'cf',
    icono: 'fa-solid fa-database',
    tpl: 'https://dash.cloudflare.com/{cf}/workers/d1/create',
    fallback: 'https://dash.cloudflare.com/'
  },
  {
    id: 'btnPurgeCache',
    group: 'cf',
    icono: 'fa-solid fa-broom',
    tpl: 'https://dash.cloudflare.com/{cf}/{dom}/caching/configuration',
    acct: 'https://dash.cloudflare.com/{cf}/domains',
    fallback: 'https://dash.cloudflare.com/'
  },

  // ── FIREBASE (5) ──
  {
    id: 'btnFbRules',
    group: 'fb',
    icono: 'fa-solid fa-shield-halved',
    tpl: 'https://console.firebase.google.com/u/0/project/{fb}/firestore/databases/-default-/security/rules',
    fallback: 'https://console.firebase.google.com/'
  },
  {
    id: 'btnFirestore',
    group: 'fb',
    icono: 'fa-solid fa-database',
    tpl: 'https://console.firebase.google.com/u/0/project/{fb}/firestore',
    fallback: 'https://console.firebase.google.com/'
  },
  {
    id: 'btnAuth',
    group: 'fb',
    icono: 'fa-solid fa-users',
    tpl: 'https://console.firebase.google.com/u/0/project/{fb}/authentication/users',
    fallback: 'https://console.firebase.google.com/'
  },
  {
    id: 'btnAuthDomains',
    group: 'fb',
    icono: 'fa-solid fa-globe',
    tpl: 'https://console.firebase.google.com/u/0/project/{fb}/authentication/settings',
    fallback: 'https://console.firebase.google.com/'
  },
  {
    id: 'btnAppCheckProducts',
    group: 'fb',
    icono: 'fa-solid fa-lock',
    tpl: 'https://console.firebase.google.com/u/0/project/{fb}/appcheck/products',
    fallback: 'https://console.firebase.google.com/'
  },

  // ── APP CHECK / reCAPTCHA (5) ──
  {
    id: 'btnRecapCreate',
    group: 'ac',
    icono: 'fa-solid fa-plus',
    tpl: 'https://www.google.com/recaptcha/admin/create',
    fallback: 'https://www.google.com/recaptcha/admin/create'
  },
  {
    id: 'btnRecapPanel',
    group: 'ac',
    icono: 'fa-solid fa-shield',
    tpl: 'https://console.cloud.google.com/security/recaptcha?project={fb}',
    fallback: 'https://console.cloud.google.com/security/recaptcha'
  },
  {
    id: 'btnRecapKeys',
    group: 'ac',
    icono: 'fa-solid fa-pen-to-square',
    tpl: 'https://console.cloud.google.com/security/recaptcha/keys?project={fb}',
    fallback: 'https://console.cloud.google.com/security/recaptcha/keys'
  },
  {
    id: 'btnRecapDomain',
    group: 'ac',
    icono: 'fa-solid fa-earth-americas',
    tpl: 'https://console.cloud.google.com/security/recaptcha/{recapKey}/overview?project={fb}',
    acct: 'https://console.cloud.google.com/security/recaptcha/keys?project={fb}',
    fallback: 'https://console.cloud.google.com/security/recaptcha'
  },
  {
    id: 'btnAppCheckApps',
    group: 'ac',
    icono: 'fa-solid fa-bug',
    tpl: 'https://console.firebase.google.com/u/0/project/{fb}/appcheck/apps',
    fallback: 'https://console.firebase.google.com/'
  },

  // ── APIs GOOGLE & GEMINI (3) ──
  {
    id: 'btnPsDocs',
    group: 'api',
    icono: 'fa-solid fa-gauge-high',
    tpl: 'https://developers.google.com/speed/docs/insights/v5/get-started',
    fallback: 'https://developers.google.com/speed/docs/insights/v5/get-started'
  },
  {
    id: 'btnPsCloud',
    group: 'api',
    icono: 'fa-solid fa-cloud',
    tpl: 'https://console.cloud.google.com/apis/library/pagespeedonline.googleapis.com?project={fb}',
    fallback: 'https://console.cloud.google.com/apis/library/pagespeedonline.googleapis.com'
  },
  {
    id: 'btnGeminiKeys',
    group: 'api',
    icono: 'fa-solid fa-wand-magic-sparkles',
    tpl: 'https://aistudio.google.com/api-keys',
    fallback: 'https://aistudio.google.com/api-keys'
  }
];

export const CF_EMAIL_LINKS = [
  {
    id: 'btnEmail',
    icono: 'fa-solid fa-envelope',
    tone: 'cf',
    tpl: 'https://dash.cloudflare.com/{cf}/email-service/routing',
    fallback: 'https://dash.cloudflare.com/'
  },
  {
    id: 'btnAddRoutingEmails',
    icono: 'fa-solid fa-user-plus',
    tone: 'cf',
    tpl: 'https://dash.cloudflare.com/{cf}/email-service/routing/destination-addresses?page=1',
    fallback: 'https://dash.cloudflare.com/'
  },
  {
    id: 'btnCustomContacto',
    icono: 'fa-solid fa-at',
    tone: 'cf',
    tpl: 'https://dash.cloudflare.com/{cf}/email-service/routing/{zone}/routing-rules/new',
    acct: 'https://dash.cloudflare.com/{cf}/email-service/routing',
    fallback: 'https://dash.cloudflare.com/'
  },
  {
    id: 'btnDns',
    icono: 'fa-solid fa-network-wired',
    tone: 'cf',
    tpl: 'https://dash.cloudflare.com/{cf}/{dom}/dns/records',
    acct: 'https://dash.cloudflare.com/{cf}/domains',
    fallback: 'https://dash.cloudflare.com/'
  },
  {
    id: 'btnWorkers',
    icono: 'fa-solid fa-cloud-bolt',
    tone: 'cf',
    tpl: 'https://dash.cloudflare.com/{cf}/workers-and-pages',
    fallback: 'https://dash.cloudflare.com/'
  },
  {
    id: 'btnResend',
    icono: 'fa-solid fa-globe',
    tone: 'api',
    tpl: 'https://resend.com/domains',
    fallback: 'https://resend.com/domains'
  },
  {
    id: 'btnResendKeys',
    icono: 'fa-solid fa-key',
    tone: 'api',
    tpl: 'https://resend.com/api-keys',
    fallback: 'https://resend.com/api-keys'
  }
];

export const EMPTY_PROFILE = {
  proj: '',
  cf: '',
  dom: '',
  fb: '',
  zone: '',
  recapKey: ''
};

/**
 * Resuelve placeholders dinámicos en un template URL y devuelve si quedó completo o cayó a fallback.
 * @returns {{ url: string, state: 'ready' | 'partial' | 'fallback', missing: string[] }}
 */
export function resolveHubUrl({ tpl = '', acct = '', fallback = '#' }, values = {}) {
  const vars = {
    proj: String(values.proj || '').trim(),
    cf: String(values.cf || '').trim(),
    dom: String(values.dom || '').trim(),
    fb: String(values.fb || '').trim() || String(values.proj || '').trim(),
    zone: String(values.zone || '').trim(),
    recapKey: String(values.recapKey || '').trim()
  };

  const replaceTokens = (str) =>
    str.replace(/\{(proj|cf|dom|fb|zone|recapKey)\}/g, (_, k) => vars[k] || '');

  const required = [...tpl.matchAll(/\{(proj|cf|dom|fb|zone|recapKey)\}/g)].map((m) => m[1]);
  const missing = [...new Set(required.filter((k) => !vars[k]))];

  if (!missing.length) {
    return { url: replaceTokens(tpl), state: 'ready', missing: [] };
  }

  if (acct) {
    const acctReq = [...acct.matchAll(/\{(proj|cf|dom|fb|zone|recapKey)\}/g)].map((m) => m[1]);
    const acctMissing = acctReq.filter((k) => !vars[k]);
    if (!acctMissing.length) {
      return { url: replaceTokens(acct), state: 'partial', missing };
    }
  }

  return { url: fallback, state: 'fallback', missing };
}
