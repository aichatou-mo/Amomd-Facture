"use client";

import type { Language } from "./i18n";

/**
 * Moteur de transcription vocale multilingue 100% côté client (Web Worker + Whisper).
 * Utilisé automatiquement lorsque Web Speech API (SpeechRecognition) est bloqué par le navigateur
 * (ex: Opera, Edge, Brave, Firefox) ou ne prend pas en charge la langue sélectionnée (ex: Haoussa).
 * Zéro clé API requise, zéro dépendance serveur, mise en cache automatique dans le navigateur.
 */

const WHISPER_LANG_MAP: Record<Language, string> = {
  fr: "french",
  en: "english",
  ha: "hausa",
  ar: "arabic",
  es: "spanish",
  pt: "portuguese",
  de: "german",
  zh: "chinese",
};

const WORKER_SCRIPT = `
let transcriber = null;
let loadingPromise = null;

async function getTranscriber() {
  if (transcriber) return transcriber;
  if (!loadingPromise) {
    loadingPromise = (async () => {
      const mod = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0");
      if (mod.env) {
        mod.env.allowLocalModels = false;
        mod.env.useBrowserCache = true;
      }
      transcriber = await mod.pipeline(
        "automatic-speech-recognition",
        "Xenova/whisper-tiny",
        {
          dtype: "q8",
          progress_callback: (info) => {
            if (info && typeof info.progress === "number") {
              self.postMessage({ type: "progress", progress: Math.round(info.progress) });
            }
          },
        }
      );
      return transcriber;
    })();
  }
  return loadingPromise;
}

self.addEventListener("message", async (event) => {
  const { id, audio, language } = event.data || {};
  try {
    const asr = await getTranscriber();
    const out = await asr(audio, {
      language: language || "french",
      task: "transcribe",
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    const text = Array.isArray(out)
      ? out.map((x) => x.text || "").join(" ").trim()
      : (out && out.text ? String(out.text).trim() : "");
    self.postMessage({ type: "result", id, text });
  } catch (err) {
    self.postMessage({
      type: "error",
      id,
      error: err && err.message ? String(err.message) : "transcription_failed",
    });
  }
});
`;

let sharedWorker: Worker | null = null;
let sharedWorkerUrl: string | null = null;

function getWhisperWorker(): Worker {
  if (sharedWorker) return sharedWorker;
  const blob = new Blob([WORKER_SCRIPT], { type: "application/javascript" });
  sharedWorkerUrl = URL.createObjectURL(blob);
  sharedWorker = new Worker(sharedWorkerUrl, { type: "module" });
  return sharedWorker;
}

/**
 * Décode un Blob audio (webm/ogg/mp4) en Float32Array mono 16 kHz prêt pour Whisper.
 */
async function decodeAudioBlobTo16k(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const targetRate = 16000;
    const duration = Math.max(0.1, decoded.duration);
    const frameCount = Math.ceil(duration * targetRate);
    const offline = new OfflineAudioContext(1, frameCount, targetRate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } finally {
    try {
      await audioCtx.close();
    } catch {}
  }
}

export async function transcribeAudioBlobLocal(
  blob: Blob,
  lang: Language,
  onProgress?: (percent: number) => void
): Promise<string> {
  const pcm16k = await decodeAudioBlobTo16k(blob);
  const worker = getWhisperWorker();
  const reqId = `asr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  return new Promise<string>((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("timeout"));
    }, 90000);

    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data) return;
      if (data.type === "progress" && typeof data.progress === "number") {
        onProgress?.(data.progress);
        return;
      }
      if (data.id !== reqId) return;
      cleanup();
      if (data.type === "result") {
        resolve((data.text || "").trim());
      } else {
        reject(new Error(data.error || "transcription_failed"));
      }
    };

    const handleError = (err: ErrorEvent) => {
      cleanup();
      reject(new Error(err.message || "worker_error"));
    };

    const cleanup = () => {
      clearTimeout(timeout);
      worker.removeEventListener("message", handleMessage);
      worker.removeEventListener("error", handleError);
    };

    worker.addEventListener("message", handleMessage);
    worker.addEventListener("error", handleError);

    worker.postMessage(
      {
        id: reqId,
        audio: pcm16k,
        language: WHISPER_LANG_MAP[lang] || "french",
      },
      [pcm16k.buffer]
    );
  });
}
