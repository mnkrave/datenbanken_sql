import { useId, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  Circle,
  ListPlus,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ALL_REGISTERED_EXERCISES, SCHEMA_MAP, getExerciseById } from '../data/schemas';
import type { AmpelStatus, Difficulty, Exercise, PracticeList } from '../types/sql';
import { AMPEL_META, AMPEL_ORDER } from './AmpelToolbar';

interface ListsViewProps {
  ampel: Record<string, AmpelStatus>;
  lists: PracticeList[];
  solvedIds: Record<string, string>;
  onSetAmpel: (exerciseId: string, status: AmpelStatus | null) => void;
  onCreateList: (
    name: string,
    color: AmpelStatus,
    initialExerciseId?: string
  ) => Promise<void>;
  onUpdateList: (listId: string, updates: { name?: string; color?: AmpelStatus }) => Promise<void>;
  onToggleListItem: (listId: string, exerciseId: string, present: boolean) => void;
  onDeleteList: (listId: string) => Promise<void>;
  onStartExercise: (exerciseId: string, playlist: Exercise[], playlistLabel: string) => void;
}

function difficultyBadgeClass(diff: Difficulty): string {
  if (diff === 'Basis') return 'badge badge--basis';
  if (diff === 'Mittel') return 'badge badge--mittel';
  return 'badge badge--klausur';
}

export function ListsView({
  ampel,
  lists,
  solvedIds,
  onSetAmpel,
  onCreateList,
  onUpdateList,
  onToggleListItem,
  onDeleteList,
  onStartExercise,
}: ListsViewProps) {
  const [ampelFilter, setAmpelFilter] = useState<AmpelStatus | 'all'>('all');
  const [newListName, setNewListName] = useState('');
  const [newListColor, setNewListColor] = useState<AmpelStatus>('red');
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const [addingToListId, setAddingToListId] = useState<string | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');

  const createHeadingId = useId();
  const listNameInputId = useId();
  const searchInputId = useId();

  const ampelBuckets = useMemo(() => {
    const red: Exercise[] = [];
    const yellow: Exercise[] = [];
    const green: Exercise[] = [];

    for (const ex of ALL_REGISTERED_EXERCISES) {
      const st = ampel[ex.id];
      if (st === 'red') red.push(ex);
      else if (st === 'yellow') yellow.push(ex);
      else if (st === 'green') green.push(ex);
    }

    return { red, yellow, green };
  }, [ampel]);

  const reviewPlaylist = useMemo(
    () => [...ampelBuckets.red, ...ampelBuckets.yellow],
    [ampelBuckets]
  );

  const visibleAmpelExercises = useMemo(() => {
    if (ampelFilter === 'red') return ampelBuckets.red;
    if (ampelFilter === 'yellow') return ampelBuckets.yellow;
    if (ampelFilter === 'green') return ampelBuckets.green;
    return [...ampelBuckets.red, ...ampelBuckets.yellow, ...ampelBuckets.green];
  }, [ampelBuckets, ampelFilter]);

  const filteredCatalogForPicker = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return ALL_REGISTERED_EXERCISES.slice(0, 12);
    return ALL_REGISTERED_EXERCISES.filter((ex) => {
      const schema = SCHEMA_MAP[ex.schemaId];
      return (
        ex.title.toLowerCase().includes(q) ||
        ex.source.toLowerCase().includes(q) ||
        schema.shortTitle.toLowerCase().includes(q) ||
        ex.topics.some((t) => t.toLowerCase().includes(q))
      );
    }).slice(0, 15);
  }, [pickerQuery]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) {
      setFeedback({ kind: 'error', text: 'Bitte gib einen Namen für deine Liste ein.' });
      return;
    }
    setCreating(true);
    setFeedback(null);
    try {
      await onCreateList(trimmed, newListColor);
      setNewListName('');
      setFeedback({ kind: 'success', text: `Liste „${trimmed}“ wurde erstellt.` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Liste konnte nicht erstellt werden.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleCycleListColor = async (list: PracticeList) => {
    const idx = AMPEL_ORDER.indexOf(list.color);
    const nextColor = AMPEL_ORDER[(idx + 1) % AMPEL_ORDER.length];
    await onUpdateList(list.id, { color: nextColor });
  };

  return (
    <div>
      <section className="hero-card" aria-labelledby="main-content">
        <div className="hero-copy">
          <div className="hero-eyebrow">
            <BookmarkCheck size={15} aria-hidden="true" />
            Ampel-System &amp; Eigene Übungslisten
          </div>
          <h1 id="main-content" tabIndex={-1} className="hero-title">
            Aufgaben gezielt wiederholen
          </h1>
          <p className="hero-desc">
            Bewerte jede SQL-Aufgabe direkt beim Üben per Ampel (Rot, Gelb, Grün) oder stelle dir
            eigene Listen zusammen — z. B. für knifflige Rekursionen, Allquantoren oder deine
            persönliche Klausur-Wiederholung.
          </p>
        </div>

        <div className="hero-progress">
          <div className="progress-row">
            <span>Wiederholungs-Fokus (Rot + Gelb)</span>
            <span>{reviewPlaylist.length} Aufgaben</span>
          </div>
          <div className="ampel-mini-summary">
            <span className="ampel-pill ampel-pill--red">
              <span className="ampel-dot ampel-dot--red" aria-hidden="true" />
              {ampelBuckets.red.length} Rot
            </span>
            <span className="ampel-pill ampel-pill--yellow">
              <span className="ampel-dot ampel-dot--yellow" aria-hidden="true" />
              {ampelBuckets.yellow.length} Gelb
            </span>
            <span className="ampel-pill ampel-pill--green">
              <span className="ampel-dot ampel-dot--green" aria-hidden="true" />
              {ampelBuckets.green.length} Grün
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={reviewPlaylist.length === 0}
            onClick={() =>
              reviewPlaylist.length > 0 &&
              onStartExercise(reviewPlaylist[0].id, reviewPlaylist, 'Ampel: Rot + Gelb')
            }
          >
            <Play size={15} aria-hidden="true" />
            {reviewPlaylist.length > 0
              ? `Rot + Gelb üben (${reviewPlaylist.length})`
              : 'Noch keine roten/gelben Aufgaben'}
          </button>
        </div>
      </section>

      {/* SECTION 1: Ampel-Übersicht */}
      <div className="section-header">
        <h2 className="section-title">Ampel-Status deiner Aufgaben</h2>
        <span className="section-meta">
          Klicke auf eine Farbe zum Filtern oder starte alle Aufgaben dieser Stufe
        </span>
      </div>

      <div className="ampel-cards-grid">
        {AMPEL_ORDER.map((color) => {
          const items = ampelBuckets[color];
          const meta = AMPEL_META[color];
          const isSelected = ampelFilter === color;
          return (
            <article
              key={color}
              className={`panel ampel-summary-card ampel-summary-card--${color} ${isSelected ? 'ampel-summary-card--active' : ''}`}
            >
              <div className="ampel-summary-top">
                <div className="ampel-summary-title">
                  <span className={`ampel-dot ampel-dot--lg ampel-dot--${color}`} aria-hidden="true" />
                  <h3>{meta.label}</h3>
                </div>
                <span className="stat-chip">{items.length}</span>
              </div>
              <p className="ampel-summary-hint">{meta.hint}</p>
              <div className="ampel-summary-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-pressed={isSelected}
                  onClick={() => setAmpelFilter(isSelected ? 'all' : color)}
                >
                  {isSelected ? 'Alle anzeigen' : 'Filtern'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={items.length === 0}
                  onClick={() =>
                    items.length > 0 &&
                    onStartExercise(items[0].id, items, `Ampel: ${meta.shortLabel}`)
                  }
                >
                  <Play size={13} aria-hidden="true" />
                  Starten
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <section className="panel ampel-list-panel" aria-label="Markierte Aufgaben nach Ampel">
        <div className="ampel-filter-row">
          <div className="sheet-filter-pills" role="group" aria-label="Ampel-Filter">
            <button
              type="button"
              className="sheet-pill-btn"
              aria-pressed={ampelFilter === 'all'}
              onClick={() => setAmpelFilter('all')}
            >
              Alle ({ampelBuckets.red.length + ampelBuckets.yellow.length + ampelBuckets.green.length})
            </button>
            {AMPEL_ORDER.map((c) => (
              <button
                key={c}
                type="button"
                className="sheet-pill-btn"
                aria-pressed={ampelFilter === c}
                onClick={() => setAmpelFilter(c)}
              >
                <span className={`ampel-dot ampel-dot--${c}`} aria-hidden="true" />
                {AMPEL_META[c].shortLabel} ({ampelBuckets[c].length})
              </button>
            ))}
          </div>
        </div>

        {visibleAmpelExercises.length === 0 ? (
          <p className="empty-state">
            Noch keine Aufgaben in dieser Ampel-Stufe markiert. Öffne eine beliebige Aufgabe und
            klicke oben auf <strong>Rot</strong>, <strong>Gelb</strong> oder <strong>Grün</strong>.
          </p>
        ) : (
          <ul className="saved-exercise-list" role="list">
            {visibleAmpelExercises.map((ex) => {
              const schema = SCHEMA_MAP[ex.schemaId];
              const solved = Boolean(solvedIds[ex.id]);
              const currentAmpel = ampel[ex.id];
              return (
                <li key={ex.id} className="saved-exercise-row">
                  <div className="saved-exercise-main">
                    {solved ? (
                      <CheckCircle2
                        size={16}
                        style={{ color: 'var(--success)', flexShrink: 0 }}
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        size={16}
                        style={{ color: 'var(--text-muted)', flexShrink: 0 }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="schema-pill">{schema.shortTitle}</span>
                    <span className="saved-exercise-title">{ex.title}</span>
                    <span className={difficultyBadgeClass(ex.difficulty)}>{ex.difficulty}</span>
                  </div>

                  <div className="saved-exercise-actions">
                    <div className="ampel-inline-dots" role="group" aria-label={`Ampel für ${ex.title}`}>
                      {AMPEL_ORDER.map((c) => {
                        const active = currentAmpel === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            className={`ampel-dot-btn ampel-dot-btn--${c} ${active ? 'ampel-dot-btn--selected' : ''}`}
                            aria-pressed={active}
                            aria-label={`${AMPEL_META[c].shortLabel} für ${ex.title}`}
                            title={active ? 'Klicken zum Entfernen' : AMPEL_META[c].label}
                            onClick={() => onSetAmpel(ex.id, active ? null : c)}
                          >
                            <span className={`ampel-dot ampel-dot--${c}`} aria-hidden="true" />
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() =>
                        onStartExercise(
                          ex.id,
                          visibleAmpelExercises,
                          ampelFilter === 'all'
                            ? 'Ampel-Übersicht'
                            : `Ampel: ${AMPEL_META[ampelFilter].shortLabel}`
                        )
                      }
                    >
                      Üben
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* SECTION 2: Eigene Listen */}
      <div className="section-header" style={{ marginBlockStart: '2rem' }}>
        <h2 className="section-title">Deine eigenen Übungslisten ({lists.length})</h2>
        <span className="section-meta">
          Erstelle thematische oder Ampel-Listen und starte sie als eigene Playlist
        </span>
      </div>

      <section className="panel create-list-panel">
        <h3 id={createHeadingId} className="create-list-heading">
          <ListPlus size={17} aria-hidden="true" />
          Neue Übungsliste erstellen
        </h3>

        <form
          className="create-list-form"
          aria-labelledby={createHeadingId}
          onSubmit={handleCreateSubmit}
        >
          <div className="create-list-field">
            <label htmlFor={listNameInputId} className="create-list-label">
              Listenname <span aria-hidden="true">*</span>
            </label>
            <input
              id={listNameInputId}
              name="listName"
              type="text"
              className="group-invite-input"
              placeholder="z. B. Vor der Klausur nochmal lösen · Allquantoren"
              required
              maxLength={80}
              value={newListName}
              onChange={(e) => {
                setNewListName(e.target.value);
                if (feedback) setFeedback(null);
              }}
            />
          </div>

          <fieldset className="create-list-fieldset">
            <legend className="create-list-legend">Ampel-Priorität der Liste</legend>
            <div className="create-list-radios">
              {AMPEL_ORDER.map((color) => {
                const radioId = `${listNameInputId}-${color}`;
                return (
                  <label key={color} htmlFor={radioId} className={`ampel-radio-label ampel-radio-label--${color}`}>
                    <input
                      id={radioId}
                      type="radio"
                      name="listColor"
                      value={color}
                      checked={newListColor === color}
                      onChange={() => setNewListColor(color)}
                    />
                    <span className={`ampel-dot ampel-dot--${color}`} aria-hidden="true" />
                    <span>{AMPEL_META[color].label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div>
            <button type="submit" className="btn btn-primary" disabled={creating}>
              <Plus size={16} aria-hidden="true" />
              {creating ? 'Erstelle …' : 'Liste erstellen'}
            </button>
          </div>
        </form>

        <div aria-live="polite" aria-atomic="true">
          {feedback && (
            <p className={`group-feedback group-feedback--${feedback.kind}`} style={{ marginBlockStart: '0.75rem' }}>
              {feedback.text}
            </p>
          )}
        </div>
      </section>

      {lists.length === 0 ? (
        <div className="panel empty-state" style={{ marginBlockStart: '1rem' }}>
          Du hast noch keine eigene Liste angelegt. Erstelle oben deine erste Ampel-Liste oder
          klicke direkt in einer Aufgabe auf <strong>„Zur Liste“</strong>.
        </div>
      ) : (
        <div className="custom-lists-grid">
          {lists.map((list) => {
            const resolvedExercises = list.exerciseIds
              .map((id) => getExerciseById(id))
              .filter((e): e is Exercise => Boolean(e));
            const solvedCount = resolvedExercises.filter((e) => Boolean(solvedIds[e.id])).length;
            const firstOpen =
              resolvedExercises.find((e) => !solvedIds[e.id]) ?? resolvedExercises[0];
            const isAddingHere = addingToListId === list.id;

            return (
              <article
                key={list.id}
                className={`panel custom-list-card custom-list-card--${list.color}`}
              >
                <div className="custom-list-head">
                  <div className="custom-list-title-wrap">
                    <button
                      type="button"
                      className={`ampel-pill ampel-pill--${list.color} ampel-pill--clickable`}
                      title="Klicken, um Ampelfarbe der Liste zu wechseln"
                      aria-label={`Ampelfarbe ${AMPEL_META[list.color].shortLabel} für Liste ${list.name} wechseln`}
                      onClick={() => handleCycleListColor(list)}
                    >
                      <span className={`ampel-dot ampel-dot--${list.color}`} aria-hidden="true" />
                      <span>{AMPEL_META[list.color].shortLabel}</span>
                    </button>
                    <h3 className="custom-list-title">{list.name}</h3>
                  </div>

                  <div className="custom-list-head-actions">
                    <span className="stat-chip">
                      {solvedCount}/{resolvedExercises.length} gelöst
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={resolvedExercises.length === 0}
                      onClick={() =>
                        firstOpen &&
                        onStartExercise(firstOpen.id, resolvedExercises, `Liste: ${list.name}`)
                      }
                    >
                      <Play size={13} aria-hidden="true" />
                      Liste starten
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-expanded={isAddingHere}
                      onClick={() => {
                        setAddingToListId(isAddingHere ? null : list.id);
                        setPickerQuery('');
                      }}
                    >
                      <Plus size={14} aria-hidden="true" />
                      Aufgabe
                    </button>
                    <button
                      type="button"
                      className="btn icon-btn btn-ghost"
                      aria-label={`Liste ${list.name} löschen`}
                      onClick={() => onDeleteList(list.id)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {isAddingHere && (
                  <div className="list-add-picker">
                    <div className="list-add-search-row">
                      <Search size={15} className="list-add-search-icon" aria-hidden="true" />
                      <label htmlFor={`${searchInputId}-${list.id}`} className="visually-hidden">
                        Aufgabe für {list.name} suchen
                      </label>
                      <input
                        id={`${searchInputId}-${list.id}`}
                        type="search"
                        className="list-picker-input"
                        placeholder="Nach Titel, Schema oder Thema suchen (z. B. Terra, Rekursion, Blatt 5)…"
                        value={pickerQuery}
                        onChange={(e) => setPickerQuery(e.target.value)}
                      />
                    </div>
                    <ul className="list-add-results" role="list">
                      {filteredCatalogForPicker.map((ex) => {
                        const inList = list.exerciseIds.includes(ex.id);
                        const schema = SCHEMA_MAP[ex.schemaId];
                        return (
                          <li key={ex.id} className="list-add-result-item">
                            <span className="list-add-result-info">
                              <span className="schema-pill">{schema.shortTitle}</span>
                              <span>{ex.title}</span>
                            </span>
                            <button
                              type="button"
                              className={`btn btn-sm ${inList ? '' : 'btn-primary'}`}
                              onClick={() => onToggleListItem(list.id, ex.id, !inList)}
                            >
                              {inList ? 'Entfernen' : 'Hinzufügen'}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {resolvedExercises.length === 0 ? (
                  <p className="custom-list-empty">
                    Noch keine Aufgaben in dieser Liste. Klicke auf <strong>+ Aufgabe</strong> oder
                    füge Aufgaben direkt im SQL-Editor hinzu.
                  </p>
                ) : (
                  <ul className="saved-exercise-list" role="list">
                    {resolvedExercises.map((ex) => {
                      const schema = SCHEMA_MAP[ex.schemaId];
                      const solved = Boolean(solvedIds[ex.id]);
                      const exAmpel = ampel[ex.id];
                      return (
                        <li key={ex.id} className="saved-exercise-row">
                          <div className="saved-exercise-main">
                            {solved ? (
                              <CheckCircle2
                                size={15}
                                style={{ color: 'var(--success)', flexShrink: 0 }}
                                aria-hidden="true"
                              />
                            ) : (
                              <Circle
                                size={15}
                                style={{ color: 'var(--text-muted)', flexShrink: 0 }}
                                aria-hidden="true"
                              />
                            )}
                            <span className="schema-pill">{schema.shortTitle}</span>
                            <span className="saved-exercise-title">{ex.title}</span>
                            {exAmpel && (
                              <span
                                className={`ampel-dot ampel-dot--${exAmpel}`}
                                title={AMPEL_META[exAmpel].label}
                              />
                            )}
                          </div>

                          <div className="saved-exercise-actions">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                onStartExercise(
                                  ex.id,
                                  resolvedExercises,
                                  `Liste: ${list.name}`
                                )
                              }
                            >
                              Üben
                              <ArrowRight size={13} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="btn icon-btn btn-ghost"
                              aria-label={`${ex.title} aus Liste ${list.name} entfernen`}
                              onClick={() => onToggleListItem(list.id, ex.id, false)}
                            >
                              <X size={15} aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
