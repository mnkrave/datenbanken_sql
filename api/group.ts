import { metric } from '@vercel/functions';
import { authenticateRequest, getClerkClient } from './_lib/auth.js';
import { ensureSchema, getSql } from './_lib/db.js';
import {
  canonicalEmailKey,
  reconcilePendingInvitations,
  syncMembership,
  toDirectoryUser,
  upsertGroupMember,
  type ClerkDirectoryUser,
} from './_lib/membership.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(request: Request): Promise<Response> {
  const startedAt = performance.now();
  try {
    const auth = await authenticateRequest(request);
    if (!auth) {
      metric('sql_trainer.group.requests', 1, { method: 'GET', outcome: 'unauthorized' });
      return Response.json({ error: 'Nicht angemeldet' }, { status: 401 });
    }

    await ensureSchema();
    const membership = await syncMembership(auth.userId);

    if (!membership.isMember) {
      metric('sql_trainer.group.requests', 1, { method: 'GET', outcome: 'not_member' });
      return Response.json(
        {
          myUserId: auth.userId,
          myEmail: membership.myEmail,
          myRole: null,
          isMember: false,
          members: [],
          invitations: [],
          unlinkedUsers: [],
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // Reconcile pending invitations against registered Clerk users so friends who
    // signed in and solved exercises (without opening "Lerngruppe") show up immediately.
    let clerkUsers: ClerkDirectoryUser[] = [];
    try {
      clerkUsers = await reconcilePendingInvitations();
    } catch (reconcileErr) {
      console.warn(
        '[api/group GET] Clerk reconciliation warning:',
        reconcileErr instanceof Error ? reconcileErr.message : 'unknown'
      );
    }

    const sql = getSql();
    const memberRows = await sql`
      SELECT user_id, email, display_name, avatar_url, role, joined_at
      FROM study_group_members
      ORDER BY joined_at ASC
    `;

    const memberIdSet = new Set(memberRows.map((r) => String(r.user_id)));
    const unlinkedClerkUsers =
      membership.myRole === 'admin'
        ? clerkUsers.filter((u) => !memberIdSet.has(u.userId))
        : [];

    const allRelevantIds = Array.from(
      new Set<string>([...memberIdSet, ...unlinkedClerkUsers.map((u) => u.userId)])
    );

    const [progressRows, activityRows, inviteRows] = await Promise.all([
      allRelevantIds.length > 0
        ? sql`
            SELECT user_id, exercise_id, solved_date
            FROM user_exercise_progress
            WHERE user_id = ANY(${allRelevantIds}::text[])
              AND solved_date IS NOT NULL
          `
        : Promise.resolve([]),
      memberIdSet.size > 0
        ? sql`
            SELECT user_id, date_key
            FROM user_daily_activity
            WHERE user_id = ANY(${Array.from(memberIdSet)}::text[])
            ORDER BY date_key ASC
          `
        : Promise.resolve([]),
      membership.myRole === 'admin'
        ? sql`
            SELECT email_lower, email_display, status, created_at
            FROM study_group_invitations
            WHERE status = 'pending'
            ORDER BY created_at DESC
          `
        : Promise.resolve([]),
    ]);

    const solvedByUser = new Map<string, string[]>();
    const solvedDatesByUser = new Map<string, Record<string, string>>();
    const lastSolvedByUser = new Map<string, string>();
    for (const row of progressRows) {
      const uid = String(row.user_id);
      const exId = String(row.exercise_id);
      const sd = typeof row.solved_date === 'string' ? row.solved_date : '';
      const list = solvedByUser.get(uid) ?? [];
      list.push(exId);
      solvedByUser.set(uid, list);
      if (sd) {
        const map = solvedDatesByUser.get(uid) ?? {};
        map[exId] = sd;
        solvedDatesByUser.set(uid, map);
        if (!lastSolvedByUser.has(uid) || sd > lastSolvedByUser.get(uid)!) {
          lastSolvedByUser.set(uid, sd);
        }
      }
    }

    const daysByUser = new Map<string, string[]>();
    for (const row of activityRows) {
      const uid = String(row.user_id);
      const dk = String(row.date_key);
      const list = daysByUser.get(uid) ?? [];
      list.push(dk);
      daysByUser.set(uid, list);
    }

    const members = memberRows.map((m) => {
      const uid = String(m.user_id);
      const activeDays = daysByUser.get(uid) ?? [];
      const lastDay = activeDays.length > 0 ? activeDays[activeDays.length - 1] : null;
      const lastSolved = lastSolvedByUser.get(uid) ?? null;
      const lastActiveDate =
        lastSolved && lastDay
          ? lastSolved >= lastDay
            ? lastSolved
            : lastDay
          : lastSolved ?? lastDay;

      return {
        userId: uid,
        email: String(m.email),
        displayName: String(m.display_name),
        avatarUrl: typeof m.avatar_url === 'string' ? m.avatar_url : null,
        role: m.role === 'admin' ? 'admin' : 'member',
        solvedIds: solvedByUser.get(uid) ?? [],
        solvedDates: solvedDatesByUser.get(uid) ?? {},
        activeDays,
        lastActiveDate,
      };
    });

    const invitations = inviteRows.map((inv) => ({
      emailLower: String(inv.email_lower),
      emailDisplay: String(inv.email_display),
      status: String(inv.status),
      createdAt: String(inv.created_at),
    }));

    const unlinkedUsers = unlinkedClerkUsers
      .map((u) => ({
        userId: u.userId,
        email: u.email,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
        solvedCount: (solvedByUser.get(u.userId) ?? []).length,
        lastActiveDate: lastSolvedByUser.get(u.userId) ?? null,
      }))
      .sort(
        (a, b) =>
          b.solvedCount - a.solvedCount || a.displayName.localeCompare(b.displayName, 'de')
      );

    metric('sql_trainer.group.requests', 1, { method: 'GET', outcome: 'success' });
    return Response.json(
      {
        myUserId: auth.userId,
        myEmail: membership.myEmail,
        myRole: membership.myRole,
        isMember: true,
        members,
        invitations,
        unlinkedUsers,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[api/group GET] error:', err);
    metric('sql_trainer.group.requests', 1, { method: 'GET', outcome: 'error' });
    return Response.json(
      { error: 'Lerngruppe konnte nicht geladen werden.' },
      { status: 500 }
    );
  } finally {
    metric('sql_trainer.group.duration_ms', performance.now() - startedAt, {
      method: 'GET',
    });
  }
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  try {
    const auth = await authenticateRequest(request);
    if (!auth) {
      metric('sql_trainer.group.requests', 1, { method: 'POST', outcome: 'unauthorized' });
      return Response.json({ error: 'Nicht angemeldet' }, { status: 401 });
    }

    await ensureSchema();
    const membership = await syncMembership(auth.userId);
    if (membership.myRole !== 'admin') {
      metric('sql_trainer.group.requests', 1, { method: 'POST', outcome: 'forbidden' });
      return Response.json(
        { error: 'Nur der Admin darf Personen einladen oder aufnehmen.' },
        { status: 403 }
      );
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.action !== 'string') {
      return Response.json({ error: 'Ungültige Anfrage.' }, { status: 400 });
    }

    const sql = getSql();

    if (body.action === 'add_member' && typeof body.targetUserId === 'string') {
      const targetUserId = body.targetUserId.trim();
      if (!targetUserId || targetUserId.length > 120) {
        return Response.json({ error: 'Ungültige Nutzer-ID.' }, { status: 400 });
      }

      const clerk = getClerkClient();
      const rawUser = await clerk.users.getUser(targetUserId);
      const profile = toDirectoryUser(rawUser);

      await upsertGroupMember(profile, 'member');

      // Mark any matching pending invitation as accepted
      const pendingInvites = await sql`
        SELECT email_lower
        FROM study_group_invitations
        WHERE status = 'pending'
      `;
      const exactSet = new Set(profile.allEmailsLower);
      const canonSet = new Set(profile.allCanonicalKeys);
      for (const inv of pendingInvites) {
        const invLower = String(inv.email_lower).trim().toLowerCase();
        if (exactSet.has(invLower) || canonSet.has(canonicalEmailKey(invLower))) {
          await sql`
            UPDATE study_group_invitations
            SET status = 'accepted', accepted_at = NOW()
            WHERE email_lower = ${invLower}
          `;
        }
      }

      metric('sql_trainer.group.requests', 1, {
        method: 'POST',
        action: 'add_member',
        outcome: 'success',
      });
      return Response.json({
        ok: true,
        message: `${profile.displayName} (${profile.email}) wurde in die Lerngruppe aufgenommen.`,
      });
    }

    if (body.action !== 'invite' || typeof body.email !== 'string') {
      return Response.json(
        { error: 'Bitte eine gültige E-Mail-Adresse angeben.' },
        { status: 400 }
      );
    }

    const emailDisplay = body.email.trim();
    const emailLower = emailDisplay.toLowerCase();
    if (!EMAIL_RE.test(emailLower) || emailLower.length > 200) {
      return Response.json({ error: 'Ungültige E-Mail-Adresse.' }, { status: 400 });
    }

    const existingMember = await sql`
      SELECT user_id, email_lower
      FROM study_group_members
    `;
    const targetCanon = canonicalEmailKey(emailLower);
    const alreadyMember = existingMember.some((row) => {
      const mLower = String(row.email_lower).trim().toLowerCase();
      return mLower === emailLower || canonicalEmailKey(mLower) === targetCanon;
    });
    if (alreadyMember) {
      return Response.json(
        { error: `${emailDisplay} ist bereits Mitglied der Lerngruppe.` },
        { status: 409 }
      );
    }

    let clerkInvitationId: string | null = null;
    let emailSent = false;
    let infoMessage = `${emailDisplay} wurde für die Lerngruppe freigeschaltet.`;

    try {
      const origin = new URL(request.url).origin;
      const clerk = getClerkClient();
      const inv = await clerk.invitations.createInvitation({
        emailAddress: emailDisplay,
        redirectUrl: origin,
        ignoreExisting: true,
      });
      clerkInvitationId = inv.id;
      emailSent = true;
      infoMessage = `Einladungs-E-Mail über Clerk an ${emailDisplay} gesendet!`;
    } catch (clerkErr) {
      const msg = clerkErr instanceof Error ? clerkErr.message : String(clerkErr);
      console.warn('[api/group invite] Clerk invitation note:', msg);
      infoMessage = `${emailDisplay} ist freigeschaltet (Clerk-Mail konnte nicht automatisch zugestellt werden — teile einfach den App-Link, Anmeldung funktioniert sofort mit dieser Google-Adresse).`;
    }

    await sql`
      INSERT INTO study_group_invitations (
        email_lower, email_display, invited_by_user_id, clerk_invitation_id, status, created_at
      )
      VALUES (
        ${emailLower}, ${emailDisplay}, ${auth.userId}, ${clerkInvitationId}, 'pending', NOW()
      )
      ON CONFLICT (email_lower) DO UPDATE SET
        email_display = EXCLUDED.email_display,
        invited_by_user_id = EXCLUDED.invited_by_user_id,
        clerk_invitation_id = COALESCE(EXCLUDED.clerk_invitation_id, study_group_invitations.clerk_invitation_id),
        status = 'pending',
        created_at = NOW()
    `;

    // If the invited person already has a Clerk account, promote them immediately!
    try {
      await reconcilePendingInvitations();
      const nowMember = await sql`
        SELECT email_lower
        FROM study_group_members
      `;
      const joinedImmediately = nowMember.some((row) => {
        const mLower = String(row.email_lower).trim().toLowerCase();
        return mLower === emailLower || canonicalEmailKey(mLower) === targetCanon;
      });
      if (joinedImmediately) {
        infoMessage = `${emailDisplay} hatte bereits ein Konto und wurde sofort in die Lerngruppe aufgenommen!`;
      }
    } catch {
      // Non-fatal: will reconcile on next GET
    }

    metric('sql_trainer.group.requests', 1, {
      method: 'POST',
      action: 'invite',
      outcome: 'success',
    });
    return Response.json({ ok: true, emailSent, message: infoMessage });
  } catch (err) {
    console.error('[api/group POST] error:', err);
    metric('sql_trainer.group.requests', 1, { method: 'POST', outcome: 'error' });
    return Response.json(
      { error: 'Einladung konnte nicht erstellt werden.' },
      { status: 500 }
    );
  } finally {
    metric('sql_trainer.group.duration_ms', performance.now() - startedAt, {
      method: 'POST',
    });
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const startedAt = performance.now();
  try {
    const auth = await authenticateRequest(request);
    if (!auth) {
      metric('sql_trainer.group.requests', 1, { method: 'DELETE', outcome: 'unauthorized' });
      return Response.json({ error: 'Nicht angemeldet' }, { status: 401 });
    }

    await ensureSchema();
    const membership = await syncMembership(auth.userId);
    if (membership.myRole !== 'admin') {
      metric('sql_trainer.group.requests', 1, { method: 'DELETE', outcome: 'forbidden' });
      return Response.json({ error: 'Nur der Admin darf das ausführen.' }, { status: 403 });
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.action !== 'string') {
      return Response.json({ error: 'Ungültige Anfrage.' }, { status: 400 });
    }

    const sql = getSql();

    if (body.action === 'revoke_invite' && typeof body.emailLower === 'string') {
      const emailLower = body.emailLower.trim().toLowerCase();
      const rows = await sql`
        DELETE FROM study_group_invitations
        WHERE email_lower = ${emailLower}
        RETURNING clerk_invitation_id
      `;
      const invId =
        rows.length > 0 && typeof rows[0].clerk_invitation_id === 'string'
          ? rows[0].clerk_invitation_id
          : null;
      if (invId) {
        try {
          await getClerkClient().invitations.revokeInvitation(invId);
        } catch {
          // Ignore if already revoked/accepted in Clerk
        }
      }
      metric('sql_trainer.group.requests', 1, {
        method: 'DELETE',
        action: 'revoke_invite',
        outcome: 'success',
      });
      return Response.json({ ok: true });
    }

    if (body.action === 'remove_member' && typeof body.targetUserId === 'string') {
      if (body.targetUserId === auth.userId) {
        return Response.json(
          { error: 'Du kannst dich als Admin nicht selbst entfernen.' },
          { status: 400 }
        );
      }
      await sql`
        DELETE FROM study_group_members
        WHERE user_id = ${body.targetUserId}
      `;
      metric('sql_trainer.group.requests', 1, {
        method: 'DELETE',
        action: 'remove_member',
        outcome: 'success',
      });
      return Response.json({ ok: true });
    }

    return Response.json({ error: 'Unbekannte Aktion.' }, { status: 400 });
  } catch (err) {
    console.error('[api/group DELETE] error:', err);
    metric('sql_trainer.group.requests', 1, { method: 'DELETE', outcome: 'error' });
    return Response.json({ error: 'Aktion fehlgeschlagen.' }, { status: 500 });
  } finally {
    metric('sql_trainer.group.duration_ms', performance.now() - startedAt, {
      method: 'DELETE',
    });
  }
}
