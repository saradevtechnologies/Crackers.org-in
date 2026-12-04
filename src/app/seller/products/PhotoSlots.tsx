'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { ProductImage } from '@/components/ProductImage';

export const MAX_PHOTOS = 3;

/** Up to 3 product photos. The first one is the main photo. */
export function PhotoSlots({ value, onChange, onError }: { value: string[]; onChange: (v: string[]) => void; onError: (m: string | null) => void }) {
  const [busy, setBusy] = useState(false);

  const upload = async (files: FileList) => {
    const room = MAX_PHOTOS - value.length;
    const list = Array.from(files).slice(0, room);
    if (list.some((f) => f.size > 3 * 1024 * 1024)) return onError('Each photo must be under 3 MB.');
    if (list.some((f) => !/^image\/(jpeg|png|webp)$/.test(f.type))) return onError('Use JPG, PNG or WebP photos.');
    setBusy(true);
    onError(null);
    const supabase = createClient();
    const { data: auth } = await supabase.auth.getUser();
    const added: string[] = [];
    for (const f of list) {
      const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `${auth.user?.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from('product-images').upload(path, f, { contentType: f.type, cacheControl: '31536000' });
      if (error) {
        onError('A photo could not be uploaded. Try again.');
        break;
      }
      added.push(supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl);
    }
    setBusy(false);
    if (added.length) onChange([...value, ...added].slice(0, MAX_PHOTOS));
  };

  const move = (i: number) => {
    const v = [...value];
    [v[0], v[i]] = [v[i], v[0]];
    onChange(v);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">
        Photos <span className="font-normal text-muted">(at least 1, up to 3; the first is the main photo)</span>
      </p>
      <div className="flex flex-wrap gap-3">
        {value.map((src, i) => (
          <div key={src} className="flex w-28 flex-col gap-1">
            <ProductImage src={src} alt={`Photo ${i + 1}`} className="h-28 w-28" />
            <div className="flex justify-between text-xs">
              {i === 0 ? (
                <span className="font-semibold text-leaf-dark">Main</span>
              ) : (
                <button type="button" className="text-navy underline" onClick={() => move(i)}>
                  Make main
                </button>
              )}
              <button type="button" className="text-maroon underline" onClick={() => onChange(value.filter((_, j) => j !== i))}>
                Remove
              </button>
            </div>
          </div>
        ))}
        {value.length < MAX_PHOTOS && (
          <label className="flex h-28 w-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line bg-cream text-center text-xs font-medium text-navy hover:border-gold">
            <span className="text-2xl" aria-hidden="true">
              +
            </span>
            {busy ? 'Uploading…' : value.length ? 'Add photo' : 'Add photo (required)'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                if (e.target.files?.length) upload(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        )}
      </div>
    </div>
  );
}
