import { PageSkeleton } from '@/components/admin/kit';

/** Outline of the page while it loads (instead of a full-screen spinner). */
export default function Loading() {
  return <PageSkeleton rows={6} />;
}
