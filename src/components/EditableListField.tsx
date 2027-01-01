import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';

interface EditableListFieldProps {
  label: string;
  helper?: string;
  items: string[];
  placeholder?: string;
  onChange: (next: string[]) => void;
}

export function EditableListField({
  label,
  helper,
  items,
  placeholder = 'Add an item...',
  onChange,
}: EditableListFieldProps) {
  const [draft, setDraft] = useState('');

  const handleAdd = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onChange([...items, trimmed]);
    setDraft('');
  };

  const handleUpdate = (index: number, value: string) => {
    const next = [...items];
    next[index] = value;
    onChange(next);
  };

  const handleRemove = (index: number) => {
    onChange(items.filter((_, idx) => idx !== index));
  };

  return (
    <div className="space-y-2.5">
      <div>
        <div className="text-sm font-medium text-ink">{label}</div>
        {helper && <p className="mt-0.5 text-xs text-ink-muted">{helper}</p>}
      </div>

      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line px-3.5 py-2.5 text-xs text-ink-muted">
            No items recorded yet.
          </div>
        ) : (
          items.map((item, idx) => (
            <div key={`${label}-${idx}`} className="flex items-start gap-2">
              <span className="mt-2.5 w-6 shrink-0 font-mono text-xs text-ink-muted tabular-nums">
                {String(idx + 1).padStart(2, '0')}
              </span>
              <input
                type="text"
                value={item}
                onChange={(e) => handleUpdate(idx, e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink transition-colors focus:border-accent"
              />
              <button
                type="button"
                aria-label={`Remove ${item || 'item'}`}
                onClick={() => handleRemove(idx)}
                className="mt-0.5 rounded-lg p-2 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-red-700 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="flex items-center gap-2 pt-1">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder={placeholder}
          className="min-w-0 flex-1 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface"
        />
        <button
          type="button"
          onClick={handleAdd}
          className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add
        </button>
      </div>
    </div>
  );
}
