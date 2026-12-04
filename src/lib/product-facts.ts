/** Rates shown for a product. `price` is per box (or pack); per piece is worked out from the box contents. */
export function productFacts(p: { mrp: number | string; price: number | string; pieces_per_box?: number | null }) {
  const mrp = Number(p.mrp);
  const box = Number(p.price);
  const pieces = p.pieces_per_box && p.pieces_per_box > 0 ? p.pieces_per_box : null;
  const perPiece = pieces ? Math.round((box / pieces) * 100) / 100 : null;
  const off = mrp > box ? Math.round(((mrp - box) / mrp) * 100) : 0;
  return { mrp, box, pieces, perPiece, off };
}

/** Photos to show, first is the main one. */
export function productPhotos(p: { image_urls?: string[] | null; image_url?: string | null }) {
  const list = (p.image_urls ?? []).filter(Boolean);
  return list.length ? list : p.image_url ? [p.image_url] : [];
}
