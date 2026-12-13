import {
  ALL_SCHEMAS,
  getDailyPoolForSchema,
  getExerciseById,
  isWorksheetExercise,
} from '../data/schemas';
import type { Exercise, ProgressState } from '../types/sql';

const STORAGE_KEY = 'dbs1_sql_trainer_progress_v1';
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_DRAFT_LENGTH = 20_000;

function isSafeId(val: unknown): val is string {
  return typeof val === 'string' && SAFE_ID_RE.test(val) && !FORBIDDEN_KEYS.has(val);
}

function isValidDateKey(val: unknown): val is string {
  if (typeof val !== 'string' || !DATE_KEY_RE.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  if (y < 2020 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getTodayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatGermanDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

/** Deterministic hash so each calendar day picks a stable, rotating exercise per schema */
function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function isSolvedOnOtherDay(
  exerciseId: string,
  dateKey: string,
  solvedIds?: Record<string, string>
): boolean {
  if (!solvedIds) return false;
  const solvedDate = solvedIds[exerciseId];
  return Boolean(solvedDate && solvedDate !== dateKey);
}

/**
 * Generates today's daily training plan: 1 custom-authored practice exercise for each of the 8 schemas.
 * Official Übungsblatt tasks are excluded, and exercises already solved on another day are skipped
 * so every day presents fresh, unsolved tasks (falling back to the oldest solved task once a schema's
 * entire custom pool has been mastered).
 */
export function getDailyPlan(
  dateKey = getTodayKey(),
  solvedIds?: Record<string, string>
): Exercise[] {
  const [y, m, d] = dateKey.split('-').map(Number);
  const daySerial = Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000);

  return ALL_SCHEMAS.map((schema, schemaIdx) => {
    const list = getDailyPoolForSchema(schema.id);
    const offset = hashString(schema.id) % list.length;
    const startIdx = (daySerial + offset + schemaIdx) % list.length;

    for (let step = 0; step < list.length; step++) {
      const candidate = list[(startIdx + step) % list.length];
      if (!isSolvedOnOtherDay(candidate.id, dateKey, solvedIds)) {
        return candidate;
      }
    }

    // All custom exercises for this schema were already solved on earlier days:
    // choose the one solved longest ago for spaced repetition.
    let oldest = list[startIdx];
    let oldestDate = solvedIds?.[oldest.id] ?? '';
    for (let step = 1; step < list.length; step++) {
      const candidate = list[(startIdx + step) % list.length];
      const candDate = solvedIds?.[candidate.id] ?? '';
      if (candDate < oldestDate) {
        oldest = candidate;
        oldestDate = candDate;
      }
    }
    return oldest;
  });
}

/**
 * Resolves a user's daily plan from persisted frozen IDs when available so that adding
 * new exercises in future updates never mutates an already started/completed day.
 * Replaces any legacy worksheet ID, removed ID, or exercise already solved on an earlier day
 * (whenever the schema still has unsolved custom exercises).
 */
export function resolveDailyPlan(
  dateKey: string,
  frozenIds?: string[] | null,
  solvedIds?: Record<string, string>
): Exercise[] {
  const fallback = getDailyPlan(dateKey, solvedIds);
  if (!frozenIds || frozenIds.length === 0) {
    return fallback;
  }

  const bySchema = new Map<string, Exercise>();
  for (const id of frozenIds) {
    const ex = getExerciseById(id);
    if (!ex || isWorksheetExercise(ex) || bySchema.has(ex.schemaId)) continue;

    if (isSolvedOnOtherDay(ex.id, dateKey, solvedIds)) {
      const pool = getDailyPoolForSchema(ex.schemaId);
      const hasFreshCandidate = pool.some((c) => !isSolvedOnOtherDay(c.id, dateKey, solvedIds));
      if (hasFreshCandidate) continue;
    }

    bySchema.set(ex.schemaId, ex);
  }

  return fallback.map((fb) => bySchema.get(fb.schemaId) ?? fb);
}

export function emptyProgress(): ProgressState {
  return {
    solvedIds: {},
    activeDays: [],
    completedDailyDates: [],
    drafts: {},
  };
}

export function loadProgress(): ProgressState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyProgress();
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return emptyProgress();
    }
    const rec = parsed as Record<string, unknown>;

    const solvedIds: Record<string, string> = {};
    if (
      typeof rec.solvedIds === 'object' &&
      rec.solvedIds !== null &&
      !Array.isArray(rec.solvedIds)
    ) {
      for (const [k, v] of Object.entries(rec.solvedIds)) {
        if (isSafeId(k) && isValidDateKey(v)) {
          solvedIds[k] = v;
        }
      }
    }

    const drafts: Record<string, string> = {};
    if (typeof rec.drafts === 'object' && rec.drafts !== null && !Array.isArray(rec.drafts)) {
      for (const [k, v] of Object.entries(rec.drafts)) {
        if (isSafeId(k) && typeof v === 'string') {
          drafts[k] = v.slice(0, MAX_DRAFT_LENGTH);
        }
      }
    }

    return {
      solvedIds,
      activeDays: Array.isArray(rec.activeDays) ? rec.activeDays.filter(isValidDateKey) : [],
      completedDailyDates: Array.isArray(rec.completedDailyDates)
        ? rec.completedDailyDates.filter(isValidDateKey)
        : [],
      drafts,
    };
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(state: ProgressState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / private-mode errors gracefully
  }
}

export function markExerciseSolved(
  prev: ProgressState,
  exerciseId: string,
  todayKey = getTodayKey(),
  currentDailyPlan?: Exercise[]
): ProgressState {
  const solvedIds = { ...prev.solvedIds, [exerciseId]: todayKey };
  const activeDays = prev.activeDays.includes(todayKey)
    ? prev.activeDays
    : [...prev.activeDays, todayKey].sort();

  const dailyPlan = currentDailyPlan ?? getDailyPlan(todayKey);
  const allDailySolved = dailyPlan.every((ex) => Boolean(solvedIds[ex.id]));
  const completedDailyDates =
    allDailySolved && !prev.completedDailyDates.includes(todayKey)
      ? [...prev.completedDailyDates, todayKey].sort()
      : prev.completedDailyDates;

  const next: ProgressState = {
    ...prev,
    solvedIds,
    activeDays,
    completedDailyDates,
  };
  saveProgress(next);
  return next;
}

export function saveDraft(prev: ProgressState, exerciseId: string, sql: string): ProgressState {
  const next: ProgressState = {
    ...prev,
    drafts: { ...prev.drafts, [exerciseId]: sql },
  };
  saveProgress(next);
  return next;
}

export function resetAllProgress(): ProgressState {
  const fresh = emptyProgress();
  saveProgress(fresh);
  return fresh;
}

/** Computes current consecutive-day practice streak ending today or yesterday */
export function computeStreak(activeDays: string[], todayKey = getTodayKey()): number {
  if (activeDays.length === 0) return 0;
  const set = new Set(activeDays);

  const parseDay = (key: string) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  const toKey = (dt: Date) => getTodayKey(dt);

  const cursor = parseDay(todayKey);
  if (!set.has(toKey(cursor))) {
    // Allow streak to remain alive if user practiced yesterday
    cursor.setDate(cursor.getDate() - 1);
    if (!set.has(toKey(cursor))) return 0;
  }

  let streak = 0;
  while (set.has(toKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
