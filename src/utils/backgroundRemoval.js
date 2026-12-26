/**
 * Automatic Client-Side Background Removal for ButtonMaker
 * Runs @huggingface/transformers (Xenova/modnet, Apache-2.0) inside a dedicated Web Worker
 * with WebGPU acceleration and automatic WASM fallback.
 * 100% free, client-side only, cached automatically by the browser Cache API.
 */

let sharedWorker = null;
const pendingRequests = new Map();
let requestCounter = 0;

function getWorker() {
  if (sharedWorker) return sharedWorker;

  sharedWorker = new Worker(
    new URL('../workers/bgRemovalWorker.js', import.meta.url),
    { type: 'module' }
  );

  sharedWorker.onmessage = (event) => {
    const { id, type, blob, error, ...progressData } = event.data || {};
    const entry = pendingRequests.get(id);
    if (!entry) return;

    if (type === 'progress') {
      entry.resetTimeout();
      if (typeof entry.onProgress === 'function') {
        entry.onProgress(progressData);
      }
    } else if (type === 'result') {
      entry.cleanup();
      entry.resolve(blob);
    } else if (type === 'error') {
      entry.cleanup();
      entry.reject(new Error(error || 'Achtergrond verwijderen mislukt'));
    }
  };

  sharedWorker.onerror = (err) => {
    const error = new Error(err?.message || 'AI Worker kon niet worden gestart');
    for (const [, entry] of pendingRequests) {
      entry.cleanup();
      entry.reject(error);
    }
    pendingRequests.clear();
    sharedWorker.terminate();
    sharedWorker = null;
  };

  return sharedWorker;
}

/**
 * Safely converts a base64 Data URL to a native Blob without relying on fetch(data:).
 */
function dataUrlToBlob(dataUrl) {
  try {
    const parts = dataUrl.split(',');
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/png';
    const bstr = atob(parts[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  } catch (e) {
    console.warn('dataUrlToBlob fallback failed:', e);
    return null;
  }
}

/**
 * Normalizes any image input (Blob, File, HTMLImageElement, or Data/HTTP URL) into a Blob
 */
async function prepareInputBlob(imageSource) {
  if (imageSource instanceof Blob) {
    return imageSource;
  }

  if (typeof imageSource === 'string') {
    if (imageSource.startsWith('data:')) {
      const b = dataUrlToBlob(imageSource);
      if (b) return b;
    }
    const res = await fetch(imageSource);
    return await res.blob();
  }

  if (imageSource instanceof HTMLImageElement) {
    if (imageSource.src && imageSource.src.startsWith('data:')) {
      const b = dataUrlToBlob(imageSource.src);
      if (b) return b;
    }
    const canvas = document.createElement('canvas');
    canvas.width = imageSource.naturalWidth || imageSource.width || 800;
    canvas.height = imageSource.naturalHeight || imageSource.height || 800;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(imageSource, 0, 0);
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  throw new Error('Niet-ondersteund afbeeldingstype');
}

export async function removeImageBackground(imageSource, onProgress) {
  const inputBlob = await prepareInputBlob(imageSource);
  const worker = getWorker();
  const id = ++requestCounter;

  return new Promise((resolve, reject) => {
    let timeoutId = null;

    const cleanup = () => {
      if (timeoutId) clearTimeout(timeoutId);
      pendingRequests.delete(id);
    };

    const resetTimeout = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        cleanup();
        reject(new Error('Time-out bij verwerken van AI model'));
      }, 120000);
    };

    pendingRequests.set(id, { resolve, reject, onProgress, cleanup, resetTimeout });
    resetTimeout();

    worker.postMessage({ type: 'process', id, blob: inputBlob });
  });
}

/**
 * Converts a Blob to an HTMLImageElement and data URL
 */
export function blobToImage(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      const img = new Image();
      img.onload = () => resolve({ img, dataUrl });
      img.onerror = (err) => reject(err);
      img.src = dataUrl;
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(blob);
  });
}
