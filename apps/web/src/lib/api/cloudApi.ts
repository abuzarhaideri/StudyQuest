import type {
  AccountResponse,
  DailySummary,
  DisplayNamePatch,
  FriendRequestResponse,
  FriendRequestsResponse,
  FriendsResponse,
  GroupDetailResponse,
  GroupsResponse,
  LeaderboardResponse,
  LoginForm,
  LoginRequest,
  RegisterForm,
  RegisterRequest,
  SummaryResponse,
  UserSearchResponse,
} from '@studyquest/shared';
import type { ApiClient } from './client';
import { derivePasswordKey } from './derivePasswordKey';

/** Runs in the background at startup, so it gives up sooner than a user action. */
const SESSION_CHECK_TIMEOUT_MS = 8000;

const segment = encodeURIComponent;

/** Every API route the web app uses. */
export function createCloudApi(client: ApiClient, toPasswordKey = derivePasswordKey) {
  return {
    me: () =>
      client.get<AccountResponse>('/auth/me', { timeoutMs: SESSION_CHECK_TIMEOUT_MS }),
    /** Neither of these sends the password, only the key computed from it. */
    register: async ({ username, displayName, password }: RegisterForm) =>
      client.post<AccountResponse>('/auth/register', {
        username,
        displayName,
        passwordKey: await toPasswordKey(username, password),
      } satisfies RegisterRequest),
    login: async ({ username, password }: LoginForm) =>
      client.post<AccountResponse>('/auth/login', {
        username,
        passwordKey: await toPasswordKey(username, password),
      } satisfies LoginRequest),
    logout: () => client.post<void>('/auth/logout'),
    updateAccount: (patch: DisplayNamePatch) =>
      client.patch<AccountResponse>('/users/me', patch),
    deleteAccount: () => client.delete('/users/me'),

    searchUser: (username: string) =>
      client.get<UserSearchResponse>(`/users/search?q=${segment(username)}`),
    friends: () => client.get<FriendsResponse>('/friends'),
    friendRequests: () => client.get<FriendRequestsResponse>('/friends/requests'),
    sendFriendRequest: (username: string) =>
      client.post<FriendRequestResponse>('/friends/requests', { username }),
    acceptFriendRequest: (username: string) =>
      client.post<FriendRequestResponse>(`/friends/requests/${segment(username)}/accept`),
    /** Declines a request I received or cancels one I sent. */
    removeFriendRequest: (username: string) =>
      client.post<void>(`/friends/requests/${segment(username)}/decline`),
    removeFriend: (username: string) => client.delete(`/friends/${segment(username)}`),

    groups: () => client.get<GroupsResponse>('/groups'),
    group: (id: string) => client.get<GroupDetailResponse>(`/groups/${segment(id)}`),
    createGroup: (name: string) => client.post<GroupDetailResponse>('/groups', { name }),
    joinGroup: (joinCode: string) =>
      client.post<GroupDetailResponse>('/groups/join', { joinCode }),
    rotateJoinCode: (id: string) =>
      client.post<GroupDetailResponse>(`/groups/${segment(id)}/join-code`),
    removeGroupMember: (id: string, username: string) =>
      client.delete(`/groups/${segment(id)}/members/${segment(username)}`),
    deleteGroup: (id: string) => client.delete(`/groups/${segment(id)}`),

    globalLeaderboard: (limit: number, offset: number) =>
      client.get<LeaderboardResponse>(
        `/leaderboard/global?limit=${limit}&offset=${offset}`,
      ),
    friendsLeaderboard: () => client.get<LeaderboardResponse>('/leaderboard/friends'),
    groupLeaderboard: (id: string) =>
      client.get<LeaderboardResponse>(`/leaderboard/group/${segment(id)}`),

    /**
     * The only call that carries study data. The body is built field by field so that
     * nothing else can slip in with the argument (8.6, 14.3).
     */
    submitSummary: ({ day, tz, minutes }: DailySummary) =>
      client.post<SummaryResponse>('/sync/summary', { day, tz, minutes }),
  };
}

export type CloudApi = ReturnType<typeof createCloudApi>;
