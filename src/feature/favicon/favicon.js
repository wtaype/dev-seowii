// src/feature/favicon/favicon.js
import { savels, getls } from '@widev/storage.js';
import { wicopy } from '@widev/copy.js';
import { openCropModal } from '@widev/cropper.js';
import {
  drawMasterIconCanvas,
  renderResizedCanvas,
  buildIcoBlob
} from './lib/icoEncoder.js';

const LS_KEY = 'dv_favicon_state_v1';

export function initFavicon() {
  const root = document.getElementById('dvFaviconView');
  if (!root || root.dataset.ready === '1') return;
  root.dataset.ready = '1';

  const i18n = JSON.parse(root.dataset.i18nFv || '{}');
  const $ = (id) => document.getElementById(id);

  const saved = getls(LS_KEY) || {};
  const state = {
    sourceMode: saved.sourceMode || 'image',
    iconText: saved.iconText || '⚡',
    textColor: saved.textColor || '#ffffff',
    shape: saved.shape || 'rounded',
    bgMode: saved.bgMode || 'solid',
    bgColor: saved.bgColor || '#0f172a',
    bgColor2: saved.bgColor2 || '#10b981',
    padding: saved.padding ?? 10,
    zoom: saved.zoom ?? 100,
    rotation: saved.rotation || '0',
    crisp: saved.crisp !== undefined ? Boolean(saved.crisp) : true,
    sizes: Array.isArray(saved.sizes) && saved.sizes.length ? saved.sizes : [16, 32, 48],
    tabTitle: saved.tabTitle || i18n.defaultTabTitle || 'Mi Sitio Web — Inicio'
  };

  let loadedImg = null;
  let lastIcoBlob = null;
  const masterCanvas = document.createElement('canvas');

  const setActive = (sel, attr, val) => {
    root.querySelectorAll(sel).forEach((el) => el.classList.toggle('is-active', el.dataset[attr] === String(val)));
  };

  const syncModeUI = () => {
    setActive('[data-fv-mode]', 'fvMode', state.sourceMode);
    if ($('fvImagePane')) $('fvImagePane').hidden = state.sourceMode !== 'image';
    if ($('fvTextPane')) $('fvTextPane').hidden = state.sourceMode !== 'text';
    if ($('fvCropBtn')) $('fvCropBtn').hidden = !loadedImg;
  };

  const syncBgUI = () => {
    setActive('[data-fv-bg]', 'fvBg', state.bgMode);
    if ($('fvBgColorsRow')) $('fvBgColorsRow').hidden = state.bgMode === 'transparent';
    if ($('fvBgColor2Wrap')) $('fvBgColor2Wrap').hidden = state.bgMode !== 'gradient';
  };

  const render = async () => {
    savels(LS_KEY, state);
    drawMasterIconCanvas(masterCanvas, state, loadedImg);

    const c16 = renderResizedCanvas(masterCanvas, 16, state.crisp);
    const c32 = renderResizedCanvas(masterCanvas, 32, state.crisp);
    const c48 = renderResizedCanvas(masterCanvas, 48, false);
    const c180 = renderResizedCanvas(masterCanvas, 180, false);

    const d16 = c16.toDataURL('image/png');
    if ($('fvTabImgLight')) $('fvTabImgLight').src = d16;
    if ($('fvTabImgDark')) $('fvTabImgDark').src = d16;
    if ($('fvPrev16')) $('fvPrev16').src = d16;
    if ($('fvPrev32')) $('fvPrev32').src = c32.toDataURL('image/png');
    if ($('fvPrev48')) $('fvPrev48').src = c48.toDataURL('image/png');
    if ($('fvPrev180')) $('fvPrev180').src = c180.toDataURL('image/png');

    try {
      const ico = await buildIcoBlob(masterCanvas, state.sizes, state.crisp);
      lastIcoBlob = ico.blob;
      if ($('fvIcoWeight')) $('fvIcoWeight').textContent = `${(ico.bytes / 1024).toFixed(1)} KB`;
    } catch (err) {
      console.warn('[favicon]', err);
    }
  };

  const loadFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        loadedImg = img;
        state.sourceMode = 'image';
        syncModeUI();
        render();
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  // Restaurar inputs
  if ($('fvIconText')) $('fvIconText').value = state.iconText;
  if ($('fvTextColor')) $('fvTextColor').value = state.textColor;
  if ($('fvBgColor')) $('fvBgColor').value = state.bgColor;
  if ($('fvBgColor2')) $('fvBgColor2').value = state.bgColor2;
  if ($('fvPadding')) $('fvPadding').value = String(state.padding);
  if ($('fvPadVal')) $('fvPadVal').textContent = `${state.padding}%`;
  if ($('fvZoom')) $('fvZoom').value = String(state.zoom);
  if ($('fvZoomVal')) $('fvZoomVal').textContent = `${state.zoom}%`;
  if ($('fvCrisp')) $('fvCrisp').checked = state.crisp;
  if ($('fvTabTitle')) $('fvTabTitle').value = state.tabTitle;
  root.querySelectorAll('[data-fv-tab-text]').forEach((el) => { el.textContent = state.tabTitle; });
  root.querySelectorAll('[data-fv-size]').forEach((chk) => {
    chk.checked = state.sizes.includes(Number(chk.dataset.fvSize));
  });

  setActive('[data-fv-shape]', 'fvShape', state.shape);
  setActive('[data-fv-rot]', 'fvRot', state.rotation);
  syncModeUI();
  syncBgUI();

  // Eventos de modo y controles
  root.querySelectorAll('[data-fv-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      state.sourceMode = b.dataset.fvMode;
      syncModeUI();
      render();
    })
  );

  root.querySelectorAll('[data-fv-shape]').forEach((b) =>
    b.addEventListener('click', () => {
      state.shape = b.dataset.fvShape;
      setActive('[data-fv-shape]', 'fvShape', state.shape);
      render();
    })
  );

  root.querySelectorAll('[data-fv-bg]').forEach((b) =>
    b.addEventListener('click', () => {
      state.bgMode = b.dataset.fvBg;
      syncBgUI();
      render();
    })
  );

  root.querySelectorAll('[data-fv-rot]').forEach((b) =>
    b.addEventListener('click', () => {
      state.rotation = b.dataset.fvRot;
      setActive('[data-fv-rot]', 'fvRot', state.rotation);
      render();
    })
  );

  root.querySelectorAll('[data-fv-size]').forEach((chk) =>
    chk.addEventListener('change', () => {
      const checked = [...root.querySelectorAll('[data-fv-size]:checked')].map((el) => Number(el.dataset.fvSize));
      state.sizes = checked.length ? checked : [32];
      render();
    })
  );

  $('fvIconText')?.addEventListener('input', (e) => { state.iconText = e.target.value; render(); });
  $('fvTextColor')?.addEventListener('input', (e) => { state.textColor = e.target.value; render(); });
  $('fvBgColor')?.addEventListener('input', (e) => { state.bgColor = e.target.value; render(); });
  $('fvBgColor2')?.addEventListener('input', (e) => { state.bgColor2 = e.target.value; render(); });
  $('fvCrisp')?.addEventListener('change', (e) => { state.crisp = e.target.checked; render(); });

  $('fvPadding')?.addEventListener('input', (e) => {
    state.padding = Number(e.target.value || 0);
    if ($('fvPadVal')) $('fvPadVal').textContent = `${state.padding}%`;
    render();
  });

  $('fvZoom')?.addEventListener('input', (e) => {
    state.zoom = Number(e.target.value || 100);
    if ($('fvZoomVal')) $('fvZoomVal').textContent = `${state.zoom}%`;
    render();
  });

  $('fvTabTitle')?.addEventListener('input', (e) => {
    state.tabTitle = e.target.value || i18n.defaultTabTitle || 'Web';
    root.querySelectorAll('[data-fv-tab-text]').forEach((el) => { el.textContent = state.tabTitle; });
    savels(LS_KEY, state);
  });

  // Subida, Drag & Drop y Ctrl + V
  $('fvPickBtn')?.addEventListener('click', (e) => { e.stopPropagation(); $('fvFileInput')?.click(); });
  $('fvCropBtn')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!loadedImg) return;
    const cropped = await openCropModal(loadedImg, { initialMode: 'circle', labels: i18n.cropLabels });
    if (cropped) {
      loadedImg = cropped;
      render();
    }
  });
  $('fvFileInput')?.addEventListener('change', (e) => loadFile(e.target.files?.[0]));
  $('fvClearBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    loadedImg = null;
    if ($('fvFileInput')) $('fvFileInput').value = '';
    syncModeUI();
    render();
  });

  const dropZone = $('fvDropZone');
  dropZone?.addEventListener('click', () => $('fvFileInput')?.click());
  dropZone?.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('is-drag'); });
  dropZone?.addEventListener('dragleave', () => dropZone.classList.remove('is-drag'));
  dropZone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('is-drag');
    loadFile(e.dataTransfer?.files?.[0]);
  });

  document.addEventListener('paste', (e) => {
    if (!document.getElementById('dvFaviconView')) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) loadFile(item.getAsFile());
  });

  // Descargas
  const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  $('fvDlIco')?.addEventListener('click', async () => {
    const ico = lastIcoBlob ? { blob: lastIcoBlob } : await buildIcoBlob(masterCanvas, state.sizes, state.crisp);
    downloadBlob(ico.blob, 'favicon.ico');
  });

  const dlPngSize = (sz, name) => {
    const c = renderResizedCanvas(masterCanvas, sz, false);
    c.toBlob((blob) => { if (blob) downloadBlob(blob, name); }, 'image/png');
  };

  $('fvDl180')?.addEventListener('click', () => dlPngSize(180, 'apple-touch-icon.png'));
  $('fvDl192')?.addEventListener('click', () => dlPngSize(192, 'icon-192.png'));
  $('fvDl512')?.addEventListener('click', () => dlPngSize(512, 'icon-512.png'));

  $('fvDlManifest')?.addEventListener('click', () => {
    const manifest = JSON.stringify({
      name: state.tabTitle || 'My Web App',
      short_name: (state.tabTitle || 'App').slice(0, 12),
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }
      ],
      theme_color: state.bgColor || '#0f172a',
      background_color: state.bgColor || '#0f172a',
      display: 'standalone'
    }, null, 2);
    downloadBlob(new Blob([manifest], { type: 'application/manifest+json' }), 'site.webmanifest');
  });

  $('fvCopyHtml')?.addEventListener('click', (e) => {
    const code = $('fvHtmlSnippet')?.textContent || '';
    wicopy(code, e.currentTarget, i18n.copiedMsg || '¡Copiado!');
  });

  render();
}

initFavicon();
