'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, LogOut, Trash2 } from 'lucide-react';
import type { Account, GroupDetailResponse, GroupMember } from '@studyquest/shared';
import { ApiError, cloudApi } from '@/lib/api';
import { useCloudAction } from '@/lib/api/useCloudAction';
import { useCloudQuery } from '@/lib/api/useCloudQuery';
import { buttonClass } from '@/components/ui/buttonStyles';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { CloudData } from '@/features/authentication/CloudData';
import { CloudGate } from '@/features/authentication/CloudGate';
import { Notice } from '@/components/ui/Notice';
import { FormError } from '@/features/authentication/TextField';
import { UserRow } from '@/features/friends/UserRow';
import {
  LeaderboardTable,
  SelfReportedNote,
} from '@/features/leaderboard/LeaderboardTable';
import { useLeaderboard } from '@/features/leaderboard/useLeaderboard';
import { JoinCode } from './JoinCode';

/** Reads the group id from `?id=`, so that the page itself is static. */
export function GroupDetailView() {
  const id = useSearchParams().get('id') ?? '';
  return (
    <div className="space-y-6">
      {/* The group's name is only known after loading, and missing when signed out. */}
      <h1 className="sr-only">Group details</h1>
      <Link
        href="/groups"
        className="inline-flex items-center gap-1.5 rounded text-sm text-primary underline focus:outline-none focus:ring-2 focus:ring-primary"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All groups
      </Link>
      <CloudGate purpose="open this group">
        {(account) =>
          id === '' ? <GroupMissing /> : <Group key={id} id={id} account={account} />
        }
      </CloudGate>
    </div>
  );
}

function GroupMissing() {
  return (
    <EmptyState
      title="Group not found"
      description="It may have been deleted, or you are not a member any more. Ask the owner for a join code to get back in."
      action={
        <Link href="/groups" className={buttonClass('secondary')}>
          Go to your groups
        </Link>
      }
    />
  );
}

function Group({ id, account }: { id: string; account: Account }) {
  const load = useCallback(() => cloudApi.group(id), [id]);
  const query = useCloudQuery(load);

  if (query.error instanceof ApiError && query.error.code === 'NOT_FOUND') {
    return <GroupMissing />;
  }
  return (
    <CloudData query={query} loadingLabel="Loading the group">
      {(detail) => (
        <GroupDetail detail={detail} account={account} reload={query.reload} />
      )}
    </CloudData>
  );
}

type Confirmation =
  | { kind: 'rotate' }
  | { kind: 'remove'; member: GroupMember }
  | { kind: 'leave' }
  | { kind: 'delete' };

function GroupDetail({
  detail: { group, members },
  account,
  reload,
}: {
  detail: GroupDetailResponse;
  account: Account;
  reload: () => Promise<void>;
}) {
  const router = useRouter();
  const action = useCloudAction();
  const [confirming, setConfirming] = useState<Confirmation | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Members and scores change together, so the board is loaded again with them.
  const [boardVersion, setBoardVersion] = useState(0);

  function ask(confirmation: Confirmation) {
    action.clearError();
    setNotice(null);
    setConfirming(confirmation);
  }

  async function stay(task: () => Promise<unknown>, done: string) {
    if (!(await action.run(task))) return;
    await reload();
    setBoardVersion((version) => version + 1);
    setConfirming(null);
    setNotice(done);
  }

  async function goBack(task: () => Promise<unknown>) {
    if (await action.run(task)) router.replace('/groups');
  }

  function dialog(confirmation: Confirmation) {
    switch (confirmation.kind) {
      case 'rotate':
        return {
          title: 'Make a new join code?',
          message: 'The current code stops working at once. Members stay in the group.',
          confirmLabel: 'Make new code',
          onConfirm: () =>
            stay(
              () => cloudApi.rotateJoinCode(group.id),
              'The group has a new join code.',
            ),
        };
      case 'remove': {
        const { username } = confirmation.member;
        return {
          title: `Remove @${username} from the group?`,
          message:
            'They lose access at once. The join code changes too, so that they cannot come back with the old one.',
          confirmLabel: 'Remove member',
          onConfirm: () =>
            stay(
              () => cloudApi.removeGroupMember(group.id, username),
              `@${username} was removed, and the group has a new join code.`,
            ),
        };
      }
      case 'leave':
        return {
          title: `Leave ${group.name}?`,
          message: 'You need the join code to come back.',
          confirmLabel: 'Leave group',
          onConfirm: () =>
            goBack(() => cloudApi.removeGroupMember(group.id, account.username)),
        };
      case 'delete':
        return {
          title: `Delete ${group.name}?`,
          message:
            'The group disappears for all members. This cannot be undone. Nobody loses XP or streaks.',
          confirmLabel: 'Delete group',
          onConfirm: () => goBack(() => cloudApi.deleteGroup(group.id)),
        };
    }
  }

  const confirmation = confirming && dialog(confirming);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="break-words text-2xl font-bold text-foreground">{group.name}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {group.memberCount} member{group.memberCount === 1 ? '' : 's'}
          {group.isOwner && ', you are the owner'}
        </p>
      </div>

      <Notice message={notice} />

      {group.joinCode ? (
        <JoinCode code={group.joinCode} onRotate={() => ask({ kind: 'rotate' })} />
      ) : (
        <p className="text-sm text-muted-foreground">
          To invite someone, ask the group owner for the join code.
        </p>
      )}

      <section aria-labelledby="group-board-heading" className="space-y-3">
        <h2 id="group-board-heading" className="text-base font-semibold">
          Leaderboard
        </h2>
        <SelfReportedNote />
        <GroupBoard key={boardVersion} id={group.id} account={account} />
      </section>

      <section aria-labelledby="members-heading" className="space-y-3">
        <h2 id="members-heading" className="text-base font-semibold">
          Members
        </h2>
        <ul className="divide-y divide-border rounded-xl border border-border bg-card shadow-sm">
          {members.map((member) => (
            <UserRow
              key={member.username}
              user={member}
              badge={member.isOwner ? 'Owner' : undefined}
            >
              {group.isOwner && !member.isOwner && (
                <button
                  type="button"
                  onClick={() => ask({ kind: 'remove', member })}
                  aria-label={`Remove @${member.username}`}
                  className={buttonClass('secondary')}
                >
                  Remove
                </button>
              )}
            </UserRow>
          ))}
        </ul>
      </section>

      {group.isOwner ? (
        <button
          type="button"
          onClick={() => ask({ kind: 'delete' })}
          className={buttonClass('danger')}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete group
        </button>
      ) : (
        <button
          type="button"
          onClick={() => ask({ kind: 'leave' })}
          className={buttonClass('danger')}
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Leave group
        </button>
      )}

      {confirmation && (
        <ConfirmDialog
          open
          title={confirmation.title}
          message={
            <div className="space-y-3">
              <p>{confirmation.message}</p>
              <FormError message={action.error} />
            </div>
          }
          confirmLabel={confirmation.confirmLabel}
          onConfirm={confirmation.onConfirm}
          onCancel={() => setConfirming(null)}
          dangerous
        />
      )}
    </div>
  );
}

function GroupBoard({ id, account }: { id: string; account: Account }) {
  const load = useCallback(() => cloudApi.groupLeaderboard(id), [id]);
  const board = useLeaderboard(load);
  return (
    <CloudData query={board} loadingLabel="Loading the group leaderboard">
      {({ entries }) => (
        <LeaderboardTable
          caption="Group leaderboard"
          entries={entries}
          ownUsername={account.username}
        />
      )}
    </CloudData>
  );
}
