'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Flame, Search, Trophy, UserMinus } from 'lucide-react';
import {
  FriendRequest,
  type Account,
  type FriendRequestsResponse,
  type PublicUser,
} from '@studyquest/shared';
import { cloudApi } from '@/lib/api';
import { useCloudAction } from '@/lib/api/useCloudAction';
import { useCloudQuery } from '@/lib/api/useCloudQuery';
import { ICON_BUTTON_DANGER, buttonClass } from '@/components/ui/buttonStyles';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { PageHeader } from '@/components/ui/PageHeader';
import { BusyButton } from '@/components/ui/BusyButton';
import { CloudData } from '@/features/authentication/CloudData';
import { CloudGate } from '@/features/authentication/CloudGate';
import { Notice } from '@/components/ui/Notice';
import { FormError, TextField } from '@/features/authentication/TextField';
import { useCloudForm } from '@/features/authentication/useCloudForm';
import { formatDay, formatMinutes } from '@/lib/calculations/format';
import { rankFriends } from '@/lib/calculations/friends';
import { UserRow } from './UserRow';

export function FriendsView() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Friends"
        description="Friends see your display name, username, XP, streak and hours this month, nothing else."
        actions={
          <Link href="/leaderboard" className={buttonClass('secondary')}>
            <Trophy className="h-4 w-4" aria-hidden="true" />
            Open the leaderboard
          </Link>
        }
      />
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

const LIST = 'divide-y divide-border';

function Friends({ account }: { account: Account }) {
  const query = useCloudQuery(loadFriendData);
  // On its own, because the page is useful without the hours.
  const { data: board, ...hours } = useCloudQuery(cloudApi.friendsLeaderboard);
  const hoursFailed = board === null && hours.error !== null;
  const list = useRef<HTMLUListElement>(null);
  const retried = useRef(false);
  useEffect(() => {
    if (hoursFailed || !retried.current) return;
    retried.current = false;
    // The button that had the focus is gone.
    if (document.activeElement === document.body) list.current?.focus();
  }, [hoursFailed]);
  const action = useCloudAction();
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<PublicUser | null>(null);
  const { reload } = query;

  /** `done` is read after the task, whose answer may decide what it says. */
  async function act(
    task: () => Promise<unknown>,
    done: string | (() => string),
  ): Promise<boolean> {
    setNotice(null);
    const succeeded = await action.run(task);
    // After a failure too: the other user may have acted first.
    await reload();
    void hours.reload();
    if (succeeded) setNotice(typeof done === 'string' ? done : done());
    return succeeded;
  }

  const nowFriends = (username: string) => `You and @${username} are now friends.`;
  const accept = ({ username }: PublicUser) =>
    act(() => cloudApi.acceptFriendRequest(username), nowFriends(username));
  const send = ({ username }: PublicUser) => {
    // The other user may have asked first, which this page does not know yet.
    let accepted = false;
    return act(
      async () => {
        accepted = (await cloudApi.sendFriendRequest(username)).status === 'accepted';
      },
      () => (accepted ? nowFriends(username) : `Friend request sent to @${username}.`),
    );
  };
  const removeRequest = ({ username }: PublicUser, done: string) =>
    act(() => cloudApi.removeFriendRequest(username), done);

  return (
    <CloudData query={query} loadingLabel="Loading your friends">
      {(data) => (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex min-w-0 flex-col gap-5">
            <Notice message={notice} />
            {!removing && <FormError message={action.error} />}

            {data.incoming.length > 0 && (
              <Card id="incoming" title="Requests for you" flush>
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
              </Card>
            )}

            {data.outgoing.length > 0 && (
              <Card id="outgoing" title="Waiting for an answer" flush>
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
              </Card>
            )}

            <Card
              id="friends"
              title="Your friends"
              description={
                data.friends.length === 0
                  ? undefined
                  : board
                    ? `By self-reported study time in ${formatDay(`${board.month}-01`, { month: 'long' })}`
                    : hoursFailed &&
                      'Study hours could not be loaded. Friends are listed by name.'
              }
              actions={
                hoursFailed &&
                data.friends.length > 0 && (
                  <BusyButton
                    variant="secondary"
                    busy={hours.loading}
                    onClick={() => {
                      retried.current = true;
                      void hours.reload();
                    }}
                  >
                    Try again
                  </BusyButton>
                )
              }
              flush
            >
              {data.friends.length === 0 ? (
                <p className="px-6 py-10 text-center text-sm text-muted-foreground">
                  No friends yet. Search for someone by their exact username to send a
                  request.
                </p>
              ) : (
                <ul ref={list} tabIndex={-1} className={`${LIST} focus:outline-none`}>
                  {rankFriends(data.friends, board).map(({ user, score }) => (
                    <UserRow
                      key={user.username}
                      user={user}
                      detail={
                        score !== null &&
                        score.currentStreak > 0 && (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap">
                            <Flame
                              className="h-3.5 w-3.5 text-streak"
                              aria-hidden="true"
                            />
                            {score.currentStreak}-day streak
                          </span>
                        )
                      }
                    >
                      {score && (
                        <span className="font-medium tabular-nums">
                          {formatMinutes(score.monthMinutes)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          action.clearError();
                          setRemoving(user);
                        }}
                        aria-label={`Remove @${user.username}`}
                        className={ICON_BUTTON_DANGER}
                      >
                        <UserMinus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </UserRow>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          <FindFriend
            account={account}
            data={data}
            onSend={send}
            onAccept={accept}
            busy={action.busy}
          />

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
    <Card id="find" title="Find a friend">
      <form {...form.formProps} aria-label="Find a friend" className="max-w-sm space-y-4">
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
      <div role="status" className="mt-4 empty:mt-0">
        {result?.user === null && (
          <p className="text-sm text-muted-foreground">
            Nobody has the username @{result.query}. Check the spelling.
          </p>
        )}
        {result?.user && (
          <ul aria-label="Search result" className="-mx-5 border-t border-border">
            <UserRow user={result.user}>{next(result.user)}</UserRow>
          </ul>
        )}
      </div>
    </Card>
  );
}

function Fact({ children }: { children: React.ReactNode }) {
  return <span className="text-sm text-muted-foreground">{children}</span>;
}
