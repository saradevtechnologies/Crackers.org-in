import { sampleImageFor } from '@/lib/sample-images';

/** Product photo, or the demo picture for sample products, or a plain box. Safe in server and client components. */
export function ProductImage({ src: rawSrc, alt, className = '' }: { src: string | null; alt: string; className?: string }) {
  const src = rawSrc || sampleImageFor(alt);
  if (!src)
    return (
      <div className={`flex items-center justify-center rounded-xl bg-[#F6EBD6] text-xs text-[#8A7456] ${className}`}>
        No photo
      </div>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" className={`rounded-xl bg-[#F6EBD6] object-cover ${className}`} />;
}
