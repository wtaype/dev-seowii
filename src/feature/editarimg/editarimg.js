// src/feature/editarimg/editarimg.js
import { savels, getls } from '@widev/storage.js';
import { openCropModal } from '@widev/cropper.js';

const LS_KEY = 'dv_editarimg_state_v1';

export function initEditarimg() {
  const root = document.getElementById('dvEditarimgView');
  if (!root || root.dataset.ready === '1') return;
  root.dataset.ready = '1';

  const i18n = JSON.parse(root.dataset.i18nEd || '{}');
  const $ = (id) => document.getElementById(id);
  const canvas = $('edCanvas');

  const saved = getls(LS_KEY) || {};
  const state = {
    shape: saved.shape || 'original',
    radius: saved.radius ?? 20,
    padding: saved.padding ?? 0,
    rot: 0,
    flipH: false,
    flipV: false,
    bgMode: saved.bgMode || 'transparent',
    bgColor: saved.bgColor || '#0f172a',
    fmt: saved.fmt || 'webp',
    maxW: saved.maxW || '0',
    quality: saved.quality ?? 90
  };

  let sourceImg = null;
  let lastBlob = null;

  const setActive = (sel, attr, val) => {
    root.querySelectorAll(sel).forEach((el) => el.classList.toggle('is-active', el.dataset[attr] === String(val)));
  };

  const syncBgUI = () => {
    setActive('[data-ed-bg]', 'edBg', state.bgMode);
    if ($('edBgColorWrap')) $('edBgColorWrap').hidden = state.bgMode !== 'solid';
  };

  const render = () => {
    savels(LS_KEY, state);
    if (!canvas) return;
    if (!sourceImg) {
      canvas.hidden = true;
      if ($('edEmptyHint')) $('edEmptyHint').hidden = false;
      if ($('edDimsVal')) $('edDimsVal').textContent = '—';
      if ($('edSizeVal')) $('edSizeVal').textContent = '—';
      lastBlob = null;
      return;
    }

    canvas.hidden = false;
    if ($('edEmptyHint')) $('edEmptyHint').hidden = true;

    const iw = sourceImg.naturalWidth || sourceImg.width;
    const ih = sourceImg.naturalHeight || sourceImg.height;
    const swapped = state.rot % 180 !== 0;
    let rw = swapped ? ih : iw;
    let rh = swapped ? iw : ih;

    if (state.shape === 'square' || state.shape === 'circle') {
      const side = Math.min(rw, rh);
      rw = side;
      rh = side;
    }

    const maxWNum = Number(state.maxW || 0);
    if (maxWNum > 0 && rw > maxWNum) {
      const ratio = maxWNum / rw;
      rw = maxWNum;
      rh = Math.round(rh * ratio);
    }

    canvas.width = rw;
    canvas.height = rh;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, rw, rh);

    ctx.save();
    if (state.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(rw / 2, rh / 2, Math.min(rw, rh) / 2, 0, Math.PI * 2);
      ctx.clip();
    } else if (state.shape === 'rounded') {
      const rad = (Math.min(rw, rh) * Number(state.radius || 0)) / 100;
      ctx.beginPath();
      ctx.roundRect(0, 0, rw, rh, rad);
      ctx.clip();
    }

    if (state.bgMode === 'white' || state.fmt === 'jpeg') {
      ctx.fillStyle = state.bgMode === 'solid' ? state.bgColor : '#ffffff';
      ctx.fillRect(0, 0, rw, rh);
    } else if (state.bgMode === 'solid') {
      ctx.fillStyle = state.bgColor;
      ctx.fillRect(0, 0, rw, rh);
    }

    const padPx = (Math.min(rw, rh) * Number(state.padding || 0)) / 100;
    const drawScale = Math.min((rw - padPx * 2) / (swapped ? ih : iw), (rh - padPx * 2) / (swapped ? iw : ih));
    const dw = iw * drawScale;
    const dh = ih * drawScale;

    ctx.translate(rw / 2, rh / 2);
    if (state.rot) ctx.rotate((state.rot * Math.PI) / 180);
    ctx.scale(state.flipH ? -1 : 1, state.flipV ? -1 : 1);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceImg, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();

    if ($('edDimsVal')) $('edDimsVal').textContent = `${rw} × ${rh} px`;

    const mime = `image/${state.fmt}`;
    const q = Number(state.quality || 90) / 100;
    canvas.toBlob((blob) => {
      if (!blob) return;
      lastBlob = blob;
      if ($('edSizeVal')) $('edSizeVal').textContent = `${(blob.size / 1024).toFixed(1)} KB`;
    }, mime, q);
  };

  const loadFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        sourceImg = img;
        state.rot = 0;
        state.flipH = false;
        state.flipV = false;
        render();
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  // Restaurar UI
  if ($('edRadius')) $('edRadius').value = String(state.radius);
  if ($('edRadiusVal')) $('edRadiusVal').textContent = `${state.radius}%`;
  if ($('edPadding')) $('edPadding').value = String(state.padding);
  if ($('edPadVal')) $('edPadVal').textContent = `${state.padding}%`;
  if ($('edBgColor')) $('edBgColor').value = state.bgColor;
  if ($('edQuality')) $('edQuality').value = String(state.quality);
  if ($('edQualVal')) $('edQualVal').textContent = `${state.quality}%`;
  if ($('edDlText')) $('edDlText').textContent = `${i18n.dlBtn || 'Descargar'} ${state.fmt === 'jpeg' ? 'JPG' : state.fmt.toUpperCase()}`;

  setActive('[data-ed-shape]', 'edShape', state.shape);
  setActive('[data-ed-fmt]', 'edFmt', state.fmt);
  setActive('[data-ed-maxw]', 'edMaxw', state.maxW);
  syncBgUI();

  // Eventos
  root.querySelectorAll('[data-ed-crop]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!sourceImg) return;
      const mode = b.dataset.edCrop;
      const cropped = await openCropModal(sourceImg, { initialMode: mode, labels: i18n.cropLabels });
      if (cropped) {
        sourceImg = cropped;
        state.rot = 0;
        state.flipH = false;
        state.flipV = false;
        render();
      }
    })
  );

  root.querySelectorAll('[data-ed-shape]').forEach((b) =>
    b.addEventListener('click', () => {
      state.shape = b.dataset.edShape;
      setActive('[data-ed-shape]', 'edShape', state.shape);
      render();
    })
  );

  root.querySelectorAll('[data-ed-bg]').forEach((b) =>
    b.addEventListener('click', () => {
      state.bgMode = b.dataset.edBg;
      syncBgUI();
      render();
    })
  );

  root.querySelectorAll('[data-ed-fmt]').forEach((b) =>
    b.addEventListener('click', () => {
      state.fmt = b.dataset.edFmt;
      setActive('[data-ed-fmt]', 'edFmt', state.fmt);
      if ($('edDlText')) $('edDlText').textContent = `${i18n.dlBtn || 'Descargar'} ${state.fmt === 'jpeg' ? 'JPG' : state.fmt.toUpperCase()}`;
      render();
    })
  );

  root.querySelectorAll('[data-ed-maxw]').forEach((b) =>
    b.addEventListener('click', () => {
      state.maxW = b.dataset.edMaxw;
      setActive('[data-ed-maxw]', 'edMaxw', state.maxW);
      render();
    })
  );

  $('edRadius')?.addEventListener('input', (e) => {
    state.radius = Number(e.target.value || 0);
    if ($('edRadiusVal')) $('edRadiusVal').textContent = `${state.radius}%`;
    if (state.shape !== 'rounded') {
      state.shape = 'rounded';
      setActive('[data-ed-shape]', 'edShape', 'rounded');
    }
    render();
  });

  $('edPadding')?.addEventListener('input', (e) => {
    state.padding = Number(e.target.value || 0);
    if ($('edPadVal')) $('edPadVal').textContent = `${state.padding}%`;
    render();
  });

  $('edQuality')?.addEventListener('input', (e) => {
    state.quality = Number(e.target.value || 90);
    if ($('edQualVal')) $('edQualVal').textContent = `${state.quality}%`;
    render();
  });

  $('edBgColor')?.addEventListener('input', (e) => { state.bgColor = e.target.value; render(); });
  $('edRotBtn')?.addEventListener('click', () => { state.rot = (state.rot + 90) % 360; render(); });
  $('edFlipHBtn')?.addEventListener('click', () => { state.flipH = !state.flipH; render(); });
  $('edFlipVBtn')?.addEventListener('click', () => { state.flipV = !state.flipV; render(); });

  $('edPickBtn')?.addEventListener('click', (e) => { e.stopPropagation(); $('edFileInput')?.click(); });
  $('edFileInput')?.addEventListener('change', (e) => loadFile(e.target.files?.[0]));
  $('edClearBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    sourceImg = null;
    if ($('edFileInput')) $('edFileInput').value = '';
    render();
  });

  const dropZone = $('edDropZone');
  dropZone?.addEventListener('click', () => $('edFileInput')?.click());
  dropZone?.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('is-drag'); });
  dropZone?.addEventListener('dragleave', () => dropZone.classList.remove('is-drag'));
  dropZone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('is-drag');
    loadFile(e.dataTransfer?.files?.[0]);
  });

  document.addEventListener('paste', (e) => {
    if (!document.getElementById('dvEditarimgView')) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) loadFile(item.getAsFile());
  });

  $('edDlBtn')?.addEventListener('click', () => {
    if (!lastBlob) return;
    const ext = state.fmt === 'jpeg' ? 'jpg' : state.fmt;
    const url = URL.createObjectURL(lastBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `seowii-edit.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  });

  $('edCopyBtn')?.addEventListener('click', () => {
    if (!sourceImg || !canvas || !navigator.clipboard?.write) return;
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        const btn = $('edCopyBtn');
        if (btn) {
          const orig = btn.innerHTML;
          btn.textContent = i18n.copiedMsg || '¡Copiado!';
          setTimeout(() => { btn.innerHTML = orig; }, 1500);
        }
      } catch {}
    }, 'image/png');
  });

  render();
}

initEditarimg();
