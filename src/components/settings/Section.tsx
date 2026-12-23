// One section of the settings page: a heading under a printed rule.
import { useId, type ReactNode } from 'react';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="border-t-2 border-hall py-5 first:border-t-0 first:pt-0">
      <h2 id={id} className="t-heading">
        {title}
      </h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}
