// src/feature/text/lib/ocrEngine.js
// Motor dual OCR: Tesseract.js (100% local bajo demanda) + Gemini Vision AI (reusa /ajustes)

import { getUserKeys, DAILY_LIMIT } from '@servicios/googleApi.js';
import { wiRateLimit } from '@widev/ratelimit.js';

let tesseractPromise = null;

async function getTesseract() {
  if (!tesseractPromise) {
    const cdnUrl = 'https://esm.sh/tesseract.js@5';
    tesseractPromise = import(/* @vite-ignore */ cdnUrl).then((m) => m.default || m);
  }
  return tesseractPromise;
}

export async function runTesseractOcr(imageSource, lang = 'spa+eng', onProgress) {
  const Tesseract = await getTesseract();
  const result = await Tesseract.recognize(imageSource, lang, {
    logger: (m) => {
      if (m.status === 'recognizing text' && onProgress) {
        onProgress(Math.round((m.progress || 0) * 100));
      }
    }
  });
  return String(result?.data?.text || '').trim();
}

const GEMINI_PROMPTS = {
  exact: 'Transcribe fielmente todo el texto visible en esta imagen respetando saltos de línea y formato. Devuelve solo el texto transcrito, sin explicaciones.',
  clean: 'Transcribe todo el texto visible en esta imagen corrigiendo saltos de línea rotos para formar párrafos limpios y legibles. Devuelve solo el texto.',
  markdown: 'Extrae el contenido de esta imagen y organízalo en Markdown limpio (usando tablas, listas o títulos si corresponde). Devuelve solo el Markdown.',
  summary: 'Lee el contenido de esta imagen y haz un resumen claro y directo en viñetas con los puntos clave.'
};

const VISION_MODELS = ['gemini-2.5-flash', 'gemini-flash-latest'];

export async function runGeminiVisionOcr(dataUrl, mode = 'exact') {
  const user = getUserKeys();
  const envKey = String(import.meta.env.PUBLIC_GOOGLE_GEMINI || '').trim();
  const usingUserKey = Boolean(user.geminiKey);
  const apiKey = user.geminiKey || envKey;

  if (!apiKey) {
    return { ok: false, errorCode: 'no_key', error: 'No Gemini API Key' };
  }

  const rl = wiRateLimit('google_gemini_hoy', DAILY_LIMIT, 'dia');
  if (!usingUserKey && !rl.ok) {
    return { ok: false, errorCode: 'rate_limit', waitMin: rl.min, error: 'Daily limit reached' };
  }

  const match = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    return { ok: false, errorCode: 'invalid_img', error: 'Invalid image data' };
  }

  const [, mimeType, base64Data] = match;
  const prompt = GEMINI_PROMPTS[mode] || GEMINI_PROMPTS.exact;
  const body = {
    contents: [
      {
        parts: [
          { text: prompt },
          { inlineData: { mimeType, data: base64Data } }
        ]
      }
    ],
    generationConfig: { temperature: 0.15 }
  };

  let lastErr = 'Gemini request failed';
  for (const model of VISION_MODELS) {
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
        return { ok: true, text: text.trim(), model };
      }
      lastErr = data?.error?.message || `HTTP ${res.status}`;
    } catch (err) {
      lastErr = err?.message || lastErr;
    }
  }

  return { ok: false, errorCode: 'api_error', error: lastErr };
}
