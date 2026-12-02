'use client';

import { useState } from 'react';
import { Dialog, useToast } from '@/components/Feedback';
import { Icon } from '@/components/ui';

/** Copies a value and confirms with a toast. */
export function CopyButton({ value, label = 'Copy', className = '' }: { value: string; label?: string; className?: string }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          toast({ text: `Copied ${value}`, tone: 'info' });
          window.setTimeout(() => setDone(false), 1500);
        } catch {
          toast({ text: 'Copy blocked by the browser. Select the text instead.', tone: 'error' });
        }
      }}
      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-navy transition hover:border-[#D9CBB0] hover:bg-cream ${className}`}
    >
      <Icon name={done ? 'check' : 'copy'} size={14} />
      {done ? 'Copied' : label}
    </button>
  );
}

/** Thumbnail that opens a zoomable full view. PDFs open in a new tab. */
export function ProofPreview({ url, alt, className = '' }: { url: string; alt: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(false);
  const isPdf = /\.pdf(\?|$)/i.test(url);
  if (isPdf)
    return (
      <a href={url} target="_blank" rel="noreferrer" className={`flex items-center justify-center gap-2 rounded-xl border border-line bg-cream text-sm font-medium ${className}`}>
        <Icon name="file" /> Open PDF
      </a>
    );
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`group relative overflow-hidden rounded-xl border border-line bg-[#F7F5F0] ${className}`} aria-label={`Zoom: ${alt}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={alt} className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.03]" />
        <span className="absolute bottom-2 right-2 rounded-full bg-navy/80 px-2 py-0.5 text-[11px] font-semibold text-white">Tap to zoom</span>
      </button>
      <Dialog open={open} onClose={() => { setOpen(false); setZoom(false); }} title={alt} wide>
        <div className={`max-h-[75vh] overflow-auto rounded-xl bg-[#F7F5F0] ${zoom ? 'cursor-zoom-out' : 'cursor-zoom-in'}`} onClick={() => setZoom((z) => !z)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={alt} className={zoom ? 'max-w-none' : 'mx-auto max-h-[72vh] w-auto'} style={zoom ? { width: '200%' } : undefined} />
        </div>
        <a href={url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-medium">
          Open full size in a new tab
        </a>
      </Dialog>
    </>
  );
}
