import type { ReactNode } from 'react';
import { EmptyState } from '../components/States';

interface SectionPlaceholderPageProps {
  title: string;
  subtitle: string;
  emptyTitle: string;
  emptyDescription: string;
  action?: ReactNode;
}

export function SectionPlaceholderPage({
  title,
  subtitle,
  emptyTitle,
  emptyDescription,
  action,
}: SectionPlaceholderPageProps) {
  return (
    <section className="space-y-6">
      <div className="border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{title}</h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">{subtitle}</p>
      </div>

      <EmptyState title={emptyTitle} description={emptyDescription} action={action} />
    </section>
  );
}
