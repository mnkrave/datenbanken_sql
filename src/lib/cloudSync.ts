import type { AmpelStatus, ListsState, PracticeList, ProgressState } from '../types/sql';

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'error';

export interface CloudProgressResponse {
  solvedIds: Record<string, string>;
  drafts: Record<string, string>;
  activeDays: string[];
  completedDailyDates: string[];
  dailySession: string[] | null;
}

export interface GroupMemberProgress {
  userId: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'admin' | 'member';
  solvedIds: string[];
  solvedDates?: Record<string, string>;
  activeDays: string[];
  lastActiveDate: string | null;
}

export interface GroupInvitation {
  emailLower: string;
  emailDisplay: string;
  status: string;
  createdAt: string;
}

export interface UnlinkedGroupUser {
  userId: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  solvedCount: number;
  lastActiveDate: string | null;
}

export interface GroupOverviewResponse {
  myUserId: string;
  myEmail: string;
  myRole: 'admin' | 'member' | null;
  isMember: boolean;
  members: GroupMemberProgress[];
  invitations: GroupInvitation[];
  unlinkedUsers?: UnlinkedGroupUser[];
}

export type GetTokenFn = () => Promise<string | null>;

async function authedRequest<T>(
  getToken: GetTokenFn,
  init: RequestInit & { path?: string }
): Promise<T | null> {
  let token: string | null = null;
  try {
    token = await getToken();
  } catch {
    // Clerk Core 3 may throw ClerkOfflineError when offline
    return null;
  }

  if (!token) return null;

  const response = await fetch(init.path ?? '/api/progress', {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    let errMsg = `API ${response.status}`;
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload?.error) errMsg = payload.error;
    } catch {
      // Ignore parse error
    }
    throw new Error(errMsg);
  }

  return (await response.json()) as T;
}

export async function mergeLocalProgressToCloud(
  getToken: GetTokenFn,
  localState: ProgressState,
  todayKey: string,
  todayExerciseIds: string[]
): Promise<CloudProgressResponse | null> {
  return authedRequest<CloudProgressResponse>(getToken, {
    method: 'POST',
    body: JSON.stringify({
      action: 'merge_local',
      solvedIds: localState.solvedIds,
      drafts: localState.drafts,
      activeDays: localState.activeDays,
      completedDailyDates: localState.completedDailyDates,
      todayKey,
      todayExerciseIds,
    }),
  });
}

export async function syncSolvedToCloud(
  getToken: GetTokenFn,
  params: {
    exerciseId: string;
    schemaId: string;
    dateKey: string;
    sqlText?: string;
    dailyCompleted: boolean;
  }
): Promise<boolean> {
  const res = await authedRequest<{ ok?: boolean }>(getToken, {
    method: 'POST',
    body: JSON.stringify({
      action: 'solve',
      ...params,
    }),
  });
  return Boolean(res?.ok);
}

export async function syncDraftToCloud(
  getToken: GetTokenFn,
  params: {
    exerciseId: string;
    schemaId: string;
    sqlText: string;
  }
): Promise<void> {
  await authedRequest(getToken, {
    method: 'POST',
    body: JSON.stringify({
      action: 'draft',
      ...params,
    }),
  });
}

export async function resetCloudProgress(getToken: GetTokenFn): Promise<void> {
  await authedRequest(getToken, {
    method: 'DELETE',
  });
}

export async function fetchGroupOverview(
  getToken: GetTokenFn
): Promise<GroupOverviewResponse | null> {
  return authedRequest<GroupOverviewResponse>(getToken, {
    path: '/api/group',
    method: 'GET',
  });
}

export async function inviteGroupMember(
  getToken: GetTokenFn,
  email: string
): Promise<{ ok: boolean; emailSent: boolean; message: string } | null> {
  return authedRequest(getToken, {
    path: '/api/group',
    method: 'POST',
    body: JSON.stringify({ action: 'invite', email }),
  });
}

export async function addGroupMemberById(
  getToken: GetTokenFn,
  targetUserId: string
): Promise<{ ok: boolean; message: string } | null> {
  return authedRequest(getToken, {
    path: '/api/group',
    method: 'POST',
    body: JSON.stringify({ action: 'add_member', targetUserId }),
  });
}

export async function revokeGroupInvitation(
  getToken: GetTokenFn,
  emailLower: string
): Promise<void> {
  await authedRequest(getToken, {
    path: '/api/group',
    method: 'DELETE',
    body: JSON.stringify({ action: 'revoke_invite', emailLower }),
  });
}

export async function removeGroupMember(
  getToken: GetTokenFn,
  targetUserId: string
): Promise<void> {
  await authedRequest(getToken, {
    path: '/api/group',
    method: 'DELETE',
    body: JSON.stringify({ action: 'remove_member', targetUserId }),
  });
}

export async function fetchUserLists(getToken: GetTokenFn): Promise<ListsState | null> {
  return authedRequest<ListsState>(getToken, {
    path: '/api/lists',
    method: 'GET',
  });
}

export async function syncAmpelStatus(
  getToken: GetTokenFn,
  exerciseId: string,
  status: AmpelStatus | null
): Promise<void> {
  await authedRequest(getToken, {
    path: '/api/lists',
    method: 'POST',
    body: JSON.stringify({ action: 'set_ampel', exerciseId, status }),
  });
}

export async function createCloudList(
  getToken: GetTokenFn,
  name: string,
  color: AmpelStatus,
  initialExerciseId?: string
): Promise<{ list: PracticeList } | null> {
  return authedRequest<{ list: PracticeList }>(getToken, {
    path: '/api/lists',
    method: 'POST',
    body: JSON.stringify({
      action: 'create_list',
      name,
      color,
      initialExerciseId,
    }),
  });
}

export async function updateCloudList(
  getToken: GetTokenFn,
  listId: string,
  updates: { name?: string; color?: AmpelStatus }
): Promise<void> {
  await authedRequest(getToken, {
    path: '/api/lists',
    method: 'POST',
    body: JSON.stringify({
      action: 'update_list',
      listId,
      ...updates,
    }),
  });
}

export async function toggleCloudListItem(
  getToken: GetTokenFn,
  listId: string,
  exerciseId: string,
  present: boolean
): Promise<void> {
  await authedRequest(getToken, {
    path: '/api/lists',
    method: 'POST',
    body: JSON.stringify({
      action: 'toggle_item',
      listId,
      exerciseId,
      present,
    }),
  });
}

export async function deleteCloudList(
  getToken: GetTokenFn,
  listId: string
): Promise<void> {
  await authedRequest(getToken, {
    path: '/api/lists',
    method: 'DELETE',
    body: JSON.stringify({ listId }),
  });
}
