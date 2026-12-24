// The app from the Home Screen reaches up under the phone's clock and battery, which are
// white. This is the page's own ground, kept behind them while the page scrolls. In a
// browser's tab it has no height at all.
import { cn } from '@/lib/utils';

export function ClockStrip({ className = 'bg-hall' }: { className?: string }) {
  return <div aria-hidden="true" className={cn('no-print fixed inset-x-0 top-0 z-30', className)} style={{ height: 'var(--safe-top)' }} />;
}
