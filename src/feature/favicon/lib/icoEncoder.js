// src/feature/favicon/lib/icoEncoder.js
// Renderizado de alta nitidez (downsampling progresivo) y codificador binario .ico multi-resolución

const SHAPE_RADIUS = {
  original: 0,
  soft: 0.12,
  rounded: 0.22,
  squircle: 0.31,
  circle: 0.5
};

function applyShapeClip(ctx, size, shape) {
  const ratio = SHAPE_RADIUS[shape] ?? 0;
  if (!ratio) return;
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  } else {
    ctx.roundRect(0, 0, size, size, size * ratio);
  }
  ctx.clip();
}

export function drawMasterIconCanvas(canvas, state, img) {
  const size = 512;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  applyShapeClip(ctx, size, state.shape || 'rounded');

  // Fondo
  if (state.bgMode === 'solid') {
    ctx.fillStyle = state.bgColor || '#0f172a';
    ctx.fillRect(0, 0, size, size);
  } else if (state.bgMode === 'gradient') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, state.bgColor || '#0f172a');
    grad.addColorStop(1, state.bgColor2 || '#10b981');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const padPx = (size * Number(state.padding || 0)) / 100;
  const inner = size - padPx * 2;
  const zoom = Number(state.zoom || 100) / 100;
  const rotRad = (Number(state.rotation || 0) * Math.PI) / 180;

  ctx.save();
  ctx.translate(size / 2, size / 2);
  if (rotRad) ctx.rotate(rotRad);
  ctx.scale(zoom, zoom);

  if (state.sourceMode === 'text' || !img) {
    const txt = (state.iconText || '⚡').trim().slice(0, 4) || '⚡';
    const isEmoji = /\p{Extended_Pictographic}/u.test(txt);
    const fontScale = txt.length === 1 ? 0.62 : txt.length === 2 ? 0.48 : 0.34;
    ctx.fillStyle = state.textColor || '#ffffff';
    ctx.font = `${isEmoji ? '400' : '800'} ${Math.round(inner * fontScale)}px Poppins, "Segoe UI Emoji", "Apple Color Emoji", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, 0, isEmoji ? inner * 0.04 : inner * 0.02);
  } else {
    const iw = img.naturalWidth || img.width || size;
    const ih = img.naturalHeight || img.height || size;
    const scale = Math.min(inner / iw, inner / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  }

  ctx.restore();
  ctx.restore();
}

function applyCrispFilter(canvas, amount = 0.28) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  const src = ctx.getImageData(0, 0, w, h);
  const out = ctx.createImageData(w, h);
  const d = src.data;
  const o = out.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        o[idx] = d[idx];
        o[idx + 1] = d[idx + 1];
        o[idx + 2] = d[idx + 2];
        o[idx + 3] = d[idx + 3];
        continue;
      }
      const up = ((y - 1) * w + x) * 4;
      const dn = ((y + 1) * w + x) * 4;
      const lf = (y * w + (x - 1)) * 4;
      const rt = (y * w + (x + 1)) * 4;
      for (let c = 0; c < 3; c++) {
        const sharp = d[idx + c] * (1 + 4 * amount) - (d[up + c] + d[dn + c] + d[lf + c] + d[rt + c]) * amount;
        o[idx + c] = Math.max(0, Math.min(255, Math.round(sharp)));
      }
      o[idx + 3] = d[idx + 3];
    }
  }
  ctx.putImageData(out, 0, 0);
}

// Downsampling progresivo por mitades para evitar borrosidad en 16px / 32px
export function renderResizedCanvas(masterCanvas, targetSize, crisp = true) {
  let cur = masterCanvas;
  while (cur.width / 2 >= targetSize) {
    const nextW = Math.max(targetSize, Math.floor(cur.width / 2));
    const step = document.createElement('canvas');
    step.width = nextW;
    step.height = nextW;
    const sctx = step.getContext('2d');
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(cur, 0, 0, nextW, nextW);
    cur = step;
  }

  if (cur.width !== targetSize) {
    const fin = document.createElement('canvas');
    fin.width = targetSize;
    fin.height = targetSize;
    const fctx = fin.getContext('2d');
    fctx.imageSmoothingEnabled = true;
    fctx.imageSmoothingQuality = 'high';
    fctx.drawImage(cur, 0, 0, targetSize, targetSize);
    cur = fin;
  } else if (cur === masterCanvas) {
    const copy = document.createElement('canvas');
    copy.width = targetSize;
    copy.height = targetSize;
    copy.getContext('2d').drawImage(cur, 0, 0);
    cur = copy;
  }

  if (crisp && targetSize <= 32) {
    applyCrispFilter(cur, targetSize === 16 ? 0.25 : 0.18);
  }
  return cur;
}

export function canvasToPngBytes(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error('PNG encode failed'));
      const buf = await blob.arrayBuffer();
      resolve(new Uint8Array(buf));
    }, 'image/png');
  });
}

// Empaqueta múltiples PNG en un binario .ico estándar (ICONDIR + ICONDIRENTRY[])
export async function buildIcoBlob(masterCanvas, sizes = [16, 32, 48], crisp = true) {
  const cleanSizes = [...new Set(sizes.map(Number).filter((s) => s > 0))].sort((a, b) => a - b);
  const finalSizes = cleanSizes.length ? cleanSizes : [16, 32, 48];

  const images = [];
  for (const sz of finalSizes) {
    const c = renderResizedCanvas(masterCanvas, sz, crisp);
    const png = await canvasToPngBytes(c);
    images.push({ size: sz, data: png });
  }

  const headerSize = 6;
  const entrySize = 16;
  const dirSize = headerSize + entrySize * images.length;
  const totalBytes = dirSize + images.reduce((acc, it) => acc + it.data.length, 0);

  const buffer = new ArrayBuffer(totalBytes);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // ICONDIR
  view.setUint16(0, 0, true); // Reservado
  view.setUint16(2, 1, true); // Tipo 1 = ICO
  view.setUint16(4, images.length, true);

  let offset = dirSize;
  images.forEach((img, idx) => {
    const base = headerSize + idx * entrySize;
    const dim = img.size >= 256 ? 0 : img.size;
    view.setUint8(base + 0, dim); // Width
    view.setUint8(base + 1, dim); // Height
    view.setUint8(base + 2, 0); // ColorCount
    view.setUint8(base + 3, 0); // Reserved
    view.setUint16(base + 4, 1, true); // Planes
    view.setUint16(base + 6, 32, true); // BitCount (RGBA 32-bit)
    view.setUint32(base + 8, img.data.length, true); // BytesInRes
    view.setUint32(base + 12, offset, true); // ImageOffset

    bytes.set(img.data, offset);
    offset += img.data.length;
  });

  return {
    blob: new Blob([buffer], { type: 'image/x-icon' }),
    bytes: totalBytes,
    sizes: finalSizes
  };
}
