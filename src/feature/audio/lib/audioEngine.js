// src/feature/audio/lib/audioEngine.js
// ⚡ Motor dual de Audio a Texto (0 dependencias npm):
// 1. Web Speech API (dictado en vivo 100% local, gratis e ilimitado)
// 2. Google Gemini Multimodal (inlineData <= 15 MB + Gemini Files API > 15 MB con key propia de /ajustes)

import { getUserKeys, DAILY_LIMIT } from '@servicios/googleApi.js';
import { wiRateLimit } from '@widev/ratelimit.js';

export const INLINE_LIMIT_BYTES = 15 * 1024 * 1024;
export const FILES_LIMIT_BYTES = 100 * 1024 * 1024;

const AUDIO_MODELS = ['gemini-2.5-flash', 'gemini-flash-latest'];

const LANG_NAMES = {
  auto: '',
  es: 'en español',
  en: 'in English',
  pt: 'em português'
};

const AUDIO_PROMPTS = {
  exact:
    'Transcribe fielmente todo el contenido hablado en este audio palabra por palabra, respetando puntuación y saltos de párrafo naturales. Devuelve únicamente la transcripción, sin comentarios ni introducciones.',
  clean:
    'Transcribe este audio produciendo un texto limpio y profesional: elimina muletillas ("eh", "este", repeticiones innecesarias), corrige puntuación y organiza en párrafos claros. Devuelve únicamente el texto limpio.',
  timestamps:
    'Transcribe este audio agregando marcas de tiempo exactas al inicio de cada intervención o cambio de tema en formato [mm:ss] (ej: [00:12] Hablante 1: ...). Si detectas más de una voz, identifícalas como Hablante 1, Hablante 2, etc. Devuelve solo la transcripción.',
  summary:
    'Escucha este audio y genera en formato Markdown limpio: 1) un título breve, 2) un resumen ejecutivo de 2–3 líneas y 3) viñetas con los puntos clave, acuerdos y tareas accionables.'
};

export function isSpeechSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function createLiveSpeech({ lang = 'es-PE', onInterim, onFinal, onError, onEnd } = {}) {
  const Ctor = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
  if (!Ctor) return null;

  const rec = new Ctor();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;

  rec.onresult = (event) => {
    let interim = '';
    let finalChunk = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const res = event.results[i];
      const txt = res[0]?.transcript || '';
      if (res.isFinal) {
        finalChunk += txt;
      } else {
        interim += txt;
      }
    }
    if (finalChunk && onFinal) onFinal(finalChunk.trim());
    if (onInterim) onInterim(interim.trim());
  };

  rec.onerror = (event) => {
    if (onError) onError(event?.error || 'unknown');
  };

  rec.onend = () => {
    if (onEnd) onEnd();
  };

  return rec;
}

export function normalizeMimeType(fileOrBlob) {
  const raw = String(fileOrBlob?.type || '').split(';')[0].trim().toLowerCase();
  if (raw === 'audio/x-m4a' || raw === 'audio/m4a') return 'audio/mp4';
  if (raw === 'audio/mp3') return 'audio/mpeg';
  if (raw.startsWith('audio/') || raw === 'video/mp4' || raw === 'video/webm') return raw;

  const name = String(fileOrBlob?.name || '').toLowerCase();
  if (name.endsWith('.mp3')) return 'audio/mpeg';
  if (name.endsWith('.wav')) return 'audio/wav';
  if (name.endsWith('.m4a') || name.endsWith('.mp4')) return 'audio/mp4';
  if (name.endsWith('.ogg')) return 'audio/ogg';
  if (name.endsWith('.aac')) return 'audio/aac';
  if (name.endsWith('.flac')) return 'audio/flac';
  return 'audio/webm';
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de audio'));
    reader.readAsDataURL(blob);
  });
}

async function uploadToGeminiFiles(blob, mimeType, apiKey, onStatus) {
  const displayName = String(blob?.name || `audio-${Date.now()}`).slice(0, 80);
  if (onStatus) onStatus('uploading');

  // 1. Iniciar sesión de upload resumable
  const startRes = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(blob.size),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ file: { display_name: displayName } })
    }
  );

  if (!startRes.ok) {
    const errTxt = await startRes.text().catch(() => '');
    throw new Error(`Upload init failed (${startRes.status}): ${errTxt || startRes.statusText}`);
  }

  const uploadUrl = startRes.headers.get('x-goog-upload-url');
  if (!uploadUrl) {
    throw new Error('Missing upload URL from Gemini Files API');
  }

  // 2. Subir binario
  const putRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(blob.size),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize'
    },
    body: blob
  });

  if (!putRes.ok) {
    const errTxt = await putRes.text().catch(() => '');
    throw new Error(`Audio upload failed (${putRes.status}): ${errTxt || putRes.statusText}`);
  }

  let fileMeta = (await putRes.json())?.file;
  if (!fileMeta?.uri) {
    throw new Error('Gemini Files API did not return a file URI');
  }

  // 3. Esperar si sigue procesando (audios largos)
  let retries = 0;
  while (fileMeta.state === 'PROCESSING' && retries < 24) {
    if (onStatus) onStatus('processing');
    await new Promise((r) => setTimeout(r, 2000));
    const pollRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileMeta.name}?key=${encodeURIComponent(apiKey)}`
    );
    if (!pollRes.ok) break;
    fileMeta = await pollRes.json();
    retries += 1;
  }

  if (fileMeta.state === 'FAILED') {
    throw new Error('Gemini could not process this audio file');
  }

  return fileMeta;
}

async function deleteGeminiFile(fileName, apiKey) {
  if (!fileName || !apiKey) return;
  try {
    await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`,
      { method: 'DELETE' }
    );
  } catch {}
}

export async function runGeminiAudioTranscription({
  blob,
  mode = 'clean',
  langHint = 'auto',
  onStatus
} = {}) {
  if (!blob) {
    return { ok: false, errorCode: 'no_audio', error: 'No audio provided' };
  }

  const user = getUserKeys();
  const envKey = String(import.meta.env.PUBLIC_GOOGLE_GEMINI || '').trim();
  const usingUserKey = Boolean(user.geminiKey);
  const apiKey = user.geminiKey || envKey;

  if (!apiKey) {
    return { ok: false, errorCode: 'no_key', error: 'No Gemini API Key' };
  }

  if (blob.size > FILES_LIMIT_BYTES) {
    return { ok: false, errorCode: 'too_large', error: 'Audio exceeds 100 MB limit' };
  }

  const useFilesApi = blob.size > INLINE_LIMIT_BYTES;
  if (useFilesApi && !usingUserKey) {
    return { ok: false, errorCode: 'need_user_key_large', error: 'Files > 15 MB require own API key' };
  }

  const rl = wiRateLimit('google_gemini_hoy', DAILY_LIMIT, 'dia');
  if (!usingUserKey && !rl.ok) {
    return { ok: false, errorCode: 'rate_limit', waitMin: rl.min, error: 'Daily limit reached' };
  }

  const mimeType = normalizeMimeType(blob);
  const basePrompt = AUDIO_PROMPTS[mode] || AUDIO_PROMPTS.clean;
  const langNote = LANG_NAMES[langHint] ? ` Respeta o redacta el resultado ${LANG_NAMES[langHint]}.` : '';
  const prompt = `${basePrompt}${langNote}`;

  let uploadedMeta = null;
  try {
    let mediaPart;
    if (useFilesApi) {
      uploadedMeta = await uploadToGeminiFiles(blob, mimeType, apiKey, onStatus);
      mediaPart = { fileData: { mimeType, fileUri: uploadedMeta.uri } };
    } else {
      if (onStatus) onStatus('encoding');
      const base64Data = await blobToBase64(blob);
      mediaPart = { inlineData: { mimeType, data: base64Data } };
    }

    if (onStatus) onStatus('transcribing');
    const body = {
      contents: [
        {
          parts: [{ text: prompt }, mediaPart]
        }
      ],
      generationConfig: { temperature: mode === 'summary' ? 0.25 : 0.1 }
    };

    let lastErr = 'Gemini request failed';
    for (const model of AUDIO_MODELS) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          }
        );
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (res.ok && text) {
          if (!usingUserKey) rl.fail();
          return { ok: true, text: text.trim(), model, usedFilesApi: useFilesApi };
        }
        lastErr = data?.error?.message || `HTTP ${res.status}`;
      } catch (err) {
        lastErr = err?.message || lastErr;
      }
    }

    return { ok: false, errorCode: 'api_error', error: lastErr };
  } catch (err) {
    return { ok: false, errorCode: 'api_error', error: err?.message || 'Audio processing error' };
  } finally {
    if (uploadedMeta?.name) {
      deleteGeminiFile(uploadedMeta.name, apiKey);
    }
  }
}

/**
 * Extrae marcas [mm:ss] o [hh:mm:ss] únicas para chips de salto rápido en el reproductor
 */
export function parseTimestamps(text = '') {
  const re = /\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]/g;
  const seen = new Set();
  const list = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    const hasHours = m[3] !== undefined;
    const h = hasHours ? parseInt(m[1], 10) : 0;
    const min = hasHours ? parseInt(m[2], 10) : parseInt(m[1], 10);
    const sec = hasHours ? parseInt(m[3], 10) : parseInt(m[2], 10);
    const total = h * 3600 + min * 60 + sec;
    if (seen.has(total)) continue;
    seen.add(total);
    const label = hasHours
      ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
      : `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    list.push({ label, seconds: total });
    if (list.length >= 40) break;
  }
  return list.sort((a, b) => a.seconds - b.seconds);
}

function fmtSrtTime(sec = 0) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')},000`;
}

/**
 * Convierte transcripción con marcas [mm:ss] (o líneas simples) a formato de subtítulos .srt
 */
export function convertToSrt(text = '', totalDurationSec = 0) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return '';

  const lineRe = /^\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]\s*(.*)$/;
  const timed = [];

  for (const line of lines) {
    const m = line.match(lineRe);
    if (m) {
      const hasHours = m[3] !== undefined;
      const h = hasHours ? parseInt(m[1], 10) : 0;
      const min = hasHours ? parseInt(m[2], 10) : parseInt(m[1], 10);
      const sec = hasHours ? parseInt(m[3], 10) : parseInt(m[2], 10);
      const content = (m[4] || '').trim();
      if (content) timed.push({ start: h * 3600 + min * 60 + sec, text: content });
    }
  }

  if (timed.length > 0) {
    return timed
      .map((item, idx) => {
        const nextStart = timed[idx + 1]?.start;
        const end = nextStart && nextStart > item.start
          ? nextStart
          : Math.max(item.start + 4, idx === timed.length - 1 && totalDurationSec > item.start ? totalDurationSec : item.start + 4);
        return `${idx + 1}\n${fmtSrtTime(item.start)} --> ${fmtSrtTime(end)}\n${item.text}`;
      })
      .join('\n\n');
  }

  // Fallback si no había timestamps: repartir en bloques de 5 segundos por línea
  return lines
    .map((txt, idx) => {
      const start = idx * 5;
      return `${idx + 1}\n${fmtSrtTime(start)} --> ${fmtSrtTime(start + 5)}\n${txt}`;
    })
    .join('\n\n');
}
