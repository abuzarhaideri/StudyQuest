'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Search, Trophy, Users } from 'lucide-react';
import {
  FriendRequest,
  type Account,
  type FriendRequestsResponse,
  type PublicUser,
} from '@studyquest/shared';
import { cloudApi } from '@/lib/api';
import { useCloudAction } from '@/lib/api/useCloudAction';
import { useCloudQuery } from '@/lib/api/useCloudQuery';
import { buttonClass } from '@/components/ui/buttonStyles';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { BusyButton } from '@/components/ui/BusyButton';
import { CloudData } from '@/features/authentication/CloudData';
import { CloudGate } from '@/features/authentication/CloudGate';
import { Notice } from '@/components/ui/Notice';
import { FormError, TextField } from '@/features/authentication/TextField';
import { useCloudForm } from '@/features/authentication/useCloudForm';
import { UserRow } from './UserRow';

export function FriendsView() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Friends</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Friends see your display name, username, XP and streak, nothing else.
        </p>
      </div>
      <CloudGate purpose="add friends">
        {(account) => <Friends account={account} />}
      </CloudGate>
    </div>
  );
}

interface FriendData extends FriendRequestsResponse {
  friends: PublicUser[];
}

async function loadFriendData(): Promise<FriendData> {
  const [{ friends }, requests] = await Promise.all([
    cloudApi.friends(),
    cloudApi.friendRequests(),
  ]);
  return { friends, ...requests };
}

const LIST = 'divide-y divide-border rounded-xl border border-border bg-card shadow-sm';

function Friends({ account }: { account: Account }) {
  const query = useCloudQuery(loadFriendData);
  const action = useCloudAction();
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<PublicUser | null>(null);
  const { reload } = query;

  async function act(task: () => Promise<unknown>, done: string): Promise<boolean> {
    setNotice(null);
    const succeeded = await action.run(task);
    // After a failure too: the other user may have acted first.
    await reload();
    if (succeeded) setNotice(done);
    return succeeded;
  }

  const accept = ({ username }: PublicUser) =>
    act(
      () => cloudApi.acceptFriendRequest(username),
      `You and @${username} are now friends.`,
    );
  const removeRequest = ({ username }: PublicUser, done: string) =>
    act(() => cloudApi.removeFriendRequest(username), done);

  return (
    <CloudData query={query} loadingLabel="Loading your friends">
      {(data) => (
        <div className="space-y-6">
          <FindFriend
            account={account}
            data={data}
            onSend={({ username }) =>
              act(
                () => cloudApi.sendFriendRequest(username),
                `Friend request sent to @${username}.`,
              )
            }
            onAccept={accept}
            busy={action.busy}
          />
          <Notice message={notice} />
          {!removing && <FormError message={action.error} />}

          {data.incoming.length > 0 && (
            <section aria-labelledby="incoming-heading" className="space-y-3">
              <h2 id="incoming-heading" className="text-base font-semibold">
                Requests for you
              </h2>
              <ul className={LIST}>
                {data.incoming.map((user) => (
                  <UserRow key={user.username} user={user}>
                    <BusyButton
                      busy={action.busy}
                      onClick={() => void accept(user)}
                      aria-label={`Accept @${user.username}`}
                    >
                      Accept
                    </BusyButton>
                    <BusyButton
                      variant="secondary"
                      busy={action.busy}
                      onClick={() =>
                        void removeRequest(
                          user,
                          `Request from @${user.username} declined.`,
                        )
                      }
                      aria-label={`Decline @${user.username}`}
                    >
                      Decline
                    </BusyButton>
                  </UserRow>
                ))}
              </ul>
            </section>
          )}

          {data.outgoing.length > 0 && (
            <section aria-labelledby="outgoing-heading" className="space-y-3">
              <h2 id="outgoing-heading" className="text-base font-semibold">
                Waiting for an answer
              </h2>
              <ul className={LIST}>
                {data.outgoing.map((user) => (
                  <UserRow key={user.username} user={user}>
                    <BusyButton
                      variant="secondary"
                      busy={action.busy}
                      onClick={() =>
                        void removeRequest(
                          user,
                          `Request to @${user.username} cancelled.`,
                        )
                      }
                      aria-label={`Cancel request to @${user.username}`}
                    >
                      Cancel request
                    </BusyButton>
                  </UserRow>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="friends-heading" className="space-y-3">
            <h2 id="friends-heading" className="text-base font-semibold">
              Your friends
            </h2>
            {data.friends.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No friends yet"
                description="Search for someone by their exact username to send a request."
              />
            ) : (
              <ul className={LIST}>
                {data.friends.map((user) => (
                  <UserRow key={user.username} user={user}>
                    <button
                      type="button"
                      onClick={() => {
                        action.clearError();
                        setRemoving(user);
                      }}
                      aria-label={`Remove @${user.username}`}
                      className={buttonClass('secondary')}
                    >
                      Remove
                    </button>
                  </UserRow>
                ))}
              </ul>
            )}
          </section>

          <Link href="/leaderboard" className={buttonClass('secondary')}>
            <Trophy className="h-4 w-4" aria-hidden="true" />
            Open the leaderboard
          </Link>

          <ConfirmDialog
            open={removing !== null}
            title={`Remove @${removing?.username ?? ''}?`}
            message={
              <div className="space-y-3">
                <p>
                  You both disappear from each other&apos;s friends leaderboard. To undo
                  this, one of you has to send a new request.
                </p>
                <FormError message={action.error} />
              </div>
            }
            confirmLabel="Remove friend"
            onConfirm={async () => {
              if (!removing) return;
              const { username } = removing;
              const removed = await act(
                () => cloudApi.removeFriend(username),
                `@${username} is no longer your friend.`,
              );
              if (removed) setRemoving(null);
            }}
            onCancel={() => {
              action.clearError();
              setRemoving(null);
            }}
            dangerous
          />
        </div>
      )}
    </CloudData>
  );
}

function FindFriend({
  account,
  data,
  onSend,
  onAccept,
  busy,
}: {
  account: Account;
  data: FriendData;
  onSend: (user: PublicUser) => Promise<boolean>;
  onAccept: (user: PublicUser) => Promise<boolean>;
  busy: boolean;
}) {
  /** Null for a username nobody has. */
  const [result, setResult] = useState<{ query: string; user: PublicUser | null } | null>(
    null,
  );
  const form = useCloudForm({
    schema: FriendRequest,
    initial: { username: '' },
    submit: async ({ username }) => {
      setResult(null);
      const { users } = await cloudApi.searchUser(username);
      setResult({ query: username, user: users[0] ?? null });
    },
  });
  const has = (list: PublicUser[], user: PublicUser) =>
    list.some(({ username }) => username === user.username);

  function next(user: PublicUser) {
    if (user.username === account.username) return <Fact>This is you</Fact>;
    if (has(data.friends, user)) return <Fact>Already your friend</Fact>;
    if (has(data.outgoing, user)) return <Fact>Request sent</Fact>;
    return has(data.incoming, user) ? (
      <BusyButton busy={busy} onClick={() => void onAccept(user)}>
        Accept request
      </BusyButton>
    ) : (
      <BusyButton busy={busy} onClick={() => void onSend(user)}>
        Send request
      </BusyButton>
    );
  }

  return (
    <section
      aria-labelledby="find-heading"
      className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-sm"
    >
      <h2 id="find-heading" className="text-base font-semibold">
        Find a friend
      </h2>
      <form {...form.formProps} aria-label="Find a friend" className="max-w-sm space-y-3">
        <TextField
          {...form.field('username')}
          label="Username"
          hint="The exact username. Ask your friend for it."
          literal
        />
        <FormError message={form.formError} />
        <BusyButton type="submit" variant="secondary" busy={form.busy}>
          <Search className="h-4 w-4" aria-hidden="true" />
          Search
        </BusyButton>
      </form>
      <div role="status" className="empty:!mt-0">
        {result?.user === null && (
          <p className="text-sm text-muted-foreground">
            Nobody has the username @{result.query}. Check the spelling.
          </p>
        )}
        {result?.user && (
          <ul aria-label="Search result" className="rounded-lg border border-border">
            <UserRow user={result.user}>{next(result.user)}</UserRow>
          </ul>
        )}
      </div>
    </section>
  );
}

function Fact({ children }: { children: React.ReactNode }) {
  return <span className="text-sm text-muted-foreground">{children}</span>;
}
