import { Check } from 'lucide-react';
import { ORDER_STATUSES, ORDER_STATUS_LABELS, type OrderStatus } from '../lib/orders';

interface OrderMilestoneBarProps {
  status: OrderStatus;
}

export function OrderMilestoneBar({ status }: OrderMilestoneBarProps) {
  const currentIndex = ORDER_STATUSES.indexOf(status);

  return (
    <ol
      aria-label="Order milestones"
      className="grid grid-cols-5 gap-1.5 sm:gap-2"
    >
      {ORDER_STATUSES.map((step, index) => {
        const isDone = index < currentIndex || status === 'DISPATCHED';
        const isCurrent = index === currentIndex && status !== 'DISPATCHED';

        return (
          <li key={step} className="min-w-0 space-y-1.5">
            <div
              className={`h-1.5 w-full rounded-full transition-colors ${
                isDone
                  ? 'bg-emerald-700'
                  : isCurrent
                    ? 'bg-primary'
                    : 'bg-line'
              }`}
              aria-hidden="true"
            />
            <div className="flex items-center gap-1">
              {isDone ? (
                <Check
                  className="hidden h-3 w-3 shrink-0 text-emerald-700 sm:block"
                  aria-hidden="true"
                />
              ) : null}
              <span
                className={`truncate text-[10px] sm:text-[11px] ${
                  isDone
                    ? 'font-medium text-emerald-800'
                    : isCurrent
                      ? 'font-semibold text-primary'
                      : 'text-muted'
                }`}
              >
                {ORDER_STATUS_LABELS[step]}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
