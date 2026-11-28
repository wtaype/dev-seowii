// src/feature/removebg/lib/bgEngine.js
// Motor dual: IA Smart bajo demanda (WebAssembly) + Modo Instantáneo Color/Croma en Canvas

let aiRemoverPromise = null;

async function getAiRemover() {
  if (!aiRemoverPromise) {
    const cdnUrl = 'https://esm.sh/@imgly/background-removal@1.5.5';
    aiRemoverPromise = import(/* @vite-ignore */ cdnUrl).then((m) => m.removeBackground || m.default);
  }
  return aiRemoverPromise;
}

export async function runAiRemoval(imageSource, onProgress) {
  const removeBackground = await getAiRemover();
  const blob = await removeBackground(imageSource, {
    progress: (key, current, total) => {
      if (onProgress && total > 0) {
        onProgress(Math.min(99, Math.round((current / total) * 100)), key);
      }
    }
  });
  return createImageBitmap(blob);
}

// Detecta el color dominante de las 4 esquinas para auto-croma
export function sampleCornerColor(img) {
  const c = document.createElement('canvas');
  c.width = img.width || img.naturalWidth;
  c.height = img.height || img.naturalHeight;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const pts = [
    [2, 2],
    [c.width - 3, 2],
    [2, c.height - 3],
    [c.width - 3, c.height - 3]
  ];
  let r = 0, g = 0, b = 0;
  pts.forEach(([x, y]) => {
    const d = ctx.getImageData(Math.max(0, x), Math.max(0, y), 1, 1).data;
    r += d[0]; g += d[1]; b += d[2];
  });
  const toHex = (n) => Math.round(n / 4).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToRgb(hex) {
  const clean = (hex || '#ffffff').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Eliminación instantánea por color objetivo + feather + limpieza de halo
export function runChromaRemoval(img, targetHex, tolerance = 35, feather = 18) {
  const w = img.width || img.naturalWidth;
  const h = img.height || img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const [tr, tg, tb] = hexToRgb(targetHex);
  const maxDist = Number(tolerance) * 2.4;
  const softSpan = Math.max(1, Number(feather) * 2.2);

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const dr = d[i] - tr;
    const dg = d[i + 1] - tg;
    const db = d[i + 2] - tb;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);

    if (dist <= maxDist) {
      d[i + 3] = 0;
    } else if (dist < maxDist + softSpan) {
      const ratio = (dist - maxDist) / softSpan;
      d[i + 3] = Math.round(d[i + 3] * ratio);
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return c;
}

const ASPECT_RATIOS = {
  original: null,
  '1:1': 1,
  '4:5': 4 / 5,
  '16:9': 16 / 9
};

export const BG_PRESETS = {
  emerald: ['#059669', '#064e3b'],
  ocean: ['#0284c7', '#1e3a8a'],
  sunset: ['#f97316', '#db2777'],
  royal: ['#7c3aed', '#312e81'],
  slate: ['#334155', '#0f172a'],
  gold: ['#f59e0b', '#b45309']
};

// Renderiza la composición final con fondo, sombra, sticker y filtros de estudio
export function renderStudioCanvas(outCanvas, cutoutSource, state) {
  if (!cutoutSource) return;
  const sw = cutoutSource.width || cutoutSource.naturalWidth;
  const sh = cutoutSource.height || cutoutSource.naturalHeight;

  const targetRatio = ASPECT_RATIOS[state.aspect || 'original'];
  let W = sw;
  let H = sh;
  if (targetRatio) {
    const base = Math.max(sw, sh);
    if (targetRatio >= 1) {
      W = base;
      H = Math.round(base / targetRatio);
    } else {
      H = base;
      W = Math.round(base * targetRatio);
    }
  }

  outCanvas.width = W;
  outCanvas.height = H;
  const ctx = outCanvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // Fondo
  if (state.bgMode === 'white') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
  } else if (state.bgMode === 'solid') {
    ctx.fillStyle = state.bgColor || '#0f172a';
    ctx.fillRect(0, 0, W, H);
  } else if (state.bgMode === 'gradient') {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, state.bgColor || '#059669');
    grad.addColorStop(1, state.bgColor2 || '#064e3b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }

  const padPx = (Math.min(W, H) * Number(state.padding || 0)) / 100;
  const availW = Math.max(20, W - padPx * 2);
  const availH = Math.max(20, H - padPx * 2);
  const scale = Math.min(availW / sw, availH / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  const dx = (W - dw) / 2;
  const dy = (H - dh) / 2;

  ctx.save();
  ctx.filter = `brightness(${state.brightness ?? 100}%) contrast(${state.contrast ?? 100}%) saturate(${state.saturate ?? 100}%)`;

  // Contorno Sticker
  const stickerSize = Number(state.sticker || 0);
  if (stickerSize > 0) {
    const steps = 12;
    const off = document.createElement('canvas');
    off.width = sw;
    off.height = sh;
    const octx = off.getContext('2d');
    octx.drawImage(cutoutSource, 0, 0);
    octx.globalCompositeOperation = 'source-in';
    octx.fillStyle = state.stickerColor || '#ffffff';
    octx.fillRect(0, 0, sw, sh);

    for (let i = 0; i < steps; i++) {
      const ang = (i * Math.PI * 2) / steps;
      ctx.drawImage(off, dx + Math.cos(ang) * stickerSize, dy + Math.sin(ang) * stickerSize, dw, dh);
    }
  }

  // Sombra realista
  const shadowVal = Number(state.shadow || 0);
  if (shadowVal > 0) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = shadowVal * 1.6;
    ctx.shadowOffsetY = Math.round(shadowVal * 0.45);
  }

  ctx.drawImage(cutoutSource, dx, dy, dw, dh);
  ctx.restore();
}
