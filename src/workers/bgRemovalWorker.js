/**
 * Web Worker for client-side AI Background Removal
 * Uses @huggingface/transformers + Xenova/modnet (Apache-2.0, ~6.6MB quantized)
 * Runs off the main UI thread with WebGPU acceleration and automatic WASM fallback.
 */
import { env, pipeline, RawImage } from '@huggingface/transformers';

env.allowLocalModels = false;

const MODEL_ID = 'Xenova/modnet';
let segmenterPromise = null;

async function getSegmenter(onProgress) {
  if (segmenterPromise) return segmenterPromise;

  const progress_callback = (data) => {
    if (!data) return;
    if (data.status === 'progress' && typeof data.progress === 'number') {
      onProgress({
        key: 'fetch',
        percent: Math.min(100, Math.round(data.progress)),
        label: `AI model downloaden (${Math.min(100, Math.round(data.progress))}%)...`
      });
    } else if (data.status === 'initiate' || data.status === 'download') {
      onProgress({
        key: 'fetch',
        percent: 5,
        label: 'AI model downloaden...'
      });
    }
  };

  segmenterPromise = (async () => {
    const hasWebGPU = typeof navigator !== 'undefined' && !!navigator.gpu;
    if (hasWebGPU) {
      try {
        return await pipeline('background-removal', MODEL_ID, {
          device: 'webgpu',
          dtype: 'q8',
          progress_callback
        });
      } catch (gpuErr) {
        console.warn('WebGPU niet beschikbaar voor segmentatie, val terug op WASM:', gpuErr);
      }
    }

    return await pipeline('background-removal', MODEL_ID, {
      device: 'wasm',
      dtype: 'q8',
      progress_callback
    });
  })();

  try {
    return await segmenterPromise;
  } catch (err) {
    segmenterPromise = null;
    throw err;
  }
}

self.onmessage = async (event) => {
  const { type, id, blob } = event.data || {};
  if (type !== 'process') return;

  try {
    const sendProgress = (prog) => {
      self.postMessage({ id, type: 'progress', ...prog });
    };

    sendProgress({ key: 'init', percent: 10, label: 'AI model initialiseren...' });
    const segmenter = await getSegmenter(sendProgress);

    sendProgress({ key: 'compute', percent: 65, label: 'Achtergrond verwijderen...' });
    const inputImage = await RawImage.fromBlob(blob);
    const resultImage = await segmenter(inputImage);

    sendProgress({ key: 'encode', percent: 92, label: 'Transparantie toepassen...' });
    const outBlob = await resultImage.toBlob('image/png');

    self.postMessage({ id, type: 'result', blob: outBlob });
  } catch (error) {
    console.error('Worker achtergrondverwijdering fout:', error);
    self.postMessage({
      id,
      type: 'error',
      error: error?.message || 'Onbekende fout in AI worker'
    });
  }
};
