// src/feature/removebg/removebg.js
import { savels, getls } from '@widev/storage.js';
import { openCropModal } from '@widev/cropper.js';
import {
  runAiRemoval,
  sampleCornerColor,
  runChromaRemoval,
  renderStudioCanvas,
  BG_PRESETS
} from './lib/bgEngine.js';

const LS_KEY = 'dv_removebg_state_v1';

export function initRemovebg() {
  const root = document.getElementById('dvRemovebgView');
  if (!root || root.dataset.ready === '1') return;
  root.dataset.ready = '1';

  const i18n = JSON.parse(root.dataset.i18nRb || '{}');
  const $ = (id) => document.getElementById(id);
  const canvas = $('rbCanvas');

  const saved = getls(LS_KEY) || {};
  const state = {
    engine: saved.engine || 'ai',
    targetColor: saved.targetColor || '#ffffff',
    tolerance: saved.tolerance ?? 35,
    feather: saved.feather ?? 18,
    bgMode: saved.bgMode || 'transparent',
    bgColor: saved.bgColor || '#059669',
    bgColor2: saved.bgColor2 || '#064e3b',
    aspect: saved.aspect || 'original',
    padding: saved.padding ?? 4,
    shadow: saved.shadow ?? 0,
    sticker: saved.sticker ?? 0,
    stickerColor: saved.stickerColor || '#ffffff',
    brightness: saved.brightness ?? 100,
    contrast: saved.contrast ?? 100,
    saturate: saved.saturate ?? 100
  };

  let originalImg = null;
  let originalBlobOrUrl = null;
  let cutoutCanvas = null;
  let showOriginal = false;

  const setActive = (sel, attr, val) => {
    root.querySelectorAll(sel).forEach((el) => el.classList.toggle('is-active', el.dataset[attr] === String(val)));
  };

  const syncEngineUI = () => {
    setActive('[data-rb-engine]', 'rbEngine', state.engine);
    if ($('rbAiPane')) $('rbAiPane').hidden = state.engine !== 'ai';
    if ($('rbColorPane')) $('rbColorPane').hidden = state.engine !== 'color';
  };

  const syncBgUI = () => {
    setActive('[data-rb-bg]', 'rbBg', state.bgMode);
    const showColors = state.bgMode === 'solid' || state.bgMode === 'gradient';
    if ($('rbBgColorRow')) $('rbBgColorRow').hidden = !showColors;
    if ($('rbBgColor2Wrap')) $('rbBgColor2Wrap').hidden = state.bgMode !== 'gradient';
    if ($('rbGradDots')) $('rbGradDots').hidden = state.bgMode !== 'gradient';
  };

  const render = () => {
    savels(LS_KEY, state);
    if (!canvas) return;

    if (!originalImg) {
      canvas.hidden = true;
      if ($('rbEmptyHint')) $('rbEmptyHint').hidden = false;
      if ($('rbCropBtn')) $('rbCropBtn').hidden = true;
      return;
    }

    canvas.hidden = false;
    if ($('rbEmptyHint')) $('rbEmptyHint').hidden = true;
    if ($('rbCropBtn')) $('rbCropBtn').hidden = false;

    if (showOriginal) {
      renderStudioCanvas(canvas, originalImg, { ...state, bgMode: 'transparent', shadow: 0, sticker: 0, padding: 0 });
      return;
    }

    const activeCutout = state.engine === 'color'
      ? runChromaRemoval(originalImg, state.targetColor, state.tolerance, state.feather)
      : (cutoutCanvas || originalImg);

    renderStudioCanvas(canvas, activeCutout, state);
  };

  const loadFile = (file) => {
    if (!file) return;
    originalBlobOrUrl = file;
    cutoutCanvas = null;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        originalImg = img;
        state.targetColor = sampleCornerColor(img);
        if ($('rbTargetColor')) $('rbTargetColor').value = state.targetColor;
        if ($('rbStatusMsg')) $('rbStatusMsg').hidden = true;
        render();
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  // Restaurar valores
  if ($('rbTargetColor')) $('rbTargetColor').value = state.targetColor;
  if ($('rbTolerance')) $('rbTolerance').value = String(state.tolerance);
  if ($('rbTolVal')) $('rbTolVal').textContent = String(state.tolerance);
  if ($('rbFeather')) $('rbFeather').value = String(state.feather);
  if ($('rbFeatherVal')) $('rbFeatherVal').textContent = String(state.feather);
  if ($('rbBgColor1')) $('rbBgColor1').value = state.bgColor;
  if ($('rbBgColor2')) $('rbBgColor2').value = state.bgColor2;
  if ($('rbPadding')) $('rbPadding').value = String(state.padding);
  if ($('rbPadVal')) $('rbPadVal').textContent = `${state.padding}%`;
  if ($('rbShadow')) $('rbShadow').value = String(state.shadow);
  if ($('rbShadowVal')) $('rbShadowVal').textContent = String(state.shadow);
  if ($('rbSticker')) $('rbSticker').value = String(state.sticker);
  if ($('rbStickerVal')) $('rbStickerVal').textContent = `${state.sticker}px`;
  if ($('rbStickerColor')) $('rbStickerColor').value = state.stickerColor;
  if ($('rbBright')) $('rbBright').value = String(state.brightness);
  if ($('rbBrightVal')) $('rbBrightVal').textContent = `${state.brightness}%`;
  if ($('rbContrast')) $('rbContrast').value = String(state.contrast);
  if ($('rbContrastVal')) $('rbContrastVal').textContent = `${state.contrast}%`;
  if ($('rbSat')) $('rbSat').value = String(state.saturate);
  if ($('rbSatVal')) $('rbSatVal').textContent = `${state.saturate}%`;

  setActive('[data-rb-aspect]', 'rbAspect', state.aspect);
  syncEngineUI();
  syncBgUI();

  // Motores
  root.querySelectorAll('[data-rb-engine]').forEach((b) =>
    b.addEventListener('click', () => {
      state.engine = b.dataset.rbEngine;
      syncEngineUI();
      render();
    })
  );

  $('rbRunAiBtn')?.addEventListener('click', async () => {
    if (!originalBlobOrUrl) return;
    const status = $('rbStatusMsg');
    const btn = $('rbRunAiBtn');
    if (btn) btn.disabled = true;
    if (status) {
      status.hidden = false;
      status.textContent = `${i18n.aiLoading || 'Cargando IA'}... 0%`;
    }
    try {
      const bmp = await runAiRemoval(originalBlobOrUrl, (pct) => {
        if (status) status.textContent = `${i18n.aiLoading || 'Cargando IA'}... ${pct}%`;
      });
      cutoutCanvas = bmp;
      if (status) status.textContent = i18n.aiReady || '¡Fondo eliminado!';
      render();
    } catch (err) {
      console.warn('[removebg]', err);
      if (status) status.textContent = i18n.aiError || 'Error al cargar IA.';
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $('rbAutoCornerBtn')?.addEventListener('click', () => {
    if (!originalImg) return;
    state.targetColor = sampleCornerColor(originalImg);
    if ($('rbTargetColor')) $('rbTargetColor').value = state.targetColor;
    render();
  });

  $('rbTargetColor')?.addEventListener('input', (e) => { state.targetColor = e.target.value; render(); });
  $('rbTolerance')?.addEventListener('input', (e) => {
    state.tolerance = Number(e.target.value || 35);
    if ($('rbTolVal')) $('rbTolVal').textContent = String(state.tolerance);
    render();
  });
  $('rbFeather')?.addEventListener('input', (e) => {
    state.feather = Number(e.target.value || 18);
    if ($('rbFeatherVal')) $('rbFeatherVal').textContent = String(state.feather);
    render();
  });

  // Estudio
  root.querySelectorAll('[data-rb-bg]').forEach((b) =>
    b.addEventListener('click', () => {
      state.bgMode = b.dataset.rbBg;
      syncBgUI();
      render();
    })
  );

  root.querySelectorAll('[data-rb-preset]').forEach((b) =>
    b.addEventListener('click', () => {
      const pair = BG_PRESETS[b.dataset.rbPreset];
      if (!pair) return;
      state.bgColor = pair[0];
      state.bgColor2 = pair[1];
      if ($('rbBgColor1')) $('rbBgColor1').value = pair[0];
      if ($('rbBgColor2')) $('rbBgColor2').value = pair[1];
      render();
    })
  );

  root.querySelectorAll('[data-rb-aspect]').forEach((b) =>
    b.addEventListener('click', () => {
      state.aspect = b.dataset.rbAspect;
      setActive('[data-rb-aspect]', 'rbAspect', state.aspect);
      render();
    })
  );

  $('rbBgColor1')?.addEventListener('input', (e) => { state.bgColor = e.target.value; render(); });
  $('rbBgColor2')?.addEventListener('input', (e) => { state.bgColor2 = e.target.value; render(); });
  $('rbStickerColor')?.addEventListener('input', (e) => { state.stickerColor = e.target.value; render(); });

  const bindRange = (id, valId, key, suffix = '') => {
    $(id)?.addEventListener('input', (e) => {
      state[key] = Number(e.target.value || 0);
      if ($(valId)) $(valId).textContent = `${state[key]}${suffix}`;
      render();
    });
  };
  bindRange('rbPadding', 'rbPadVal', 'padding', '%');
  bindRange('rbShadow', 'rbShadowVal', 'shadow', '');
  bindRange('rbSticker', 'rbStickerVal', 'sticker', 'px');
  bindRange('rbBright', 'rbBrightVal', 'brightness', '%');
  bindRange('rbContrast', 'rbContrastVal', 'contrast', '%');
  bindRange('rbSat', 'rbSatVal', 'saturate', '%');

  // Subida, Drag & Drop y Ctrl + V
  $('rbPickBtn')?.addEventListener('click', (e) => { e.stopPropagation(); $('rbFileInput')?.click(); });
  $('rbCropBtn')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    const srcImg = cutoutCanvas || originalImg;
    if (!srcImg) return;
    const cropped = await openCropModal(srcImg, { initialMode: 'rect', labels: i18n.cropLabels });
    if (!cropped) return;
    if (cutoutCanvas) {
      cutoutCanvas = cropped;
    } else {
      originalImg = cropped;
      originalBlobOrUrl = await (await fetch(cropped.src)).blob();
    }
    render();
  });
  $('rbFileInput')?.addEventListener('change', (e) => loadFile(e.target.files?.[0]));
  $('rbClearBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    originalImg = null;
    originalBlobOrUrl = null;
    cutoutCanvas = null;
    if ($('rbFileInput')) $('rbFileInput').value = '';
    if ($('rbStatusMsg')) $('rbStatusMsg').hidden = true;
    render();
  });

  const dropZone = $('rbDropZone');
  dropZone?.addEventListener('click', () => $('rbFileInput')?.click());
  dropZone?.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('is-drag'); });
  dropZone?.addEventListener('dragleave', () => dropZone.classList.remove('is-drag'));
  dropZone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('is-drag');
    loadFile(e.dataTransfer?.files?.[0]);
  });

  document.addEventListener('paste', (e) => {
    if (!document.getElementById('dvRemovebgView')) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) loadFile(item.getAsFile());
  });

  // Comparar Original
  const cmpBtn = $('rbCompareBtn');
  const setOrig = (v) => { showOriginal = v; render(); };
  cmpBtn?.addEventListener('pointerdown', () => setOrig(true));
  cmpBtn?.addEventListener('pointerup', () => setOrig(false));
  cmpBtn?.addEventListener('pointerleave', () => { if (showOriginal) setOrig(false); });

  // Descargas y copiar
  const downloadType = (mime, ext) => {
    if (!originalImg || !canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `seowii-nobg.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }, mime, 0.94);
  };

  $('rbDlPng')?.addEventListener('click', () => downloadType('image/png', 'png'));
  $('rbDlWebp')?.addEventListener('click', () => downloadType('image/webp', 'webp'));
  $('rbDlJpg')?.addEventListener('click', () => downloadType('image/jpeg', 'jpg'));

  $('rbCopyBtn')?.addEventListener('click', () => {
    if (!originalImg || !canvas || !navigator.clipboard?.write) return;
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        const btn = $('rbCopyBtn');
        if (btn) {
          const orig = btn.innerHTML;
          btn.textContent = i18n.copiedMsg || '¡Copiado!';
          setTimeout(() => { btn.innerHTML = orig; }, 1600);
        }
      } catch (err) {
        console.warn('[removebg copy]', err);
      }
    }, 'image/png');
  });

  render();
}

initRemovebg();
