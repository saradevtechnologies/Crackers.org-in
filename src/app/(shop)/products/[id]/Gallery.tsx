'use client';

import { useState } from 'react';
import { ProductImage } from '@/components/ProductImage';

/** Main photo with up to 2 more as thumbnails. */
export function Gallery({ photos, name }: { photos: string[]; name: string }) {
  const [i, setI] = useState(0);
  return (
    <div className="flex flex-col gap-3">
      <ProductImage src={photos[i] ?? null} alt={name} className="aspect-square w-full" />
      {photos.length > 1 && (
        <div className="flex gap-2">
          {photos.map((p, j) => (
            <button
              key={p}
              type="button"
              aria-label={`Photo ${j + 1}`}
              aria-pressed={i === j}
              onClick={() => setI(j)}
              className={`overflow-hidden rounded-xl border-2 ${i === j ? 'border-maroon' : 'border-transparent'}`}
            >
              <ProductImage src={p} alt="" className="h-16 w-16" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
