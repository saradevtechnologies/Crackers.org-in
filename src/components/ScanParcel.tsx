'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
declare global {
  interface Window {
    BarcodeDetector?: new (o: { formats: string[] }) => Detector;
  }
}

/** Path of a parcel QR on this site ("/d/<token>"), or null for anything else. */
function parcelPath(raw: string) {
  try {
    const u = new URL(raw, window.location.origin);
    return /^\/d\/[A-Za-z0-9_-]{43}$/.test(u.pathname) ? u.pathname : null;
  } catch {
    return null;
  }
}

/**
 * "Scan parcel": uses the browser's QR reader where there is one (Chrome on Android).
 * Elsewhere it explains that the phone camera app does the same thing.
 */
export function ScanParcel() {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'idle' | 'scanning' | 'nocamera' | 'unsupported' | 'wrong'>('idle');

  useEffect(() => {
    if (state !== 'scanning') return;
    let stream: MediaStream | null = null;
    let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const detector = new window.BarcodeDetector!({ formats: ['qr_code'] });
        while (!stop) {
          const found = await detector.detect(video.current).catch(() => []);
          if (found.length) {
            const path = parcelPath(found[0].rawValue);
            if (path) {
              stop = true;
              router.push(path);
              return;
            }
            setState('wrong');
            return;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        setState('nocamera');
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [state, router]);

  const start = () => setState(window.BarcodeDetector && navigator.mediaDevices ? 'scanning' : 'unsupported');

  return (
    <div className="flex flex-col gap-2">
      {state !== 'scanning' && (
        <button type="button" className="btn-green min-h-[44px] w-fit" onClick={start}>
          📷 Scan parcel
        </button>
      )}
      {state === 'scanning' && (
        <div className="flex flex-col gap-2">
          <video ref={video} className="aspect-square w-full max-w-xs rounded-xl bg-black object-cover" muted playsInline />
          <button type="button" className="btn-ghost min-h-[40px] w-fit text-sm" onClick={() => setState('idle')}>
            Stop
          </button>
        </div>
      )}
      {state === 'unsupported' && (
        <p className="text-sm text-muted">Open your phone&apos;s camera app and point it at the QR code on the box, then tap the link that appears.</p>
      )}
      {state === 'nocamera' && <p className="text-sm text-maroon">Couldn&apos;t open the camera. Use your phone&apos;s camera app to scan the QR code on the box.</p>}
      {state === 'wrong' && <p className="text-sm text-maroon">That isn&apos;t a crackers.org.in parcel label. Scan the QR code on the box.</p>}
    </div>
  );
}
