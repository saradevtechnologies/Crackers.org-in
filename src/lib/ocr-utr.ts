'use client';

import { extractUtr } from './utr-extract';

/**
 * Reads the UPI transaction ID (UTR) from a payment screenshot, in the browser.
 * tesseract.js (and its English data) is downloaded only when a screenshot is picked, and the image never
 * leaves the phone for this. Any failure or a slow phone just returns null: the customer types the UTR as before.
 */
export async function readUtrFromImage(file: File, timeoutMs = 30_000): Promise<string | null> {
  if (!file.type.startsWith('image/')) return null;
  let worker: { terminate: () => Promise<unknown> } | null = null;
  const work = (async () => {
    const { createWorker } = await import('tesseract.js');
    const w = await createWorker('eng');
    worker = w;
    const { data } = await w.recognize(await shrink(file));
    return extractUtr(data.text);
  })();
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs));
  try {
    return await Promise.race([work, timeout]);
  } catch {
    return null;
  } finally {
    // Free the worker's memory whether it finished, failed or timed out.
    work.finally(() => (worker as { terminate: () => Promise<unknown> } | null)?.terminate().catch(() => {})).catch(() => {});
  }
}

/** Phone screenshots are large; 1600 px on the long side is plenty for OCR and much faster. */
async function shrink(file: File): Promise<Blob | File> {
  try {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    if (scale === 1) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | File>((resolve) => canvas.toBlob((b) => resolve(b ?? file), 'image/png'));
  } catch {
    return file;
  }
}
