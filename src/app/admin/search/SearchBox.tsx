/** One box for everything: order number, phone, shop ID, BLK number, LR number, name. */
export function SearchBox({ defaultValue = '' }: { defaultValue?: string }) {
  return (
    <form action="/admin/search" className="flex h-12 items-center gap-2 rounded-full border border-line bg-white pl-4 pr-1 shadow-soft focus-within:border-gold focus-within:shadow-glow">
      <span aria-hidden="true">🔍</span>
      <label htmlFor="admin-q" className="sr-only">
        Search
      </label>
      <input
        id="admin-q"
        name="q"
        defaultValue={defaultValue}
        placeholder="Order no., phone, shop ID, BLK no., LR no. or name"
        className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none"
        autoComplete="off"
      />
      <button className="btn-primary min-h-[40px] rounded-full px-4 text-sm">Search</button>
    </form>
  );
}
