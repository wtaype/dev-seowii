// src/core/widev/cropper.js
// Modal interactivo de recorte (Rectángulo, Círculo y Lazo Libre) — 100% agnóstico

const STYLE_ID = 'wi-cropper-styles';

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
    .wi-cr-back{position:fixed;inset:0;z-index:9999;background:rgba(2,6,23,.82);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px}
    .wi-cr-box{width:min(760px,100%);max-height:92vh;display:flex;flex-direction:column;gap:12px;background:var(--bg2,#0f172a);color:var(--tx1,#f8fafc);border:1px solid var(--border,rgba(255,255,255,.14));border-radius:var(--r_m,14px);padding:16px;box-shadow:0 24px 60px rgba(0,0,0,.5)}
    .wi-cr-head,.wi-cr-foot,.wi-cr-tools{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
    .wi-cr-title{margin:0;font-size:16px;font-weight:700}
    .wi-cr-pills{display:flex;flex-wrap:wrap;gap:6px}
    .wi-cr-btn{padding:6px 12px;border-radius:8px;border:1px solid var(--border,rgba(255,255,255,.16));background:var(--bg1,#1e293b);color:var(--tx2,#cbd5e1);font:600 13px/1.2 inherit;cursor:pointer;transition:all .15s}
    .wi-cr-btn:hover{border-color:var(--primary,#0ea5e9);color:var(--tx1,#fff)}
    .wi-cr-btn.is-active{border-color:var(--primary,#0ea5e9);background:var(--mco-light,rgba(14,165,233,.16));color:var(--primary,#38bdf8)}
    .wi-cr-btn.is-pri{background:var(--gradient-btn,linear-gradient(135deg,#0284c7,#0ea5e9));border-color:transparent;color:#fff}
    .wi-cr-stage{position:relative;display:flex;align-items:center;justify-content:center;background:#020617;border-radius:10px;overflow:hidden;min-height:280px;max-height:58vh;touch-action:none;user-select:none}
    .wi-cr-canvas{max-width:100%;max-height:58vh;display:block;cursor:crosshair}
    .wi-cr-hint{margin:0;font-size:12px;color:var(--tx3,#94a3b8)}
  `;
  document.head.appendChild(st);
}

const RATIOS = { free: null, '1:1': 1, '4:5': 4 / 5, '16:9': 16 / 9 };

export function openCropModal(img, options = {}) {
  ensureStyles();
  const labels = {
    title: 'Recortar Imagen',
    rect: 'Rectángulo',
    circle: 'Círculo',
    lasso: 'Lazo Libre',
    free: 'Libre',
    reset: 'Restablecer',
    cancel: 'Cancelar',
    apply: 'Aplicar Recorte',
    hintRect: 'Arrastra el área o las esquinas para ajustar.',
    hintLasso: 'Dibuja un contorno cerrado con el mouse o dedo.',
    ...(options.labels || {})
  };

  return new Promise((resolve) => {
    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;

    const back = document.createElement('div');
    back.className = 'wi-cr-back';
    back.innerHTML = `
      <div class="wi-cr-box" role="dialog" aria-modal="true">
        <div class="wi-cr-head">
          <h3 class="wi-cr-title">${labels.title}</h3>
          <div class="wi-cr-pills" data-cr-modes>
            <button type="button" class="wi-cr-btn is-active" data-mode="rect">${labels.rect}</button>
            <button type="button" class="wi-cr-btn" data-mode="circle">${labels.circle}</button>
            <button type="button" class="wi-cr-btn" data-mode="lasso">${labels.lasso}</button>
          </div>
        </div>
        <div class="wi-cr-tools">
          <div class="wi-cr-pills" data-cr-ratios>
            <button type="button" class="wi-cr-btn is-active" data-ratio="free">${labels.free}</button>
            <button type="button" class="wi-cr-btn" data-ratio="1:1">1:1</button>
            <button type="button" class="wi-cr-btn" data-ratio="4:5">4:5</button>
            <button type="button" class="wi-cr-btn" data-ratio="16:9">16:9</button>
          </div>
          <button type="button" class="wi-cr-btn" data-cr-reset>${labels.reset}</button>
        </div>
        <div class="wi-cr-stage">
          <canvas class="wi-cr-canvas"></canvas>
        </div>
        <div class="wi-cr-foot">
          <p class="wi-cr-hint" data-cr-hint>${labels.hintRect}</p>
          <div class="wi-cr-pills">
            <button type="button" class="wi-cr-btn" data-cr-cancel>${labels.cancel}</button>
            <button type="button" class="wi-cr-btn is-pri" data-cr-apply>${labels.apply}</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(back);

    const canvas = back.querySelector('.wi-cr-canvas');
    const ctx = canvas.getContext('2d');
    const ratioBox = back.querySelector('[data-cr-ratios]');
    const hintEl = back.querySelector('[data-cr-hint]');

    const maxView = 680;
    const viewScale = Math.min(1, maxView / Math.max(sw, sh));
    const vw = Math.max(120, Math.round(sw * viewScale));
    const vh = Math.max(120, Math.round(sh * viewScale));
    canvas.width = vw;
    canvas.height = vh;

    let mode = options.initialMode || 'rect';
    let ratioKey = mode === 'circle' ? '1:1' : 'free';
    let box = { x: vw * 0.1, y: vh * 0.1, w: vw * 0.8, h: vh * 0.8 };
    let lassoPts = [];
    let dragInfo = null;

    const clampBox = () => {
      const minS = 24;
      box.w = Math.max(minS, Math.min(vw, box.w));
      box.h = Math.max(minS, Math.min(vh, box.h));
      box.x = Math.max(0, Math.min(vw - box.w, box.x));
      box.y = Math.max(0, Math.min(vh - box.h, box.y));
    };

    const enforceRatio = () => {
      const r = mode === 'circle' ? 1 : RATIOS[ratioKey];
      if (!r) return;
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      let w = box.w;
      let h = w / r;
      if (h > vh) {
        h = vh * 0.88;
        w = h * r;
      }
      if (w > vw) {
        w = vw * 0.88;
        h = w / r;
      }
      box = { x: cx - w / 2, y: cy - h / 2, w, h };
      clampBox();
    };

    const resetSelection = () => {
      const side = Math.min(vw, vh) * 0.8;
      box = mode === 'circle' || ratioKey === '1:1'
        ? { x: (vw - side) / 2, y: (vh - side) / 2, w: side, h: side }
        : { x: vw * 0.1, y: vh * 0.1, w: vw * 0.8, h: vh * 0.8 };
      lassoPts = [];
      enforceRatio();
      draw();
    };

    const draw = () => {
      ctx.clearRect(0, 0, vw, vh);
      ctx.drawImage(img, 0, 0, vw, vh);

      // Máscara oscura
      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 23, 0.58)';
      ctx.beginPath();
      ctx.rect(0, 0, vw, vh);
      if (mode === 'circle') {
        const cx = box.x + box.w / 2;
        const cy = box.y + box.h / 2;
        const rad = Math.min(box.w, box.h) / 2;
        ctx.moveTo(cx + rad, cy);
        ctx.arc(cx, cy, rad, 0, Math.PI * 2, true);
      } else if (mode === 'lasso' && lassoPts.length > 2) {
        ctx.moveTo(lassoPts[0].x, lassoPts[0].y);
        for (let i = lassoPts.length - 1; i >= 0; i--) {
          ctx.lineTo(lassoPts[i].x, lassoPts[i].y);
        }
        ctx.closePath();
      } else if (mode === 'rect') {
        ctx.rect(box.x + box.w, box.y, -box.w, box.h);
      }
      ctx.fill('evenodd');
      ctx.restore();

      // Contorno activo
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      if (mode === 'circle') {
        const cx = box.x + box.w / 2;
        const cy = box.y + box.h / 2;
        const rad = Math.min(box.w, box.h) / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
      } else if (mode === 'lasso') {
        if (lassoPts.length > 1) {
          ctx.beginPath();
          ctx.moveTo(lassoPts[0].x, lassoPts[0].y);
          lassoPts.forEach((p) => ctx.lineTo(p.x, p.y));
          if (!dragInfo) ctx.closePath();
          ctx.stroke();
        }
      } else {
        ctx.strokeRect(box.x, box.y, box.w, box.h);
      }

      // Asas de esquina para rect / circle
      if (mode !== 'lasso') {
        ctx.fillStyle = '#ffffff';
        const corners = [
          [box.x, box.y],
          [box.x + box.w, box.y],
          [box.x, box.y + box.h],
          [box.x + box.w, box.y + box.h]
        ];
        corners.forEach(([cx, cy]) => {
          ctx.beginPath();
          ctx.arc(cx, cy, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
      }
      ctx.restore();
    };

    const getPt = (e) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(vw, ((e.clientX - r.left) / r.width) * vw)),
        y: Math.max(0, Math.min(vh, ((e.clientY - r.top) / r.height) * vh))
      };
    };

    const hitCorner = (p) => {
      const corners = [
        ['nw', box.x, box.y],
        ['ne', box.x + box.w, box.y],
        ['sw', box.x, box.y + box.h],
        ['se', box.x + box.w, box.y + box.h]
      ];
      return corners.find(([, cx, cy]) => Math.hypot(p.x - cx, p.y - cy) <= 14)?.[0] || null;
    };

    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      const p = getPt(e);
      if (mode === 'lasso') {
        lassoPts = [p];
        dragInfo = { type: 'lasso' };
        draw();
        return;
      }
      const corner = hitCorner(p);
      if (corner) {
        dragInfo = { type: 'resize', corner, start: p, orig: { ...box } };
      } else if (p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h) {
        dragInfo = { type: 'move', start: p, orig: { ...box } };
      } else {
        dragInfo = { type: 'new', start: p };
        box = { x: p.x, y: p.y, w: 4, h: 4 };
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!dragInfo) return;
      const p = getPt(e);
      if (mode === 'lasso') {
        const last = lassoPts[lassoPts.length - 1];
        if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 3) {
          lassoPts.push(p);
          draw();
        }
        return;
      }
      if (dragInfo.type === 'move') {
        box.x = dragInfo.orig.x + (p.x - dragInfo.start.x);
        box.y = dragInfo.orig.y + (p.y - dragInfo.start.y);
        clampBox();
      } else if (dragInfo.type === 'new') {
        box.x = Math.min(dragInfo.start.x, p.x);
        box.y = Math.min(dragInfo.start.y, p.y);
        box.w = Math.abs(p.x - dragInfo.start.x);
        box.h = Math.abs(p.y - dragInfo.start.y);
        if (mode === 'circle' || RATIOS[ratioKey]) {
          const r = mode === 'circle' ? 1 : RATIOS[ratioKey];
          box.h = box.w / r;
        }
        clampBox();
      } else if (dragInfo.type === 'resize') {
        const o = dragInfo.orig;
        let x1 = o.x;
        let y1 = o.y;
        let x2 = o.x + o.w;
        let y2 = o.y + o.h;
        if (dragInfo.corner.includes('w')) x1 = Math.min(x2 - 24, p.x);
        if (dragInfo.corner.includes('e')) x2 = Math.max(x1 + 24, p.x);
        if (dragInfo.corner.includes('n')) y1 = Math.min(y2 - 24, p.y);
        if (dragInfo.corner.includes('s')) y2 = Math.max(y1 + 24, p.y);
        box = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
        const r = mode === 'circle' ? 1 : RATIOS[ratioKey];
        if (r) {
          box.h = box.w / r;
          clampBox();
        }
      }
      draw();
    });

    const endDrag = () => {
      dragInfo = null;
      draw();
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    // Controles
    const syncUI = () => {
      back.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('is-active', b.dataset.mode === mode));
      back.querySelectorAll('[data-ratio]').forEach((b) => b.classList.toggle('is-active', b.dataset.ratio === ratioKey));
      if (ratioBox) ratioBox.style.visibility = mode === 'rect' ? 'visible' : 'hidden';
      if (hintEl) hintEl.textContent = mode === 'lasso' ? labels.hintLasso : labels.hintRect;
    };

    back.querySelectorAll('[data-mode]').forEach((b) =>
      b.addEventListener('click', () => {
        mode = b.dataset.mode;
        if (mode === 'circle') ratioKey = '1:1';
        syncUI();
        resetSelection();
      })
    );

    back.querySelectorAll('[data-ratio]').forEach((b) =>
      b.addEventListener('click', () => {
        ratioKey = b.dataset.ratio;
        syncUI();
        enforceRatio();
        draw();
      })
    );

    back.querySelector('[data-cr-reset]')?.addEventListener('click', resetSelection);

    const close = (result) => {
      back.remove();
      resolve(result);
    };

    back.querySelector('[data-cr-cancel]')?.addEventListener('click', () => close(null));
    back.addEventListener('click', (e) => { if (e.target === back) close(null); });

    back.querySelector('[data-cr-apply]')?.addEventListener('click', () => {
      const out = document.createElement('canvas');
      if (mode === 'lasso' && lassoPts.length > 2) {
        const xs = lassoPts.map((p) => p.x / viewScale);
        const ys = lassoPts.map((p) => p.y / viewScale);
        const minX = Math.max(0, Math.floor(Math.min(...xs)));
        const minY = Math.max(0, Math.floor(Math.min(...ys)));
        const maxX = Math.min(sw, Math.ceil(Math.max(...xs)));
        const maxY = Math.min(sh, Math.ceil(Math.max(...ys)));
        const cw = Math.max(8, maxX - minX);
        const ch = Math.max(8, maxY - minY);
        out.width = cw;
        out.height = ch;
        const octx = out.getContext('2d');
        octx.beginPath();
        octx.moveTo(xs[0] - minX, ys[0] - minY);
        for (let i = 1; i < xs.length; i++) octx.lineTo(xs[i] - minX, ys[i] - minY);
        octx.closePath();
        octx.clip();
        octx.drawImage(img, minX, minY, cw, ch, 0, 0, cw, ch);
      } else {
        const sx = Math.max(0, Math.round(box.x / viewScale));
        const sy = Math.max(0, Math.round(box.y / viewScale));
        const cw = Math.max(8, Math.round(box.w / viewScale));
        const ch = Math.max(8, Math.round(box.h / viewScale));
        out.width = cw;
        out.height = ch;
        const octx = out.getContext('2d');
        if (mode === 'circle') {
          const rad = Math.min(cw, ch) / 2;
          octx.beginPath();
          octx.arc(cw / 2, ch / 2, rad, 0, Math.PI * 2);
          octx.clip();
        }
        octx.drawImage(img, sx, sy, cw, ch, 0, 0, cw, ch);
      }

      const resImg = new Image();
      resImg.onload = () => close(resImg);
      resImg.src = out.toDataURL('image/png');
    });

    syncUI();
    resetSelection();
  });
}
