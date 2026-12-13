import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import { ALL_EXERCISES, getExerciseById } from './data/schemas';
import { getOfficialSheetExerciseIds } from './data/sheets';
import {
  computeStreak,
  getTodayKey,
  loadProgress,
  markExerciseSolved,
  resetAllProgress,
  resolveDailyPlan,
  saveDraft,
  saveProgress,
} from './engine/dailyPlan';
import {
  createCloudList,
  deleteCloudList,
  fetchUserLists,
  mergeLocalProgressToCloud,
  resetCloudProgress,
  syncAmpelStatus,
  syncDraftToCloud,
  syncSolvedToCloud,
  toggleCloudListItem,
  updateCloudList,
  type CloudSyncStatus,
} from './lib/cloudSync';
import { AuthGate } from './components/AuthGate';
import { ConfirmResetDialog } from './components/ConfirmResetDialog';
import { DailyDashboard } from './components/DailyDashboard';
import { ExerciseWorkspace } from './components/ExerciseWorkspace';
import { GroupView } from './components/GroupView';
import { Header, type AppView } from './components/Header';
import { ListsView } from './components/ListsView';
import { SheetsView } from './components/SheetsView';
import type { AmpelStatus, Exercise, ListsState, PracticeList, ProgressState } from './types/sql';

const LISTS_STORAGE_KEY = 'dbs1_sql_trainer_lists_v1';

function emptyListsState(): ListsState {
  return { ampel: {}, lists: [] };
}

function loadLocalLists(): ListsState {
  try {
    const raw = localStorage.getItem(LISTS_STORAGE_KEY);
    if (!raw) return emptyListsState();
    const parsed = JSON.parse(raw) as Partial<ListsState>;
    return {
      ampel: parsed && typeof parsed.ampel === 'object' && parsed.ampel ? parsed.ampel : {},
      lists: Array.isArray(parsed?.lists) ? parsed.lists : [],
    };
  } catch {
    return emptyListsState();
  }
}

function saveLocalLists(state: ListsState): void {
  try {
    localStorage.setItem(LISTS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

interface SyncApi {
  onSolve: (params: {
    exerciseId: string;
    schemaId: string;
    dateKey: string;
    sqlText?: string;
    dailyCompleted: boolean;
  }) => void;
  onDraft: (params: { exerciseId: string; schemaId: string; sqlText: string }) => void;
  onReset: () => void;
  onSetAmpel: (exerciseId: string, status: AmpelStatus | null) => Promise<void>;
  onCreateList: (
    name: string,
    color: AmpelStatus,
    initialExerciseId?: string
  ) => Promise<PracticeList | null>;
  onUpdateList: (listId: string, updates: { name?: string; color?: AmpelStatus }) => Promise<void>;
  onToggleListItem: (listId: string, exerciseId: string, present: boolean) => Promise<void>;
  onDeleteList: (listId: string) => Promise<void>;
}

interface ClerkSyncControllerProps {
  todayKey: string;
  initialDailyIds: string[];
  syncApiRef: React.MutableRefObject<SyncApi | null>;
  onMerged: (merged: ProgressState, frozenIds: string[] | null) => void;
  onListsLoaded: (listsState: ListsState) => void;
  onStatusChange: (status: CloudSyncStatus) => void;
  onSignedOut: () => void;
}

function ClerkSyncController({
  todayKey,
  initialDailyIds,
  syncApiRef,
  onMerged,
  onListsLoaded,
  onStatusChange,
  onSignedOut,
}: ClerkSyncControllerProps) {
  const { isLoaded, isSignedIn, userId, getToken } = useAuth();
  const syncedUserRef = useRef<string | null>(null);
  const draftTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const isSignedInRef = useRef(isSignedIn);
  isSignedInRef.current = isSignedIn;

  useEffect(() => {
    syncApiRef.current = {
      onSolve: (params) => {
        const pendingTimer = draftTimersRef.current.get(params.exerciseId);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          draftTimersRef.current.delete(params.exerciseId);
        }
        if (!isSignedInRef.current) return;

        onStatusChange('syncing');
        syncSolvedToCloud(getTokenRef.current, params)
          .then((ok) => onStatusChange(ok ? 'synced' : 'error'))
          .catch(() => onStatusChange('error'));
      },
      onDraft: (params) => {
        if (!isSignedInRef.current) return;
        const existing = draftTimersRef.current.get(params.exerciseId);
        if (existing) clearTimeout(existing);

        const timer = setTimeout(() => {
          draftTimersRef.current.delete(params.exerciseId);
          if (!isSignedInRef.current) return;
          syncDraftToCloud(getTokenRef.current, params)
            .then(() => onStatusChange('synced'))
            .catch(() => onStatusChange('error'));
        }, 700);

        draftTimersRef.current.set(params.exerciseId, timer);
      },
      onReset: () => {
        for (const t of draftTimersRef.current.values()) clearTimeout(t);
        draftTimersRef.current.clear();
        if (!isSignedInRef.current) return;

        onStatusChange('syncing');
        resetCloudProgress(getTokenRef.current)
          .then(() => onStatusChange('synced'))
          .catch(() => onStatusChange('error'));
      },
      onSetAmpel: async (exerciseId, status) => {
        if (!isSignedInRef.current) return;
        onStatusChange('syncing');
        try {
          await syncAmpelStatus(getTokenRef.current, exerciseId, status);
          onStatusChange('synced');
        } catch (err) {
          onStatusChange('error');
          throw err;
        }
      },
      onCreateList: async (name, color, initialExerciseId) => {
        if (!isSignedInRef.current) return null;
        onStatusChange('syncing');
        try {
          const res = await createCloudList(getTokenRef.current, name, color, initialExerciseId);
          onStatusChange('synced');
          return res?.list ?? null;
        } catch (err) {
          onStatusChange('error');
          throw err;
        }
      },
      onUpdateList: async (listId, updates) => {
        if (!isSignedInRef.current) return;
        onStatusChange('syncing');
        try {
          await updateCloudList(getTokenRef.current, listId, updates);
          onStatusChange('synced');
        } catch (err) {
          onStatusChange('error');
          throw err;
        }
      },
      onToggleListItem: async (listId, exerciseId, present) => {
        if (!isSignedInRef.current) return;
        onStatusChange('syncing');
        try {
          await toggleCloudListItem(getTokenRef.current, listId, exerciseId, present);
          onStatusChange('synced');
        } catch (err) {
          onStatusChange('error');
          throw err;
        }
      },
      onDeleteList: async (listId) => {
        if (!isSignedInRef.current) return;
        onStatusChange('syncing');
        try {
          await deleteCloudList(getTokenRef.current, listId);
          onStatusChange('synced');
        } catch (err) {
          onStatusChange('error');
          throw err;
        }
      },
    };

    return () => {
      for (const t of draftTimersRef.current.values()) clearTimeout(t);
      draftTimersRef.current.clear();
      syncApiRef.current = null;
    };
  }, [syncApiRef, onStatusChange]);

  useEffect(() => {
    if (!isLoaded) return;

    if (!isSignedIn || !userId) {
      if (syncedUserRef.current !== null) {
        syncedUserRef.current = null;
        onSignedOut();
      }
      return;
    }

    if (syncedUserRef.current === userId) return;
    syncedUserRef.current = userId;

    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    onStatusChange('syncing');

    const runInitialSync = (attempt: number) => {
      Promise.all([
        mergeLocalProgressToCloud(getTokenRef.current, loadProgress(), todayKey, initialDailyIds),
        fetchUserLists(getTokenRef.current),
      ])
        .then(([progressRes, listsRes]) => {
          if (!active) return;
          if (!progressRes) {
            if (attempt < 2) {
              retryTimer = setTimeout(() => runInitialSync(attempt + 1), 1000);
              return;
            }
            syncedUserRef.current = null;
            onStatusChange('error');
            return;
          }
          const merged: ProgressState = {
            solvedIds: progressRes.solvedIds,
            drafts: progressRes.drafts,
            activeDays: progressRes.activeDays,
            completedDailyDates: progressRes.completedDailyDates,
          };
          saveProgress(merged);
          onMerged(merged, progressRes.dailySession);
          if (listsRes) {
            saveLocalLists(listsRes);
            onListsLoaded(listsRes);
          }
          onStatusChange('synced');
        })
        .catch(() => {
          if (active) {
            syncedUserRef.current = null;
            onStatusChange('error');
          }
        });
    };

    runInitialSync(0);

    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [
    isLoaded,
    isSignedIn,
    userId,
    todayKey,
    initialDailyIds,
    onMerged,
    onListsLoaded,
    onStatusChange,
    onSignedOut,
  ]);

  return null;
}

interface AppContentProps {
  clerkEnabled: boolean;
}

function AppContent({ clerkEnabled }: AppContentProps) {
  const todayKey = useMemo(() => getTodayKey(), []);
  const [frozenDailyIds, setFrozenDailyIds] = useState<string[] | null>(null);
  const officialSheetIds = useMemo(() => getOfficialSheetExerciseIds(), []);

  const [progress, setProgress] = useState<ProgressState>(() => loadProgress());
  const progressRef = useRef(progress);
  progressRef.current = progress;

  const dailyPlan = useMemo(
    () => resolveDailyPlan(todayKey, frozenDailyIds, progress.solvedIds),
    [todayKey, frozenDailyIds, progress.solvedIds]
  );
  const initialDailyIds = useMemo(
    () => resolveDailyPlan(todayKey, null, loadProgress().solvedIds).map((e) => e.id),
    [todayKey]
  );

  const [listsState, setListsState] = useState<ListsState>(() =>
    clerkEnabled ? emptyListsState() : loadLocalLists()
  );

  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('local');
  const syncApiRef = useRef<SyncApi | null>(null);

  const [view, setView] = useState<AppView>('daily');
  const [returnView, setReturnView] = useState<'daily' | 'sheets' | 'lists' | 'catalog'>('daily');
  const [selectedSheet, setSelectedSheet] = useState<number | 'all'>('all');
  const [includeRaTasks, setIncludeRaTasks] = useState<boolean>(false);
  const [activeExerciseId, setActiveExerciseId] = useState<string>(dailyPlan[0].id);
  const [activePlaylist, setActivePlaylist] = useState<Exercise[]>(dailyPlan);
  const [playlistLabel, setPlaylistLabel] = useState<string>('Tages-Training');
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

  const activeExercise = getExerciseById(activeExerciseId) ?? dailyPlan[0];
  const dailySolvedCount = dailyPlan.filter((e) => Boolean(progress.solvedIds[e.id])).length;
  const sheetsSolvedCount = officialSheetIds.filter((id) => Boolean(progress.solvedIds[id])).length;
  const totalSolvedCount = ALL_EXERCISES.filter((e) => Boolean(progress.solvedIds[e.id])).length;
  const streak = computeStreak(progress.activeDays, todayKey);
  const reviewAlertCount = useMemo(
    () => Object.values(listsState.ampel).filter((st) => st === 'red' || st === 'yellow').length,
    [listsState.ampel]
  );

  // Update <title> dynamically per accessibility guide
  useEffect(() => {
    if (view === 'daily') {
      document.title = 'Tages-Training | DBS I · SQL-Trainer';
    } else if (view === 'sheets') {
      document.title = 'Übungsblätter | DBS I · SQL-Trainer';
    } else if (view === 'lists') {
      document.title = 'Listen & Ampel | DBS I · SQL-Trainer';
    } else if (view === 'catalog') {
      document.title = 'Alle 8 Schemas | DBS I · SQL-Trainer';
    } else if (view === 'group') {
      document.title = 'Lerngruppe | DBS I · SQL-Trainer';
    } else {
      document.title = `${activeExercise.title} | DBS I · SQL-Trainer`;
    }
  }, [view, activeExercise.title]);

  const handleMerged = useRef((merged: ProgressState, frozenIds: string[] | null) => {
    progressRef.current = merged;
    setProgress(merged);
    if (frozenIds && frozenIds.length > 0) {
      setFrozenDailyIds(frozenIds);
    }
  }).current;

  const handleListsLoaded = useRef((loaded: ListsState) => {
    setListsState(loaded);
  }).current;

  const handleSignedOut = useRef(() => {
    const fresh = resetAllProgress();
    progressRef.current = fresh;
    setProgress(fresh);
    const emptyLists = emptyListsState();
    saveLocalLists(emptyLists);
    setListsState(emptyLists);
    setFrozenDailyIds(null);
    setSyncStatus('local');
  }).current;

  const handleStartExercise = (
    exerciseId: string,
    playlist: Exercise[],
    label: string
  ) => {
    if (view === 'daily' || view === 'sheets' || view === 'lists' || view === 'catalog') {
      setReturnView(view);
    }
    setActiveExerciseId(exerciseId);
    setActivePlaylist(playlist);
    setPlaylistLabel(label);
    setView('workspace');
    window.scrollTo({ top: 0 });
  };

  const handleNavigate = (target: 'daily' | 'sheets' | 'lists' | 'catalog' | 'group') => {
    setView(target);
    window.scrollTo({ top: 0 });
  };

  const handleSolved = (exerciseId: string) => {
    const ex = getExerciseById(exerciseId);
    const nextState = markExerciseSolved(progressRef.current, exerciseId, todayKey, dailyPlan);
    progressRef.current = nextState;
    setProgress(nextState);

    const dailyCompleted = dailyPlan.every((e) => Boolean(nextState.solvedIds[e.id]));
    syncApiRef.current?.onSolve({
      exerciseId,
      schemaId: ex?.schemaId ?? '',
      dateKey: todayKey,
      sqlText: nextState.drafts[exerciseId],
      dailyCompleted,
    });
  };

  const handleDraftChange = (exerciseId: string, sql: string) => {
    const ex = getExerciseById(exerciseId);
    const nextState = saveDraft(progressRef.current, exerciseId, sql);
    progressRef.current = nextState;
    setProgress(nextState);

    syncApiRef.current?.onDraft({
      exerciseId,
      schemaId: ex?.schemaId ?? '',
      sqlText: sql,
    });
  };

  const handleSetAmpel = (exerciseId: string, status: AmpelStatus | null) => {
    setListsState((prev) => {
      const nextAmpel = { ...prev.ampel };
      if (status === null) {
        delete nextAmpel[exerciseId];
      } else {
        nextAmpel[exerciseId] = status;
      }
      const next = { ...prev, ampel: nextAmpel };
      saveLocalLists(next);
      return next;
    });

    if (clerkEnabled) {
      syncApiRef.current?.onSetAmpel(exerciseId, status).catch(() => {
        // Error reflected in syncStatus badge
      });
    }
  };

  const handleCreateList = async (
    name: string,
    color: AmpelStatus,
    initialExerciseId?: string
  ) => {
    if (clerkEnabled && syncApiRef.current) {
      const created = await syncApiRef.current.onCreateList(name, color, initialExerciseId);
      if (created) {
        setListsState((prev) => {
          const next = { ...prev, lists: [created, ...prev.lists] };
          saveLocalLists(next);
          return next;
        });
      }
      return;
    }

    const localList: PracticeList = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      color,
      exerciseIds: initialExerciseId ? [initialExerciseId] : [],
      createdAt: new Date().toISOString(),
    };
    setListsState((prev) => {
      const next = { ...prev, lists: [localList, ...prev.lists] };
      saveLocalLists(next);
      return next;
    });
  };

  const handleUpdateList = async (
    listId: string,
    updates: { name?: string; color?: AmpelStatus }
  ) => {
    setListsState((prev) => {
      const next = {
        ...prev,
        lists: prev.lists.map((l) =>
          l.id === listId
            ? {
                ...l,
                name: updates.name ?? l.name,
                color: updates.color ?? l.color,
              }
            : l
        ),
      };
      saveLocalLists(next);
      return next;
    });

    if (clerkEnabled) {
      await syncApiRef.current?.onUpdateList(listId, updates).catch(() => {
        // Error reflected in syncStatus badge
      });
    }
  };

  const handleToggleListItem = (listId: string, exerciseId: string, present: boolean) => {
    setListsState((prev) => {
      const next = {
        ...prev,
        lists: prev.lists.map((l) => {
          if (l.id !== listId) return l;
          const exists = l.exerciseIds.includes(exerciseId);
          if (present && !exists) {
            return { ...l, exerciseIds: [...l.exerciseIds, exerciseId] };
          }
          if (!present && exists) {
            return { ...l, exerciseIds: l.exerciseIds.filter((id) => id !== exerciseId) };
          }
          return l;
        }),
      };
      saveLocalLists(next);
      return next;
    });

    if (clerkEnabled) {
      syncApiRef.current?.onToggleListItem(listId, exerciseId, present).catch(() => {
        // Error reflected in syncStatus badge
      });
    }
  };

  const handleDeleteList = async (listId: string) => {
    setListsState((prev) => {
      const next = {
        ...prev,
        lists: prev.lists.filter((l) => l.id !== listId),
      };
      saveLocalLists(next);
      return next;
    });

    if (clerkEnabled) {
      await syncApiRef.current?.onDeleteList(listId).catch(() => {
        // Error reflected in syncStatus badge
      });
    }
  };

  const handleResetClose = (confirmed: boolean) => {
    setResetDialogOpen(false);
    if (confirmed) {
      const fresh = resetAllProgress();
      progressRef.current = fresh;
      setProgress(fresh);
      syncApiRef.current?.onReset();
    }
  };

  return (
    <div className="app-shell">
      {clerkEnabled && (
        <ClerkSyncController
          todayKey={todayKey}
          initialDailyIds={initialDailyIds}
          syncApiRef={syncApiRef}
          onMerged={handleMerged}
          onListsLoaded={handleListsLoaded}
          onStatusChange={setSyncStatus}
          onSignedOut={handleSignedOut}
        />
      )}

      <Header
        view={view}
        onNavigate={handleNavigate}
        dailySolvedCount={dailySolvedCount}
        dailyTotalCount={dailyPlan.length}
        sheetsSolvedCount={sheetsSolvedCount}
        sheetsTotalCount={officialSheetIds.length}
        reviewAlertCount={reviewAlertCount}
        totalSolvedCount={totalSolvedCount}
        totalExerciseCount={ALL_EXERCISES.length}
        streak={streak}
        clerkEnabled={clerkEnabled}
        syncStatus={syncStatus}
        onRequestReset={() => setResetDialogOpen(true)}
      />

      <main className="main-content">
        {view === 'workspace' ? (
          <ExerciseWorkspace
            exercise={activeExercise}
            playlist={activePlaylist}
            playlistLabel={playlistLabel}
            solvedIds={progress.solvedIds}
            ampelStatus={listsState.ampel[activeExercise.id]}
            lists={listsState.lists}
            draftSql={progress.drafts[activeExercise.id] ?? activeExercise.starterSql ?? ''}
            onDraftChange={handleDraftChange}
            onSolved={handleSolved}
            onSetAmpel={handleSetAmpel}
            onToggleListItem={handleToggleListItem}
            onCreateList={handleCreateList}
            onSelectExercise={(id) => {
              setActiveExerciseId(id);
              window.scrollTo({ top: 0 });
            }}
            onBack={() => handleNavigate(returnView)}
          />
        ) : view === 'sheets' ? (
          <SheetsView
            solvedIds={progress.solvedIds}
            ampel={listsState.ampel}
            selectedSheet={selectedSheet}
            onSelectSheet={setSelectedSheet}
            includeRaTasks={includeRaTasks}
            onToggleRaTasks={setIncludeRaTasks}
            onStartExercise={handleStartExercise}
          />
        ) : view === 'lists' ? (
          <ListsView
            ampel={listsState.ampel}
            lists={listsState.lists}
            solvedIds={progress.solvedIds}
            onSetAmpel={handleSetAmpel}
            onCreateList={handleCreateList}
            onUpdateList={handleUpdateList}
            onToggleListItem={handleToggleListItem}
            onDeleteList={handleDeleteList}
            onStartExercise={handleStartExercise}
          />
        ) : view === 'group' ? (
          <GroupView
            clerkEnabled={clerkEnabled}
            todayKey={todayKey}
            dailyPlan={dailyPlan}
            officialSheetIds={officialSheetIds}
          />
        ) : (
          <DailyDashboard
            mode={view}
            todayKey={todayKey}
            dailyPlan={dailyPlan}
            solvedIds={progress.solvedIds}
            ampel={listsState.ampel}
            onStartExercise={handleStartExercise}
          />
        )}
      </main>

      <ConfirmResetDialog open={resetDialogOpen} onClose={handleResetClose} />
    </div>
  );
}

function ClerkAuthGate() {
  const { isLoaded, isSignedIn } = useAuth();

  if (!isLoaded) {
    return <AuthGate loading />;
  }

  if (!isSignedIn) {
    return <AuthGate />;
  }

  return <AppContent clerkEnabled />;
}

interface AppProps {
  clerkEnabled?: boolean;
}

export function App({ clerkEnabled = false }: AppProps) {
  if (clerkEnabled) {
    return <ClerkAuthGate />;
  }
  return <AppContent clerkEnabled={false} />;
}

export default App;
