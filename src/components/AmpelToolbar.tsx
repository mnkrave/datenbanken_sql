import { useId, useState } from 'react';
import { BookmarkPlus, Check, ListPlus, Plus } from 'lucide-react';
import type { AmpelStatus, PracticeList } from '../types/sql';

export const AMPEL_META: Record<
  AmpelStatus,
  { label: string; shortLabel: string; hint: string }
> = {
  red: {
    label: 'Rot · Nochmal üben',
    shortLabel: 'Rot',
    hint: 'Schwer oder Fehler gemacht – unbedingt wiederholen',
  },
  yellow: {
    label: 'Gelb · Unsicher',
    shortLabel: 'Gelb',
    hint: 'Teilweise unsicher – bald nochmal lösen',
  },
  green: {
    label: 'Grün · Sitzt sicher',
    shortLabel: 'Grün',
    hint: 'Sicher beherrscht (auch auf Papier)',
  },
};

export const AMPEL_ORDER: AmpelStatus[] = ['red', 'yellow', 'green'];

interface AmpelBadgeProps {
  status?: AmpelStatus;
  compact?: boolean;
}

export function AmpelBadge({ status, compact = false }: AmpelBadgeProps) {
  if (!status) return null;
  const meta = AMPEL_META[status];
  return (
    <span
      className={`ampel-pill ampel-pill--${status} ${compact ? 'ampel-pill--compact' : ''}`}
      title={meta.label}
    >
      <span className={`ampel-dot ampel-dot--${status}`} aria-hidden="true" />
      <span>{meta.shortLabel}</span>
    </span>
  );
}

interface AmpelToolbarProps {
  exerciseId: string;
  ampelStatus?: AmpelStatus;
  lists: PracticeList[];
  onSetAmpel: (exerciseId: string, status: AmpelStatus | null) => void;
  onToggleListItem: (listId: string, exerciseId: string, present: boolean) => void;
  onCreateList: (
    name: string,
    color: AmpelStatus,
    initialExerciseId?: string
  ) => Promise<void>;
}

export function AmpelToolbar({
  exerciseId,
  ampelStatus,
  lists,
  onSetAmpel,
  onToggleListItem,
  onCreateList,
}: AmpelToolbarProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [newListColor, setNewListColor] = useState<AmpelStatus>(ampelStatus ?? 'red');
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pickerId = useId();
  const inputId = useId();

  const containingCount = lists.filter((l) => l.exerciseIds.includes(exerciseId)).length;

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) {
      setErrorMsg('Bitte gib einen Listennamen ein.');
      return;
    }
    setCreating(true);
    setErrorMsg(null);
    try {
      await onCreateList(trimmed, newListColor, exerciseId);
      setNewListName('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Liste konnte nicht erstellt werden.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="ampel-toolbar">
      <div className="ampel-toolbar-row">
        <div className="ampel-group" role="group" aria-label="Ampel-Bewertung für diese Aufgabe">
          <span className="ampel-group-label">Ampel:</span>
          {AMPEL_ORDER.map((color) => {
            const active = ampelStatus === color;
            const meta = AMPEL_META[color];
            return (
              <button
                key={color}
                type="button"
                className={`ampel-btn ampel-btn--${color} ${active ? 'ampel-btn--active' : ''}`}
                aria-pressed={active}
                title={active ? `${meta.label} (erneut klicken zum Entfernen)` : meta.hint}
                onClick={() => onSetAmpel(exerciseId, active ? null : color)}
              >
                <span className={`ampel-dot ampel-dot--${color}`} aria-hidden="true" />
                <span>{meta.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className={`btn btn-sm ${containingCount > 0 ? 'btn-list-active' : ''}`}
          aria-expanded={pickerOpen}
          aria-controls={pickerId}
          onClick={() => setPickerOpen((prev) => !prev)}
        >
          <BookmarkPlus size={15} aria-hidden="true" />
          {containingCount > 0 ? `In ${containingCount} Liste${containingCount === 1 ? '' : 'n'}` : 'Zur Liste'}
        </button>
      </div>

      {pickerOpen && (
        <div id={pickerId} className="list-picker-drawer">
          <div className="list-picker-head">
            <span className="list-picker-title">
              <ListPlus size={15} aria-hidden="true" />
              Aufgabe zu deinen Übungslisten hinzufügen
            </span>
          </div>

          {lists.length > 0 ? (
            <div className="list-picker-checks">
              {lists.map((list) => {
                const checked = list.exerciseIds.includes(exerciseId);
                return (
                  <label key={list.id} className="list-picker-item">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => onToggleListItem(list.id, exerciseId, e.target.checked)}
                    />
                    <span className={`ampel-dot ampel-dot--${list.color}`} aria-hidden="true" />
                    <span className="list-picker-name">{list.name}</span>
                    <span className="list-picker-count">({list.exerciseIds.length})</span>
                    {checked && <Check size={14} className="list-picker-check-icon" aria-hidden="true" />}
                  </label>
                );
              })}
            </div>
          ) : (
            <p className="list-picker-empty">
              Noch keine eigene Liste vorhanden — erstelle direkt unten deine erste Liste:
            </p>
          )}

          <form className="list-picker-create" onSubmit={handleQuickCreate}>
            <label htmlFor={inputId} className="visually-hidden">
              Name der neuen Übungsliste
            </label>
            <input
              id={inputId}
              name="newListName"
              type="text"
              className="list-picker-input"
              placeholder="Neue Liste (z. B. Rekursion nochmal)"
              maxLength={80}
              value={newListName}
              onChange={(e) => {
                setNewListName(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
            />

            <div className="list-picker-colors" role="group" aria-label="Ampelfarbe für neue Liste">
              {AMPEL_ORDER.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`ampel-dot-btn ampel-dot-btn--${c} ${newListColor === c ? 'ampel-dot-btn--selected' : ''}`}
                  aria-pressed={newListColor === c}
                  aria-label={`Ampelfarbe ${AMPEL_META[c].shortLabel}`}
                  onClick={() => setNewListColor(c)}
                >
                  <span className={`ampel-dot ampel-dot--${c}`} aria-hidden="true" />
                </button>
              ))}
            </div>

            <button type="submit" className="btn btn-sm btn-primary" disabled={creating}>
              <Plus size={14} aria-hidden="true" />
              Anlegen &amp; hinzufügen
            </button>
          </form>

          {errorMsg && (
            <p className="list-picker-error" role="alert">
              {errorMsg}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
