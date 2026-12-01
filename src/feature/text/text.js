// src/feature/text/text.js
import { savels, getls } from '@widev/storage.js';
import { wicopy } from '@widev/copy.js';
import { openCropModal } from '@widev/cropper.js';
import { runTesseractOcr, runGeminiVisionOcr } from './lib/ocrEngine.js';

const LS_KEY = 'dv_text_ocr_state_v1';

export function initText() {
  const root = document.getElementById('dvTextView');
  if (!root || root.dataset.ready === '1') return;
  root.dataset.ready = '1';

  const i18n = JSON.parse(root.dataset.i18nTx || '{}');
  const $ = (id) => document.getElementById(id);

  const saved = getls(LS_KEY) || {};
  const state = {
    engine: saved.engine || 'tesseract',
    lang: saved.lang || 'spa+eng',
    gmode: saved.gmode || 'exact',
    autoPaste: saved.autoPaste !== undefined ? Boolean(saved.autoPaste) : true
  };

  let currentImg = null;
  let currentDataUrl = '';

  const setActive = (sel, attr, val) => {
    root.querySelectorAll(sel).forEach((el) => el.classList.toggle('is-active', el.dataset[attr] === String(val)));
  };

  const syncEngineUI = () => {
    setActive('[data-tx-engine]', 'txEngine', state.engine);
    if ($('txTessPane')) $('txTessPane').hidden = state.engine !== 'tesseract';
    if ($('txGemPane')) $('txGemPane').hidden = state.engine !== 'gemini';
  };

  const syncStats = () => {
    const v = $('txOutput')?.value || '';
    const words = v.trim() ? v.trim().split(/\s+/).length : 0;
    if ($('txStats')) $('txStats').textContent = `${v.length} ${i18n.charsLbl || 'chars'} · ${words} ${i18n.wordsLbl || 'words'}`;
  };

  const setStatus = (msg, isErr = false) => {
    const el = $('txStatusMsg');
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.dataset.state = isErr ? 'err' : 'ok';
    el.textContent = msg;
  };

  const runOcr = async () => {
    if (!currentDataUrl) return;
    const btn = $('txRunBtn');
    if (btn) btn.disabled = true;

    try {
      if (state.engine === 'gemini') {
        setStatus(i18n.workingGemini || 'Analizando...');
        const res = await runGeminiVisionOcr(currentDataUrl, state.gmode);
        if (!res.ok) {
          const errText = res.errorCode === 'no_key'
            ? i18n.noKeyMsg
            : res.errorCode === 'rate_limit'
              ? i18n.limitMsg
              : res.error;
          setStatus(errText, true);
          return;
        }
        if ($('txOutput')) $('txOutput').value = res.text;
        setStatus(i18n.doneMsg || '¡Listo!');
      } else {
        setStatus(`${i18n.workingTesseract || 'Reconociendo'}... 0%`);
        const txt = await runTesseractOcr(currentDataUrl, state.lang, (pct) => {
          setStatus(`${i18n.workingTesseract || 'Reconociendo'}... ${pct}%`);
        });
        if ($('txOutput')) $('txOutput').value = txt;
        setStatus(i18n.doneMsg || '¡Listo!');
      }
      syncStats();
    } catch (err) {
      console.warn('[text ocr]', err);
      setStatus(err?.message || 'Error OCR', true);
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  const loadFile = (file, fromPaste = false) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      currentDataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        currentImg = img;
        if ($('txThumbImg')) $('txThumbImg').src = currentDataUrl;
        if ($('txThumbBox')) $('txThumbBox').hidden = false;
        if ($('txCropBtn')) $('txCropBtn').hidden = false;
        setStatus('');
        if (fromPaste && state.autoPaste) runOcr();
      };
      img.src = currentDataUrl;
    };
    reader.readAsDataURL(file);
  };

  // Restaurar UI
  if ($('txAutoPaste')) $('txAutoPaste').checked = state.autoPaste;
  setActive('[data-tx-lang]', 'txLang', state.lang);
  setActive('[data-tx-gmode]', 'txGmode', state.gmode);
  syncEngineUI();
  syncStats();

  root.querySelectorAll('[data-tx-engine]').forEach((b) =>
    b.addEventListener('click', () => {
      state.engine = b.dataset.txEngine;
      savels(LS_KEY, state);
      syncEngineUI();
    })
  );

  root.querySelectorAll('[data-tx-lang]').forEach((b) =>
    b.addEventListener('click', () => {
      state.lang = b.dataset.txLang;
      savels(LS_KEY, state);
      setActive('[data-tx-lang]', 'txLang', state.lang);
    })
  );

  root.querySelectorAll('[data-tx-gmode]').forEach((b) =>
    b.addEventListener('click', () => {
      state.gmode = b.dataset.txGmode;
      savels(LS_KEY, state);
      setActive('[data-tx-gmode]', 'txGmode', state.gmode);
    })
  );

  $('txAutoPaste')?.addEventListener('change', (e) => {
    state.autoPaste = e.target.checked;
    savels(LS_KEY, state);
  });

  $('txRunBtn')?.addEventListener('click', runOcr);
  $('txOutput')?.addEventListener('input', syncStats);

  $('txPickBtn')?.addEventListener('click', (e) => { e.stopPropagation(); $('txFileInput')?.click(); });
  $('txFileInput')?.addEventListener('change', (e) => loadFile(e.target.files?.[0], false));

  $('txCropBtn')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!currentImg) return;
    const cropped = await openCropModal(currentImg, { initialMode: 'rect', labels: i18n.cropLabels });
    if (cropped) {
      currentImg = cropped;
      currentDataUrl = cropped.src;
      if ($('txThumbImg')) $('txThumbImg').src = currentDataUrl;
    }
  });

  $('txClearBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    currentImg = null;
    currentDataUrl = '';
    if ($('txFileInput')) $('txFileInput').value = '';
    if ($('txThumbBox')) $('txThumbBox').hidden = true;
    if ($('txCropBtn')) $('txCropBtn').hidden = true;
    setStatus('');
  });

  const dropZone = $('txDropZone');
  dropZone?.addEventListener('click', () => $('txFileInput')?.click());
  dropZone?.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('is-drag'); });
  dropZone?.addEventListener('dragleave', () => dropZone.classList.remove('is-drag'));
  dropZone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('is-drag');
    loadFile(e.dataTransfer?.files?.[0], false);
  });

  document.addEventListener('paste', (e) => {
    if (!document.getElementById('dvTextView')) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) loadFile(item.getAsFile(), true);
  });

  $('txCopyBtn')?.addEventListener('click', (e) => {
    wicopy($('txOutput')?.value || '', e.currentTarget, i18n.copiedMsg || '¡Copiado!');
  });

  $('txClearOutBtn')?.addEventListener('click', () => {
    if ($('txOutput')) $('txOutput').value = '';
    syncStats();
  });

  $('txDlTxtBtn')?.addEventListener('click', () => {
    const text = $('txOutput')?.value || '';
    if (!text) return;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'transcripcion-seowii.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  });
}

initText();
