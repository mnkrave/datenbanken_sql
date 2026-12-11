import { randomUUID } from 'node:crypto';
import { metric } from '@vercel/functions';
import { authenticateRequest } from './_lib/auth.js';
import { ensureSchema, getSql } from './_lib/db.js';

type AmpelStatus = 'red' | 'yellow' | 'green';

interface PracticeListPayload {
  id: string;
  name: string;
  color: AmpelStatus;
  exerciseIds: string[];
  createdAt: string;
}

interface ListsPayload {
  ampel: Record<string, AmpelStatus>;
  lists: PracticeListPayload[];
}

const SAFE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_AMPEL = new Set<AmpelStatus>(['red', 'yellow', 'green']);
const ALLOWED_ACTIONS = new Set(['set_ampel', 'create_list', 'update_list', 'toggle_item']);
const MAX_BODY_BYTES = 64 * 1024;
const MAX_LISTS_PER_USER = 50;
const MAX_ITEMS_PER_LIST = 250;
const MAX_LIST_NAME_LENGTH = 80;

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function isValidId(val: unknown): val is string {
  return typeof val === 'string' && SAFE_ID_RE.test(val) && !FORBIDDEN_KEYS.has(val);
}

function isAmpelStatus(val: unknown): val is AmpelStatus {
  return typeof val === 'string' && ALLOWED_AMPEL.has(val as AmpelStatus);
}

async function parseJsonBody(request: Request): Promise<Record<string, unknown> | Response> {
  const contentType = (request.headers.get('content-type') ?? '').trim().toLowerCase();
  if (!contentType.startsWith('application/json')) {
    return jsonResponse({ error: 'Nicht unterstützter Content-Type' }, 415);
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse({ error: 'Ungültige Anfrage' }, 400);
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'Anfrage zu groß' }, 413);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return jsonResponse({ error: 'Ungültiges JSON' }, 400);
  }

  if (!isPlainObject(parsed)) {
    return jsonResponse({ error: 'Ungültige Anfrage' }, 400);
  }
  return parsed;
}

async function fetchUserLists(userId: string): Promise<ListsPayload> {
  const sql = getSql();
  const [ampelRows, listRows, itemRows] = await Promise.all([
    sql`
      SELECT exercise_id, status
      FROM user_exercise_ampel
      WHERE user_id = ${userId}
    `,
    sql`
      SELECT id, name, color, created_at
      FROM user_exercise_lists
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
    `,
    sql`
      SELECT li.list_id, li.exercise_id
      FROM user_exercise_list_items li
      JOIN user_exercise_lists l ON l.id = li.list_id
      WHERE l.user_id = ${userId}
      ORDER BY li.added_at ASC
    `,
  ]);

  const ampel: Record<string, AmpelStatus> = {};
  for (const row of ampelRows) {
    const exId = String(row.exercise_id);
    const st = String(row.status);
    if (isValidId(exId) && isAmpelStatus(st)) {
      ampel[exId] = st;
    }
  }

  const itemsByList = new Map<string, string[]>();
  for (const row of itemRows) {
    const listId = String(row.list_id);
    const exId = String(row.exercise_id);
    if (!isValidId(exId)) continue;
    const arr = itemsByList.get(listId) ?? [];
    arr.push(exId);
    itemsByList.set(listId, arr);
  }

  const lists: PracticeListPayload[] = listRows.map((row) => {
    const id = String(row.id);
    const rawColor = String(row.color);
    return {
      id,
      name: String(row.name),
      color: isAmpelStatus(rawColor) ? rawColor : 'yellow',
      exerciseIds: itemsByList.get(id) ?? [],
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at ?? new Date().toISOString()),
    };
  });

  return { ampel, lists };
}

export async function GET(request: Request): Promise<Response> {
  const startedAt = performance.now();
  try {
    const auth = await authenticateRequest(request);
    if (!auth) {
      metric('sql_trainer.lists.requests', 1, { method: 'GET', outcome: 'unauthorized' });
      return jsonResponse({ error: 'Nicht angemeldet' }, 401);
    }

    await ensureSchema();
    const data = await fetchUserLists(auth.userId);
    metric('sql_trainer.lists.requests', 1, { method: 'GET', outcome: 'success' });
    return jsonResponse(data, 200);
  } catch (err) {
    console.error('[api/lists GET] error:', err);
    metric('sql_trainer.lists.requests', 1, { method: 'GET', outcome: 'error' });
    return jsonResponse({ error: 'Listen konnten nicht geladen werden.' }, 500);
  } finally {
    metric('sql_trainer.lists.duration_ms', performance.now() - startedAt, { method: 'GET' });
  }
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  let action = 'unknown';

  try {
    const auth = await authenticateRequest(request);
    if (!auth) {
      metric('sql_trainer.lists.requests', 1, { method: 'POST', outcome: 'unauthorized' });
      return jsonResponse({ error: 'Nicht angemeldet' }, 401);
    }

    const parsedOrRes = await parseJsonBody(request);
    if (parsedOrRes instanceof Response) {
      metric('sql_trainer.lists.requests', 1, { method: 'POST', outcome: 'bad_request' });
      return parsedOrRes;
    }

    const body = parsedOrRes;
    if (typeof body.action !== 'string' || !ALLOWED_ACTIONS.has(body.action)) {
      metric('sql_trainer.lists.requests', 1, {
        method: 'POST',
        action: 'invalid',
        outcome: 'bad_request',
      });
      return jsonResponse({ error: 'Unbekannte Aktion.' }, 400);
    }

    action = body.action;
    await ensureSchema();
    const sql = getSql();
    const { userId } = auth;

    if (action === 'set_ampel') {
      const { exerciseId, status } = body;
      if (!isValidId(exerciseId)) {
        return jsonResponse({ error: 'Ungültige exerciseId' }, 400);
      }
      if (status === null || status === undefined || status === '') {
        await sql`
          DELETE FROM user_exercise_ampel
          WHERE user_id = ${userId} AND exercise_id = ${exerciseId}
        `;
      } else if (isAmpelStatus(status)) {
        await sql`
          INSERT INTO user_exercise_ampel (user_id, exercise_id, status, updated_at)
          VALUES (${userId}, ${exerciseId}, ${status}, NOW())
          ON CONFLICT (user_id, exercise_id) DO UPDATE SET
            status = EXCLUDED.status,
            updated_at = NOW()
        `;
      } else {
        return jsonResponse({ error: 'Ungültiger Ampel-Status' }, 400);
      }

      metric('sql_trainer.lists.requests', 1, {
        method: 'POST',
        action: 'set_ampel',
        outcome: 'success',
      });
      return jsonResponse({ ok: true }, 200);
    }

    if (action === 'create_list') {
      const rawName = typeof body.name === 'string' ? body.name.trim() : '';
      const color: AmpelStatus = isAmpelStatus(body.color) ? body.color : 'yellow';
      const initialExerciseId = isValidId(body.initialExerciseId) ? body.initialExerciseId : null;

      if (rawName.length === 0 || rawName.length > MAX_LIST_NAME_LENGTH) {
        return jsonResponse(
          { error: `Bitte gib einen Listennamen (1–${MAX_LIST_NAME_LENGTH} Zeichen) ein.` },
          400
        );
      }

      const countRows = await sql`
        SELECT COUNT(*)::int AS cnt
        FROM user_exercise_lists
        WHERE user_id = ${userId}
      `;
      if (Number(countRows[0]?.cnt ?? 0) >= MAX_LISTS_PER_USER) {
        return jsonResponse(
          { error: `Maximal ${MAX_LISTS_PER_USER} eigene Listen möglich.` },
          400
        );
      }

      const id = randomUUID();
      await sql`
        INSERT INTO user_exercise_lists (id, user_id, name, color, created_at, updated_at)
        VALUES (${id}, ${userId}, ${rawName}, ${color}, NOW(), NOW())
      `;

      const exerciseIds: string[] = [];
      if (initialExerciseId) {
        await sql`
          INSERT INTO user_exercise_list_items (list_id, exercise_id, added_at)
          VALUES (${id}, ${initialExerciseId}, NOW())
          ON CONFLICT (list_id, exercise_id) DO NOTHING
        `;
        exerciseIds.push(initialExerciseId);
      }

      const list: PracticeListPayload = {
        id,
        name: rawName,
        color,
        exerciseIds,
        createdAt: new Date().toISOString(),
      };

      metric('sql_trainer.lists.requests', 1, {
        method: 'POST',
        action: 'create_list',
        outcome: 'success',
      });
      return jsonResponse({ list }, 201);
    }

    if (action === 'update_list') {
      const { listId, name, color } = body;
      if (typeof listId !== 'string' || listId.length === 0 || listId.length > 80) {
        return jsonResponse({ error: 'Ungültige listId' }, 400);
      }

      const existing = await sql`
        SELECT id, name, color
        FROM user_exercise_lists
        WHERE id = ${listId} AND user_id = ${userId}
        LIMIT 1
      `;
      if (existing.length === 0) {
        return jsonResponse({ error: 'Liste nicht gefunden.' }, 404);
      }

      const nextName =
        typeof name === 'string' && name.trim().length > 0
          ? name.trim().slice(0, MAX_LIST_NAME_LENGTH)
          : String(existing[0].name);
      const nextColor = isAmpelStatus(color)
        ? color
        : isAmpelStatus(existing[0].color)
          ? (existing[0].color as AmpelStatus)
          : 'yellow';

      await sql`
        UPDATE user_exercise_lists
        SET name = ${nextName}, color = ${nextColor}, updated_at = NOW()
        WHERE id = ${listId} AND user_id = ${userId}
      `;

      metric('sql_trainer.lists.requests', 1, {
        method: 'POST',
        action: 'update_list',
        outcome: 'success',
      });
      return jsonResponse({ ok: true, name: nextName, color: nextColor }, 200);
    }

    if (action === 'toggle_item') {
      const { listId, exerciseId, present } = body;
      if (
        typeof listId !== 'string' ||
        listId.length === 0 ||
        listId.length > 80 ||
        !isValidId(exerciseId) ||
        typeof present !== 'boolean'
      ) {
        return jsonResponse({ error: 'Ungültige Parameter für Listen-Eintrag.' }, 400);
      }

      const owned = await sql`
        SELECT id
        FROM user_exercise_lists
        WHERE id = ${listId} AND user_id = ${userId}
        LIMIT 1
      `;
      if (owned.length === 0) {
        return jsonResponse({ error: 'Liste nicht gefunden.' }, 404);
      }

      if (present) {
        const countRows = await sql`
          SELECT COUNT(*)::int AS cnt
          FROM user_exercise_list_items
          WHERE list_id = ${listId}
        `;
        if (Number(countRows[0]?.cnt ?? 0) >= MAX_ITEMS_PER_LIST) {
          return jsonResponse(
            { error: `Maximal ${MAX_ITEMS_PER_LIST} Aufgaben pro Liste möglich.` },
            400
          );
        }

        await sql`
          INSERT INTO user_exercise_list_items (list_id, exercise_id, added_at)
          VALUES (${listId}, ${exerciseId}, NOW())
          ON CONFLICT (list_id, exercise_id) DO NOTHING
        `;
      } else {
        await sql`
          DELETE FROM user_exercise_list_items
          WHERE list_id = ${listId} AND exercise_id = ${exerciseId}
        `;
      }

      await sql`
        UPDATE user_exercise_lists
        SET updated_at = NOW()
        WHERE id = ${listId} AND user_id = ${userId}
      `;

      metric('sql_trainer.lists.requests', 1, {
        method: 'POST',
        action: 'toggle_item',
        outcome: 'success',
      });
      return jsonResponse({ ok: true }, 200);
    }

    return jsonResponse({ error: 'Unbekannte Aktion.' }, 400);
  } catch (err) {
    console.error(`[api/lists POST ${action}] error:`, err);
    metric('sql_trainer.lists.requests', 1, { method: 'POST', outcome: 'error' });
    return jsonResponse({ error: 'Listen-Änderung konnte nicht gespeichert werden.' }, 500);
  } finally {
    metric('sql_trainer.lists.duration_ms', performance.now() - startedAt, { method: 'POST' });
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const startedAt = performance.now();
  try {
    const auth = await authenticateRequest(request);
    if (!auth) {
      metric('sql_trainer.lists.requests', 1, { method: 'DELETE', outcome: 'unauthorized' });
      return jsonResponse({ error: 'Nicht angemeldet' }, 401);
    }

    const parsedOrRes = await parseJsonBody(request);
    if (parsedOrRes instanceof Response) {
      metric('sql_trainer.lists.requests', 1, { method: 'DELETE', outcome: 'bad_request' });
      return parsedOrRes;
    }

    const { listId } = parsedOrRes;
    if (typeof listId !== 'string' || listId.length === 0 || listId.length > 80) {
      return jsonResponse({ error: 'Ungültige listId' }, 400);
    }

    await ensureSchema();
    const sql = getSql();
    await sql`
      DELETE FROM user_exercise_lists
      WHERE id = ${listId} AND user_id = ${auth.userId}
    `;

    metric('sql_trainer.lists.requests', 1, { method: 'DELETE', outcome: 'success' });
    return jsonResponse({ ok: true }, 200);
  } catch (err) {
    console.error('[api/lists DELETE] error:', err);
    metric('sql_trainer.lists.requests', 1, { method: 'DELETE', outcome: 'error' });
    return jsonResponse({ error: 'Liste konnte nicht gelöscht werden.' }, 500);
  } finally {
    metric('sql_trainer.lists.duration_ms', performance.now() - startedAt, { method: 'DELETE' });
  }
}
