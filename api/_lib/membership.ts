import { getClerkClient } from './auth.js';
import { getSql } from './db.js';

export const DEFAULT_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'lukasreinle0@gmail.com')
  .trim()
  .toLowerCase();

export interface MembershipState {
  isMember: boolean;
  myRole: 'admin' | 'member' | null;
  myEmail: string;
}

export interface ClerkDirectoryUser {
  userId: string;
  email: string;
  emailLower: string;
  allEmailsLower: string[];
  allCanonicalKeys: string[];
  displayName: string;
  avatarUrl: string | null;
}

/**
 * Normalizes an email address for comparison.
 * For Gmail / Googlemail accounts, strips dots and +tags from the local part
 * because Gmail treats e.g. "aaron.c.bort@gmail.com" and "aaroncbort@gmail.com"
 * as the exact same mailbox, whereas Google OAuth may return either form.
 */
export function canonicalEmailKey(email: string): string {
  const lower = email.trim().toLowerCase();
  const atIdx = lower.lastIndexOf('@');
  if (atIdx <= 0) return lower;
  const local = lower.slice(0, atIdx);
  const domain = lower.slice(atIdx + 1);
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    const withoutTag = local.split('+')[0] ?? local;
    const withoutDots = withoutTag.replace(/\./g, '');
    return `${withoutDots}@gmail.com`;
  }
  return lower;
}

type ClerkUserLike = {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  username?: string | null;
  primaryEmailAddressId?: string | null;
  emailAddresses: Array<{ id: string; emailAddress: string }>;
  hasImage?: boolean;
  imageUrl?: string | null;
};

export function toDirectoryUser(user: ClerkUserLike): ClerkDirectoryUser {
  const primaryEmail =
    user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress ??
    user.emailAddresses[0]?.emailAddress ??
    '';

  const allEmailsLower = Array.from(
    new Set(
      user.emailAddresses
        .map((e) => e.emailAddress.trim().toLowerCase())
        .filter((e) => e.length > 0)
    )
  );
  const allCanonicalKeys = Array.from(new Set(allEmailsLower.map(canonicalEmailKey)));

  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  const displayName =
    fullName || user.username || primaryEmail.split('@')[0] || 'Mitglied';

  return {
    userId: user.id,
    email: primaryEmail,
    emailLower: primaryEmail.trim().toLowerCase(),
    allEmailsLower,
    allCanonicalKeys,
    displayName,
    avatarUrl: user.hasImage && user.imageUrl ? user.imageUrl : null,
  };
}

/**
 * Fetches registered Clerk users (up to 500 across pages).
 * Strictly read-only against Clerk.
 */
export async function fetchAllClerkUsers(maxUsers = 500): Promise<ClerkDirectoryUser[]> {
  const clerk = getClerkClient();
  const results: ClerkDirectoryUser[] = [];
  const limit = 100;
  let offset = 0;

  while (results.length < maxUsers) {
    const page = await clerk.users.getUserList({ limit, offset });
    const items = Array.isArray(page.data) ? page.data : [];
    for (const u of items) {
      results.push(toDirectoryUser(u));
    }
    if (items.length < limit || results.length >= (page.totalCount ?? 0)) {
      break;
    }
    offset += limit;
  }

  return results;
}

/**
 * Upserts a user into `study_group_members` without ever touching or deleting
 * any progress, activity, daily session, ampel, or list records.
 */
export async function upsertGroupMember(
  user: Pick<ClerkDirectoryUser, 'userId' | 'email' | 'emailLower' | 'displayName' | 'avatarUrl'>,
  role: 'admin' | 'member'
): Promise<void> {
  const sql = getSql();
  await sql`
    INSERT INTO study_group_members (
      user_id, email, email_lower, display_name, avatar_url, role, joined_at, updated_at
    )
    VALUES (
      ${user.userId},
      ${user.email},
      ${user.emailLower},
      ${user.displayName},
      ${user.avatarUrl},
      ${role},
      NOW(),
      NOW()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      email = EXCLUDED.email,
      email_lower = EXCLUDED.email_lower,
      display_name = EXCLUDED.display_name,
      avatar_url = EXCLUDED.avatar_url,
      role = CASE
        WHEN study_group_members.role = 'admin' OR EXCLUDED.role = 'admin' THEN 'admin'
        ELSE study_group_members.role
      END,
      updated_at = NOW()
  `;
}

/**
 * Syncs a single authenticated user's group membership.
 * Matches ALL email addresses of the user (exact lowercase + Gmail-canonical)
 * against pending/existing invitations.
 */
export async function syncMembership(userId: string): Promise<MembershipState> {
  const sql = getSql();
  const clerk = getClerkClient();
  const rawUser = await clerk.users.getUser(userId);
  const profile = toDirectoryUser(rawUser);

  const [existingRows, adminRows, inviteRows] = await Promise.all([
    sql`
      SELECT role
      FROM study_group_members
      WHERE user_id = ${userId}
      LIMIT 1
    `,
    sql`
      SELECT user_id
      FROM study_group_members
      WHERE role = 'admin'
      LIMIT 1
    `,
    sql`
      SELECT email_lower, status
      FROM study_group_invitations
    `,
  ]);

  const existingRole =
    existingRows.length > 0 ? String(existingRows[0].role) : null;
  const hasAnyAdmin = adminRows.length > 0;
  const adminCanonical = canonicalEmailKey(DEFAULT_ADMIN_EMAIL);
  const isAdminEmail =
    profile.allEmailsLower.includes(DEFAULT_ADMIN_EMAIL) ||
    profile.allCanonicalKeys.includes(adminCanonical);

  const userExactSet = new Set(profile.allEmailsLower);
  const userCanonSet = new Set(profile.allCanonicalKeys);
  const matchedInvites = inviteRows.filter((row) => {
    const invLower = String(row.email_lower).trim().toLowerCase();
    return userExactSet.has(invLower) || userCanonSet.has(canonicalEmailKey(invLower));
  });
  const isInvited = matchedInvites.length > 0;

  let targetRole: 'admin' | 'member' | null = null;
  if (existingRole === 'admin' || isAdminEmail || !hasAnyAdmin) {
    targetRole = 'admin';
  } else if (existingRole === 'member' || isInvited) {
    targetRole = 'member';
  }

  if (!targetRole) {
    return {
      isMember: false,
      myRole: null,
      myEmail: profile.email,
    };
  }

  await upsertGroupMember(profile, targetRole);

  for (const inv of matchedInvites) {
    if (inv.status !== 'accepted') {
      await sql`
        UPDATE study_group_invitations
        SET status = 'accepted', accepted_at = NOW()
        WHERE email_lower = ${String(inv.email_lower)}
      `;
    }
  }

  return {
    isMember: true,
    myRole: targetRole,
    myEmail: profile.email,
  };
}

/**
 * Reconciles all pending invitations in `study_group_invitations` against
 * registered Clerk users so invited friends who signed in and solved tasks
 * (without ever visiting the "Lerngruppe" tab) immediately appear as members.
 * Also returns the full Clerk user directory so callers don't need to fetch twice.
 */
export async function reconcilePendingInvitations(): Promise<ClerkDirectoryUser[]> {
  const sql = getSql();
  const [pendingInvites, clerkUsers] = await Promise.all([
    sql`
      SELECT email_lower
      FROM study_group_invitations
      WHERE status = 'pending'
    `,
    fetchAllClerkUsers(),
  ]);

  if (pendingInvites.length === 0 || clerkUsers.length === 0) {
    return clerkUsers;
  }

  const byExact = new Map<string, ClerkDirectoryUser>();
  const byCanon = new Map<string, ClerkDirectoryUser>();
  for (const u of clerkUsers) {
    for (const em of u.allEmailsLower) byExact.set(em, u);
    for (const ck of u.allCanonicalKeys) byCanon.set(ck, u);
  }

  const adminCanonical = canonicalEmailKey(DEFAULT_ADMIN_EMAIL);

  for (const inv of pendingInvites) {
    const invLower = String(inv.email_lower).trim().toLowerCase();
    const matchedUser = byExact.get(invLower) ?? byCanon.get(canonicalEmailKey(invLower));
    if (!matchedUser) continue;

    const isAdmin =
      matchedUser.allEmailsLower.includes(DEFAULT_ADMIN_EMAIL) ||
      matchedUser.allCanonicalKeys.includes(adminCanonical);

    await upsertGroupMember(matchedUser, isAdmin ? 'admin' : 'member');
    await sql`
      UPDATE study_group_invitations
      SET status = 'accepted', accepted_at = NOW()
      WHERE email_lower = ${invLower}
    `;
  }

  return clerkUsers;
}

/**
 * Lightweight background check called when a user syncs progress:
 * if the user isn't in `study_group_members` yet, checks whether they have a matching
 * invitation (or admin email) and automatically promotes them.
 * Never throws so it can never interfere with saving progress.
 */
export async function ensureInvitedMemberOnActivity(userId: string): Promise<void> {
  try {
    const sql = getSql();
    const existing = await sql`
      SELECT user_id
      FROM study_group_members
      WHERE user_id = ${userId}
      LIMIT 1
    `;
    if (existing.length > 0) return;

    await syncMembership(userId);
  } catch (err) {
    console.warn(
      '[membership] auto-sync skipped:',
      err instanceof Error ? err.message : 'unknown'
    );
  }
}
