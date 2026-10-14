import React, { useEffect } from 'react';
import { Check, CheckCheck, X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { EffectiveSeen, TickState, formatSeenWhen } from '../../utils/chatSeen';

// The small status mark on a person's OWN chat message. It sits in a little white
// chip so it reads clearly on the coloured bubble. The meaning never relies on colour
// alone: one tick = sent, two ticks = seen (grey = by some, blue = by everyone), and
// the words are in the label and in the "who has seen it" sheet.
export const TickBadge: React.FC<{ state: TickState; label: string }> = ({ state, label }) => (
  <span
    role="img"
    aria-label={label}
    title={label}
    className="inline-flex items-center rounded-full bg-white px-1 py-px"
  >
    {state === 'sent' ? (
      <Check className="w-3.5 h-3.5 text-gray-500" strokeWidth={3} aria-hidden="true" />
    ) : (
      <CheckCheck
        className={cn('w-3.5 h-3.5', state === 'all' ? 'text-blue-600' : 'text-gray-500')}
        strokeWidth={3}
        aria-hidden="true"
      />
    )}
  </span>
);

// "Who has seen this message" - opened from "Seen by 3 of 5" in a group chat.
export const SeenSheet: React.FC<{ seen: EffectiveSeen; onClose: () => void }> = ({ seen, onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const hiddenSeen = Math.max(0, seen.count - seen.seenBy.length);
  const hiddenNot = Math.max(0, seen.total - seen.count - seen.notSeenBy.length);

  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Who has seen this message"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-t-xl sm:rounded-xl w-full max-w-sm max-h-[80vh] flex flex-col shadow-xl text-gray-900"
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">
            Seen by {seen.count} of {seen.total}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-11 h-11 -mr-2 flex items-center justify-center rounded hover:bg-gray-100 text-gray-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-3 space-y-4">
          {seen.seenBy.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">Seen</h3>
              <ul>
                {seen.seenBy.map((p) => (
                  <li key={p.user_id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                    <span className="font-medium text-gray-900 truncate">{p.name}</span>
                    <span className="text-gray-600 shrink-0">Seen {formatSeenWhen(p.seen_at)}</span>
                  </li>
                ))}
              </ul>
              {hiddenSeen > 0 && <p className="text-xs text-gray-500 mt-1">and {hiddenSeen} more</p>}
            </section>
          )}
          {(seen.notSeenBy.length > 0 || hiddenNot > 0) && (
            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">Not yet</h3>
              <ul>
                {seen.notSeenBy.map((p) => (
                  <li key={p.user_id} className="py-1.5 text-sm font-medium text-gray-900">
                    {p.name}
                  </li>
                ))}
              </ul>
              {hiddenNot > 0 && <p className="text-xs text-gray-500 mt-1">and {hiddenNot} more</p>}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
