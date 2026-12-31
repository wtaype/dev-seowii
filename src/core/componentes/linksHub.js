// src/core/componentes/linksHub.js
// ⚡ Motor compartido del Hub de Links Directos Pro (Cloudflare + Firebase + App Check + APIs)
// Soporta múltiples perfiles en localStorage (0 IDs reales quemados), sincronización viva entre / y /aprender,
// exportación/importación JSON y estados visuales ready/partial/fallback.

import { getls, savels } from '@widev/storage.js';
import { wicopy } from '@widev/copy.js';
import { EMPTY_PROFILE, resolveHubUrl } from '@servicios/linksHubData.js';

const LS_HUB = 'dev_links_hub_v2';
const LS_OLD_CF = 'dev_aprender_cf';
const LS_OLD_CFB = 'dev_aprender_cfb';
const HUB_EVENT = 'dv-linkshub-sync';

function cleanVal(key, val) {
  const s = String(val || '').trim();
  if (key === 'dom') {
    return s.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  }
  if (key === 'cf' || key === 'zone') {
    return s.replace(/[^a-z0-9]/gi, '');
  }
  if (key === 'proj' || key === 'fb' || key === 'recapKey') {
    return s.replace(/[^a-z0-9-_]/gi, '');
  }
  return s;
}

function normalizeProfile(raw = {}) {
  const out = { ...EMPTY_PROFILE };
  for (const k of Object.keys(EMPTY_PROFILE)) {
    out[k] = cleanVal(k, raw?.[k] || '');
  }
  return out;
}

function loadHubState() {
  const saved = getls(LS_HUB);
  if (saved && typeof saved === 'object' && saved.current) {
    return {
      current: normalizeProfile(saved.current),
      activeProfile: String(saved.activeProfile || ''),
      profiles: saved.profiles && typeof saved.profiles === 'object' ? saved.profiles : {},
      tab: String(saved.tab || 'cf'),
      optsOpen: Boolean(saved.optsOpen)
    };
  }

  // Migración automática desde claves anteriores de /aprender
  const oldCf = getls(LS_OLD_CF) || {};
  const oldCfb = getls(LS_OLD_CFB) || {};
  const migrated = normalizeProfile({
    proj: oldCfb.proj || '',
    fb: oldCfb.fb || '',
    cf: oldCf.id || '',
    dom: oldCf.dom || '',
    zone: '',
    recapKey: ''
  });

  const state = {
    current: migrated,
    activeProfile: '',
    profiles: {},
    tab: 'cf',
    optsOpen: false
  };
  saveHubState(state, false);
  return state;
}

function saveHubState(state, broadcast = true) {
  savels(LS_HUB, state, null);
  // Espejo retrocompatible para cualquier otro módulo que lea dev_aprender_cf / cfb
  savels(LS_OLD_CF, { id: state.current.cf, dom: state.current.dom }, null);
  savels(LS_OLD_CFB, { proj: state.current.proj, fb: state.current.fb }, null);
  if (broadcast && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(HUB_EVENT, { detail: state }));
  }
}

function parseI18n(el) {
  try {
    return JSON.parse(el?.dataset.i18nLh || '{}');
  } catch {
    return {};
  }
}

function syncHubInstance(root, state) {
  const i18n = parseI18n(root);
  const vals = state.current;

  // 1. Inputs
  root.querySelectorAll('[data-lh-input]').forEach((inp) => {
    const key = inp.dataset.lhInput;
    if (key && inp.value !== (vals[key] || '')) {
      inp.value = vals[key] || '';
    }
  });

  // 2. Selector de perfiles guardados
  const select = root.querySelector('[data-lh-profile-select]');
  if (select) {
    const names = Object.keys(state.profiles).sort((a, b) => a.localeCompare(b));
    const optsHtml = [
      `<option value="">${escapeHtml(i18n.profileNone || '— Perfil actual —')}</option>`,
      ...names.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`)
    ].join('');
    select.innerHTML = optsHtml;
    select.value = state.activeProfile && state.profiles[state.activeProfile] ? state.activeProfile : '';
  }

  // 3. Botón eliminar perfil
  const delBtn = root.querySelector('[data-lh-action="delete-profile"]');
  if (delBtn) {
    delBtn.disabled = !(state.activeProfile && state.profiles[state.activeProfile]);
  }

  // 4. Panel de campos opcionales (solo en variante compacta si tiene toggle)
  const optToggle = root.querySelector('[data-lh-action="toggle-opts"]');
  const optPane = root.querySelector('[data-lh-opts-pane]');
  if (optToggle && optPane) {
    optPane.hidden = !state.optsOpen;
    optToggle.setAttribute('aria-expanded', String(state.optsOpen));
  }

  // 5. Pestañas (variante compacta)
  const tabBtns = [...root.querySelectorAll('[data-lh-tab]')];
  if (tabBtns.length) {
    const validTab = tabBtns.some((b) => b.dataset.lhTab === state.tab) ? state.tab : tabBtns[0].dataset.lhTab;
    tabBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.lhTab === validTab));
    root.querySelectorAll('[data-lh-pane]').forEach((p) => {
      p.hidden = p.dataset.lhPane !== validTab;
    });
  }

  // 6. Resolución dinámica de URLs + estados visuales
  let readyCount = 0;
  let totalDynamic = 0;
  root.querySelectorAll('[data-lh-link]').forEach((wrap) => {
    const tpl = wrap.dataset.tpl || '';
    const acct = wrap.dataset.acct || '';
    const fallback = wrap.dataset.fallback || '#';
    const isDynamic = /\{(proj|cf|dom|fb|zone|recapKey)\}/.test(tpl);
    const { url, state: linkState, missing } = resolveHubUrl({ tpl, acct, fallback }, vals);

    if (isDynamic) {
      totalDynamic += 1;
      if (linkState === 'ready') readyCount += 1;
    }

    wrap.dataset.state = linkState;
    const anchor = wrap.querySelector('a');
    if (anchor) {
      anchor.href = url;
      if (linkState === 'ready') {
        anchor.title = url;
      } else {
        const missText = missing.join(', ');
        const prefix = linkState === 'partial'
          ? (i18n.tipPartial || 'Parcial')
          : (i18n.tipFallback || 'Falta ID');
        anchor.title = `${prefix} (${missText}) → ${url}`;
      }
    }
    const copyBtn = wrap.querySelector('[data-lh-copy-url]');
    if (copyBtn) copyBtn.dataset.lhCopyUrl = url;
  });

  // 7. Contador de estado
  const statusEl = root.querySelector('[data-lh-status]');
  if (statusEl) {
    const txt = (i18n.readyFmt || '{r}/{t} links listos')
      .replace('{r}', String(readyCount))
      .replace('{t}', String(totalDynamic));
    statusEl.textContent = txt;
    statusEl.dataset.state = readyCount === totalDynamic ? 'ok' : readyCount > 0 ? 'warn' : '';
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function flashMsg(root, text) {
  const el = root.querySelector('[data-lh-status]');
  if (!el || !text) return;
  const prev = el.textContent;
  el.textContent = text;
  el.dataset.state = 'ok';
  setTimeout(() => {
    syncHubInstance(root, loadHubState());
  }, 1500);
  if (prev === text) return;
}

function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

function bindHubInstance(root) {
  if (!root || root.dataset.lhReady === '1') return;
  root.dataset.lhReady = '1';

  const i18n = parseI18n(root);

  // Inputs de IDs
  root.querySelectorAll('[data-lh-input]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const state = loadHubState();
      const key = inp.dataset.lhInput;
      if (!key) return;
      state.current[key] = cleanVal(key, inp.value);
      if (state.activeProfile && state.profiles[state.activeProfile]) {
        state.profiles[state.activeProfile] = { ...state.current };
      }
      saveHubState(state, true);
    });
  });

  // Cambio de perfil guardado
  const select = root.querySelector('[data-lh-profile-select]');
  select?.addEventListener('change', () => {
    const state = loadHubState();
    const name = select.value;
    if (name && state.profiles[name]) {
      state.activeProfile = name;
      state.current = normalizeProfile(state.profiles[name]);
    } else {
      state.activeProfile = '';
    }
    saveHubState(state, true);
  });

  // Acciones por delegación
  root.addEventListener('click', (e) => {
    // 1. Pestañas
    const tabBtn = e.target.closest('[data-lh-tab]');
    if (tabBtn) {
      const state = loadHubState();
      state.tab = tabBtn.dataset.lhTab || 'cf';
      saveHubState(state, true);
      return;
    }

    // 2. Copiar URL individual
    const copyBtn = e.target.closest('[data-lh-copy-url]');
    if (copyBtn) {
      const url = copyBtn.dataset.lhCopyUrl;
      if (url) wicopy(url, copyBtn, i18n.copiedUrl || 'URL copiada');
      return;
    }

    // 3. Alt + clic en el link para copiar sin abrir pestaña
    const linkA = e.target.closest('.dv-lh-link-a');
    if (linkA && e.altKey) {
      e.preventDefault();
      wicopy(linkA.href, linkA, i18n.copiedUrl || 'URL copiada');
      return;
    }

    const actBtn = e.target.closest('[data-lh-action]');
    if (!actBtn) return;
    const act = actBtn.dataset.lhAction;
    const state = loadHubState();

    if (act === 'toggle-opts') {
      state.optsOpen = !state.optsOpen;
      saveHubState(state, true);
      return;
    }

    if (act === 'save-profile') {
      const suggested = state.activeProfile || state.current.proj || state.current.dom || '';
      const name = window.prompt(i18n.promptSave || 'Nombre del perfil (ej. mi-proyecto):', suggested);
      const cleanName = String(name || '').trim();
      if (!cleanName) return;
      state.profiles[cleanName] = { ...state.current };
      state.activeProfile = cleanName;
      saveHubState(state, true);
      flashMsg(root, i18n.msgSaved || 'Perfil guardado');
      return;
    }

    if (act === 'delete-profile') {
      const active = state.activeProfile;
      if (!active || !state.profiles[active]) return;
      const ok = window.confirm((i18n.confirmDelete || '¿Eliminar perfil "{name}"?').replace('{name}', active));
      if (!ok) return;
      delete state.profiles[active];
      state.activeProfile = '';
      saveHubState(state, true);
      flashMsg(root, i18n.msgDeleted || 'Perfil eliminado');
      return;
    }

    if (act === 'reset-ids') {
      state.current = { ...EMPTY_PROFILE };
      state.activeProfile = '';
      saveHubState(state, true);
      flashMsg(root, i18n.msgCleared || 'IDs limpiados');
      return;
    }

    if (act === 'export-profiles') {
      downloadJson({ version: 2, exportedAt: new Date().toISOString(), ...state }, 'dev-seowii-perfiles.json');
      flashMsg(root, i18n.msgExported || 'Perfiles exportados');
      return;
    }

    if (act === 'import-profiles') {
      root.querySelector('[data-lh-file]')?.click();
    }
  });

  // Importar JSON de perfiles
  const fileInp = root.querySelector('[data-lh-file]');
  fileInp?.addEventListener('change', async () => {
    const file = fileInp.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const state = loadHubState();
      if (parsed?.profiles && typeof parsed.profiles === 'object') {
        for (const [name, p] of Object.entries(parsed.profiles)) {
          const cleanName = String(name || '').trim();
          if (cleanName) state.profiles[cleanName] = normalizeProfile(p);
        }
      }
      if (parsed?.current) {
        state.current = normalizeProfile(parsed.current);
      }
      if (parsed?.activeProfile && state.profiles[parsed.activeProfile]) {
        state.activeProfile = parsed.activeProfile;
      }
      saveHubState(state, true);
      flashMsg(root, i18n.msgImported || 'Perfiles importados');
    } catch {
      flashMsg(root, i18n.msgImportErr || 'JSON inválido');
    } finally {
      fileInp.value = '';
    }
  });

  // Sync inicial
  syncHubInstance(root, loadHubState());
}

function syncCfEmailHelpers(state) {
  const vals = state.current;
  document.querySelectorAll('[data-cf-email-inp]').forEach((inp) => {
    const key = inp.dataset.cfEmailInp;
    if (key && inp.value !== (vals[key] || '')) {
      inp.value = vals[key] || '';
    }
  });
  document.querySelectorAll('[data-cf-email-link]').forEach((a) => {
    const tpl = a.dataset.tpl || '';
    const acct = a.dataset.acct || '';
    const fallback = a.dataset.fallback || 'https://dash.cloudflare.com/';
    const { url } = resolveHubUrl({ tpl, acct, fallback }, vals);
    a.href = url;
    a.title = url;
  });
}

function bindCfEmailInputs() {
  document.querySelectorAll('[data-cf-email-inp]').forEach((inp) => {
    if (inp.dataset.cfBound === '1') return;
    inp.dataset.cfBound = '1';
    inp.addEventListener('input', () => {
      const state = loadHubState();
      const key = inp.dataset.cfEmailInp;
      if (!key) return;
      state.current[key] = cleanVal(key, inp.value);
      if (state.activeProfile && state.profiles[state.activeProfile]) {
        state.profiles[state.activeProfile] = { ...state.current };
      }
      saveHubState(state, true);
    });
  });
}

export function initLinksHub() {
  if (typeof document === 'undefined') return;
  const hubs = document.querySelectorAll('[data-links-hub]');
  hubs.forEach(bindHubInstance);
  bindCfEmailInputs();
  const state = loadHubState();
  hubs.forEach((h) => syncHubInstance(h, state));
  syncCfEmailHelpers(state);
}

if (typeof window !== 'undefined' && !window.__dvLinksHubBound) {
  window.__dvLinksHubBound = true;
  window.addEventListener(HUB_EVENT, (e) => {
    const state = e.detail || loadHubState();
    document.querySelectorAll('[data-links-hub]').forEach((h) => syncHubInstance(h, state));
    syncCfEmailHelpers(state);
  });
  document.addEventListener('astro:page-load', initLinksHub);
}

initLinksHub();
