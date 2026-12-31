// src/feature/audio/audio.js
// Controlador cliente de Audio a Texto (/audio)
// MediaRecorder + Canvas Waveform + Web Speech API + Gemini Audio AI + SRT/MD + puente a /lector-md

import { savels, getls } from '@widev/storage.js';
import { wicopy } from '@widev/copy.js';
import {
  isSpeechSupported,
  createLiveSpeech,
  runGeminiAudioTranscription,
  parseTimestamps,
  convertToSrt
} from './lib/audioEngine.js';

const LS_STATE = 'dv_audio_state_v1';
const LS_MD = 'dv_lector_md';

function fmtSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function fmtClock(sec = 0) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function downloadFile(content, filename, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4'
  ];
  return candidates.find((c) => MediaRecorder.isTypeSupported?.(c)) || '';
}

export function initAudio() {
  const root = document.getElementById('dvAudioView');
  if (!root || root.dataset.ready === '1') return;
  root.dataset.ready = '1';

  const i18n = JSON.parse(root.dataset.i18nAu || '{}');
  const $ = (id) => document.getElementById(id);

  const saved = getls(LS_STATE) || {};
  const state = {
    src: saved.src || 'record',
    engine: saved.engine || 'gemini',
    gmode: saved.gmode || 'clean',
    glang: saved.glang || 'auto',
    llang: saved.llang || 'es-PE'
  };

  let currentBlob = null;
  let currentUrl = '';
  let mediaRecorder = null;
  let mediaStream = null;
  let chunks = [];
  let audioCtx = null;
  let analyser = null;
  let rafId = 0;
  let timerId = 0;
  let recSeconds = 0;
  let speechRec = null;
  let speechActive = false;

  const persist = () => savels(LS_STATE, state, null);

  const setActive = (sel, attr, val) => {
    root.querySelectorAll(sel).forEach((el) => {
      el.classList.toggle('is-active', el.dataset[attr] === String(val));
    });
  };

  const setStatus = (msg, isErr = false) => {
    const el = $('auStatusMsg');
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.dataset.state = isErr ? 'err' : 'ok';
    el.textContent = msg;
  };

  const syncStatsAndTimestamps = () => {
    const text = $('auOutput')?.value || '';
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const mins = Math.max(1, Math.ceil(words / 200));
    const statsEl = $('auStats');
    if (statsEl) {
      statsEl.textContent = words > 0
        ? `${text.length} ${i18n.charsLbl || 'chars'} · ${words} ${i18n.wordsLbl || 'words'} · ~${mins} ${i18n.readTimeLbl || 'min'}`
        : `0 ${i18n.charsLbl || 'chars'} · 0 ${i18n.wordsLbl || 'words'}`;
    }

    // Chips de salto rápido por timestamps [mm:ss]
    const tsBox = $('auTsBox');
    const tsList = $('auTsList');
    if (tsBox && tsList) {
      const list = parseTimestamps(text);
      tsBox.hidden = list.length === 0 || !currentUrl;
      tsList.innerHTML = '';
      list.forEach(({ label, seconds }) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'dv-au-ts-chip';
        b.textContent = label;
        b.dataset.jumpSec = String(seconds);
        tsList.appendChild(b);
      });
    }
  };

  const syncSrcUI = () => {
    setActive('[data-au-src]', 'auSrc', state.src);
    if ($('auRecordPane')) $('auRecordPane').hidden = state.src !== 'record';
    if ($('auUploadPane')) $('auUploadPane').hidden = state.src !== 'upload';
  };

  const syncEngineUI = () => {
    setActive('[data-au-engine]', 'auEngine', state.engine);
    if ($('auGemPane')) $('auGemPane').hidden = state.engine !== 'gemini';
    if ($('auLivePane')) $('auLivePane').hidden = state.engine !== 'live';
    if (state.engine === 'live' && !isSpeechSupported()) {
      setStatus(i18n.liveUnsupported || 'Web Speech API not supported', true);
    }
  };

  const drawIdleWave = () => {
    const canvas = $('auWaveCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#06b6d4';
    ctx.globalAlpha = 0.28;
    const mid = h / 2;
    ctx.fillRect(16, mid - 1, w - 32, 2);
    ctx.globalAlpha = 1;
  };

  const startWave = (stream) => {
    const canvas = $('auWaveCanvas');
    if (!canvas) return;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    try {
      audioCtx = new AudioCtor();
      const src = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const ctx = canvas.getContext('2d');
      const primary = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#06b6d4';

      const draw = () => {
        if (!analyser || !ctx) return;
        rafId = requestAnimationFrame(draw);
        analyser.getByteFrequencyData(data);
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);
        const barCount = 40;
        const step = Math.floor(data.length / barCount) || 1;
        const barW = Math.max(4, Math.floor((w - 24) / barCount) - 3);
        ctx.fillStyle = primary;
        for (let i = 0; i < barCount; i += 1) {
          const val = data[i * step] || 0;
          const barH = Math.max(4, (val / 255) * (h - 14));
          const x = 12 + i * (barW + 3);
          const y = (h - barH) / 2;
          ctx.fillRect(x, y, barW, barH);
        }
      };
      draw();
    } catch {}
  };

  const stopAudioInfra = () => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    if (timerId) clearInterval(timerId);
    timerId = 0;
    if (mediaStream) {
      mediaStream.getTracks().forEach((tr) => tr.stop());
      mediaStream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
      analyser = null;
    }
  };

  const loadAudioBlob = (blob, name = 'audio.webm') => {
    if (!blob) return;
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentBlob = blob;
    currentUrl = URL.createObjectURL(blob);
    const player = $('auPlayer');
    if (player) {
      player.src = currentUrl;
      player.playbackRate = 1;
    }
    setActive('[data-au-speed]', 'auSpeed', '1');
    if ($('auFileName')) $('auFileName').textContent = name;
    if ($('auFileSize')) $('auFileSize').textContent = fmtSize(blob.size);
    if ($('auPlayerBox')) $('auPlayerBox').hidden = false;
    syncStatsAndTimestamps();
  };

  const stopLiveSpeech = () => {
    speechActive = false;
    try { speechRec?.stop(); } catch {}
    speechRec = null;
    const btn = $('auLiveToggleBtn');
    if (btn) {
      btn.innerHTML = `<i class="fa-solid fa-microphone"></i><span>${i18n.liveStart || 'Start'}</span>`;
    }
    if ($('auInterimBox')) {
      $('auInterimBox').hidden = true;
      $('auInterimBox').textContent = '';
    }
  };

  const cleanup = () => {
    stopLiveSpeech();
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      try { mediaRecorder.stop(); } catch {}
    }
    mediaRecorder = null;
    stopAudioInfra();
    if (currentUrl) {
      URL.revokeObjectURL(currentUrl);
      currentUrl = '';
    }
  };

  // Inicializar UI guardada
  setActive('[data-au-gmode]', 'auGmode', state.gmode);
  setActive('[data-au-glang]', 'auGlang', state.glang);
  setActive('[data-au-llang]', 'auLlang', state.llang);
  syncSrcUI();
  syncEngineUI();
  drawIdleWave();
  syncStatsAndTimestamps();

  // Tabs de fuente
  root.querySelectorAll('[data-au-src]').forEach((b) =>
    b.addEventListener('click', () => {
      state.src = b.dataset.auSrc || 'record';
      persist();
      syncSrcUI();
    })
  );

  // Tabs de motor
  root.querySelectorAll('[data-au-engine]').forEach((b) =>
    b.addEventListener('click', () => {
      if (state.engine === 'live' && b.dataset.auEngine !== 'live') stopLiveSpeech();
      state.engine = b.dataset.auEngine || 'gemini';
      persist();
      syncEngineUI();
      setStatus('');
    })
  );

  // Pills de opciones
  root.querySelectorAll('[data-au-gmode]').forEach((b) =>
    b.addEventListener('click', () => {
      state.gmode = b.dataset.auGmode || 'clean';
      persist();
      setActive('[data-au-gmode]', 'auGmode', state.gmode);
    })
  );
  root.querySelectorAll('[data-au-glang]').forEach((b) =>
    b.addEventListener('click', () => {
      state.glang = b.dataset.auGlang || 'auto';
      persist();
      setActive('[data-au-glang]', 'auGlang', state.glang);
    })
  );
  root.querySelectorAll('[data-au-llang]').forEach((b) =>
    b.addEventListener('click', () => {
      state.llang = b.dataset.auLlang || 'es-PE';
      persist();
      setActive('[data-au-llang]', 'auLlang', state.llang);
    })
  );

  // Velocidad del reproductor
  root.querySelectorAll('[data-au-speed]').forEach((b) =>
    b.addEventListener('click', () => {
      const sp = parseFloat(b.dataset.auSpeed || '1') || 1;
      const player = $('auPlayer');
      if (player) player.playbackRate = sp;
      setActive('[data-au-speed]', 'auSpeed', String(sp));
    })
  );

  // Grabación MediaRecorder
  const startRecBtn = $('auRecStartBtn');
  const pauseRecBtn = $('auRecPauseBtn');
  const stopRecBtn = $('auRecStopBtn');
  const recDot = $('auRecDot');
  const recTimer = $('auRecTimer');
  const recState = $('auRecState');

  startRecBtn?.addEventListener('click', async () => {
    try {
      stopLiveSpeech();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStream = stream;
      chunks = [];
      recSeconds = 0;

      const mime = pickRecorderMime();
      const opts = mime ? { mimeType: mime, audioBitsPerSecond: 40000 } : {};
      mediaRecorder = new MediaRecorder(stream, opts);

      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      mediaRecorder.onstop = () => {
        const finalMime = mediaRecorder?.mimeType || mime || 'audio/webm';
        const ext = finalMime.includes('mp4') ? 'm4a' : finalMime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunks, { type: finalMime });
        loadAudioBlob(blob, `grabacion-${fmtClock(recSeconds).replace(':', 'm')}s.${ext}`);
        stopAudioInfra();
        if (startRecBtn) startRecBtn.hidden = false;
        if (pauseRecBtn) pauseRecBtn.hidden = true;
        if (stopRecBtn) stopRecBtn.hidden = true;
        if (recDot) recDot.className = 'dv-au-dot';
        if (recState) recState.textContent = i18n.recDone || 'Audio listo';
        drawIdleWave();
      };

      mediaRecorder.start(250);
      startWave(stream);
      if (recTimer) recTimer.textContent = '00:00';
      timerId = window.setInterval(() => {
        if (mediaRecorder?.state === 'recording') {
          recSeconds += 1;
          if (recTimer) recTimer.textContent = fmtClock(recSeconds);
        }
      }, 1000);

      if (startRecBtn) startRecBtn.hidden = true;
      if (pauseRecBtn) {
        pauseRecBtn.hidden = false;
        pauseRecBtn.innerHTML = `<i class="fa-solid fa-pause"></i><span>${i18n.recPause || 'Pause'}</span>`;
      }
      if (stopRecBtn) stopRecBtn.hidden = false;
      if (recDot) recDot.className = 'dv-au-dot is-rec';
      if (recState) recState.textContent = i18n.recActive || 'Grabando...';
      setStatus('');
    } catch (err) {
      console.warn('[audio rec]', err);
      setStatus(i18n.micError || 'Microphone error', true);
    }
  });

  pauseRecBtn?.addEventListener('click', () => {
    if (!mediaRecorder) return;
    if (mediaRecorder.state === 'recording') {
      mediaRecorder.pause();
      pauseRecBtn.innerHTML = `<i class="fa-solid fa-play"></i><span>${i18n.recResume || 'Resume'}</span>`;
      if (recDot) recDot.className = 'dv-au-dot is-paused';
      if (recState) recState.textContent = i18n.recPaused || 'Paused';
    } else if (mediaRecorder.state === 'paused') {
      mediaRecorder.resume();
      pauseRecBtn.innerHTML = `<i class="fa-solid fa-pause"></i><span>${i18n.recPause || 'Pause'}</span>`;
      if (recDot) recDot.className = 'dv-au-dot is-rec';
      if (recState) recState.textContent = i18n.recActive || 'Recording...';
    }
  });

  stopRecBtn?.addEventListener('click', () => {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    }
  });

  // Subida Drag & Drop
  const dropZone = $('auUploadPane');
  const fileInp = $('auFileInput');
  $('auPickBtn')?.addEventListener('click', () => fileInp?.click());
  dropZone?.addEventListener('click', (e) => {
    if (e.target === dropZone || e.target.closest('i, strong, span')) fileInp?.click();
  });
  fileInp?.addEventListener('change', () => {
    const f = fileInp.files?.[0];
    if (f) {
      loadAudioBlob(f, f.name);
      setStatus('');
    }
    fileInp.value = '';
  });
  ['dragenter', 'dragover'].forEach((ev) => {
    dropZone?.addEventListener(ev, (e) => {
      e.preventDefault();
      dropZone.classList.add('is-drag');
    });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    dropZone?.addEventListener(ev, (e) => {
      e.preventDefault();
      dropZone.classList.remove('is-drag');
    });
  });
  dropZone?.addEventListener('drop', (e) => {
    const f = e.dataTransfer?.files?.[0];
    if (f) {
      loadAudioBlob(f, f.name);
      setStatus('');
    }
  });

  // Limpiar audio
  $('auClearAudioBtn')?.addEventListener('click', () => {
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = '';
    currentBlob = null;
    if ($('auPlayer')) $('auPlayer').removeAttribute('src');
    if ($('auPlayerBox')) $('auPlayerBox').hidden = true;
    if (recTimer) recTimer.textContent = '00:00';
    if (recState) recState.textContent = i18n.recIdle || 'Ready';
    syncStatsAndTimestamps();
  });

  // Dictado en Vivo (Web Speech API)
  $('auLiveToggleBtn')?.addEventListener('click', () => {
    if (!isSpeechSupported()) {
      setStatus(i18n.liveUnsupported || 'Not supported', true);
      return;
    }
    if (speechActive) {
      stopLiveSpeech();
      setStatus(i18n.liveStopped || 'Stopped');
      return;
    }

    const interimBox = $('auInterimBox');
    const out = $('auOutput');
    speechRec = createLiveSpeech({
      lang: state.llang,
      onInterim: (txt) => {
        if (!interimBox) return;
        interimBox.hidden = !txt;
        interimBox.textContent = txt;
      },
      onFinal: (chunk) => {
        if (!out || !chunk) return;
        const prev = out.value.trim();
        out.value = prev ? `${prev} ${chunk}` : chunk;
        syncStatsAndTimestamps();
      },
      onError: (code) => {
        setStatus(`Web Speech: ${code}`, true);
        stopLiveSpeech();
      },
      onEnd: () => {
        if (speechActive) {
          try { speechRec?.start(); } catch { stopLiveSpeech(); }
        }
      }
    });

    if (speechRec) {
      speechActive = true;
      speechRec.start();
      const btn = $('auLiveToggleBtn');
      if (btn) btn.innerHTML = `<i class="fa-solid fa-stop"></i><span>${i18n.liveStop || 'Stop'}</span>`;
      setStatus(i18n.liveListening || 'Listening...');
    }
  });

  // Transcripción Gemini Audio AI
  $('auRunGeminiBtn')?.addEventListener('click', async () => {
    if (!currentBlob) {
      setStatus(i18n.noAudioMsg || 'No audio', true);
      return;
    }
    const btn = $('auRunGeminiBtn');
    if (btn) btn.disabled = true;
    try {
      const res = await runGeminiAudioTranscription({
        blob: currentBlob,
        mode: state.gmode,
        langHint: state.glang,
        onStatus: (phase) => {
          const map = {
            encoding: i18n.statusEncoding,
            uploading: i18n.statusUploading,
            processing: i18n.statusProcessing,
            transcribing: i18n.statusTranscribing
          };
          setStatus(map[phase] || '...');
        }
      });

      if (!res.ok) {
        const msgMap = {
          no_key: i18n.noKeyMsg,
          need_user_key_large: i18n.needKeyLargeMsg,
          too_large: i18n.tooLargeMsg,
          rate_limit: i18n.limitMsg
        };
        setStatus(msgMap[res.errorCode] || res.error || 'Error', true);
        return;
      }

      if ($('auOutput')) $('auOutput').value = res.text;
      syncStatsAndTimestamps();
      setStatus(res.usedFilesApi ? (i18n.doneFilesMsg || i18n.doneMsg) : (i18n.doneMsg || 'Done!'));
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // Eventos del output
  $('auOutput')?.addEventListener('input', syncStatsAndTimestamps);

  // Clic en chips de timestamp
  $('auTsList')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-jump-sec]');
    const player = $('auPlayer');
    if (!chip || !player) return;
    const sec = parseInt(chip.dataset.jumpSec || '0', 10) || 0;
    player.currentTime = sec;
    player.play().catch(() => {});
  });

  // Exportaciones y acciones
  $('auCopyBtn')?.addEventListener('click', (e) => {
    const val = $('auOutput')?.value || '';
    if (val) wicopy(val, e.currentTarget, i18n.copiedMsg || 'Copied!');
  });
  $('auClearTextBtn')?.addEventListener('click', () => {
    if ($('auOutput')) $('auOutput').value = '';
    syncStatsAndTimestamps();
    setStatus('');
  });
  $('auExpTxtBtn')?.addEventListener('click', () => {
    const val = $('auOutput')?.value || '';
    if (val.trim()) downloadFile(val, 'transcripcion.txt', 'text/plain;charset=utf-8');
  });
  $('auExpMdBtn')?.addEventListener('click', () => {
    const val = $('auOutput')?.value || '';
    if (val.trim()) downloadFile(val, 'transcripcion.md', 'text/markdown;charset=utf-8');
  });
  $('auExpSrtBtn')?.addEventListener('click', () => {
    const val = $('auOutput')?.value || '';
    if (!val.trim()) return;
    const dur = Number($('auPlayer')?.duration) || 0;
    downloadFile(convertToSrt(val, dur), 'subtitulos.srt', 'text/plain;charset=utf-8');
  });
  $('auOpenMdBtn')?.addEventListener('click', () => {
    const val = $('auOutput')?.value || '';
    if (!val.trim()) return;
    savels(LS_MD, val, 24);
    const target = i18n.idioma && i18n.idioma !== 'es' ? `/${i18n.idioma}/lector-md` : '/lector-md';
    window.location.href = target;
  });

  document.addEventListener('astro:before-preparation', cleanup, { once: true });
}

initAudio();
document.addEventListener('astro:page-load', initAudio);
