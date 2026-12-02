'use client';

export function PrintButton() {
  return (
    <button type="button" className="btn-primary min-h-[44px]" onClick={() => window.print()}>
      🖨️ Print / Save as PDF
    </button>
  );
}
