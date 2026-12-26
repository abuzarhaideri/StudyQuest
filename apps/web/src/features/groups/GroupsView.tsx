'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, UserPlus, Users } from 'lucide-react';
import { GroupCreate, GroupJoin } from '@studyquest/shared';
import { cloudApi } from '@/lib/api';
import { useCloudQuery } from '@/lib/api/useCloudQuery';
import { buttonClass } from '@/components/ui/buttonStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { BusyButton } from '@/components/ui/BusyButton';
import { CloudData } from '@/features/authentication/CloudData';
import { CloudGate } from '@/features/authentication/CloudGate';
import { FormError, TextField } from '@/features/authentication/TextField';
import { useCloudForm } from '@/features/authentication/useCloudForm';

const CARD = 'space-y-3 rounded-xl border border-border bg-card p-5 shadow-sm';

export function groupPath(id: string): string {
  return `/groups/detail?id=${encodeURIComponent(id)}`;
}

export function GroupsView() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Groups</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Members of a group see each other&apos;s display name, username, XP and streak,
          nothing else.
        </p>
      </div>
      <CloudGate purpose="create or join groups">{() => <Groups />}</CloudGate>
    </div>
  );
}

function Groups() {
  const query = useCloudQuery(cloudApi.groups);
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <JoinGroup />
        <CreateGroup onUncertain={query.reload} />
      </div>
      <section aria-labelledby="my-groups-heading" className="space-y-3">
        <h2 id="my-groups-heading" className="text-base font-semibold">
          Your groups
        </h2>
        <CloudData query={query} loadingLabel="Loading your groups">
          {({ groups }) =>
            groups.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No groups yet"
                description="Join one with a code from a friend, or create your own and share its code."
              />
            ) : (
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                {groups.map((group) => (
                  <li key={group.id}>
                    <Link
                      href={groupPath(group.id)}
                      className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 hover:bg-muted focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary"
                    >
                      <span className="min-w-0 break-words">
                        <span className="font-medium text-foreground">{group.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {group.memberCount} member{group.memberCount === 1 ? '' : 's'}
                          {group.isOwner && ', you are the owner'}
                        </span>
                      </span>
                      <ChevronRight
                        className="h-5 w-5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )
          }
        </CloudData>
      </section>
      <Link href="/friends" className={buttonClass('secondary')}>
        <UserPlus className="h-4 w-4" aria-hidden="true" />
        Manage friends
      </Link>
    </div>
  );
}

function JoinGroup() {
  const router = useRouter();
  const form = useCloudForm({
    schema: GroupJoin,
    initial: { joinCode: '' },
    submit: async ({ joinCode }) => {
      const { group } = await cloudApi.joinGroup(joinCode);
      router.push(groupPath(group.id));
    },
    codeFields: { INVALID_JOIN_CODE: 'joinCode' },
  });
  return (
    <section aria-labelledby="join-heading" className={CARD}>
      <h2 id="join-heading" className="text-base font-semibold">
        Join a group
      </h2>
      <form {...form.formProps} aria-label="Join a group" className="space-y-3">
        <TextField
          {...form.field('joinCode')}
          label="Join code"
          hint="Ask the group owner for it. Capitals do not matter."
          literal
          className="font-mono uppercase"
        />
        <FormError message={form.formError} />
        <BusyButton type="submit" busy={form.busy}>
          Join group
        </BusyButton>
      </form>
    </section>
  );
}

function CreateGroup({ onUncertain }: { onUncertain: () => Promise<void> }) {
  const router = useRouter();
  const [uncertain, setUncertain] = useState(false);
  const form = useCloudForm({
    schema: GroupCreate,
    initial: { name: '' },
    submit: async ({ name }) => {
      setUncertain(false);
      try {
        const { group } = await cloudApi.createGroup(name);
        router.push(groupPath(group.id));
      } catch (error) {
        // The answer may have been lost after the group was made.
        setUncertain(true);
        void onUncertain();
        throw error;
      }
    },
  });
  return (
    <section aria-labelledby="create-heading" className={CARD}>
      <h2 id="create-heading" className="text-base font-semibold">
        Create a group
      </h2>
      <form {...form.formProps} aria-label="Create a group" className="space-y-3">
        <TextField
          {...form.field('name')}
          label="Group name"
          hint="Members see this name. You get a code to share with them."
        />
        <FormError message={form.formError} />
        {uncertain && form.formError && (
          <p className="text-sm text-muted-foreground">
            Check your groups below before you try again.
          </p>
        )}
        <BusyButton type="submit" variant="secondary" busy={form.busy}>
          Create group
        </BusyButton>
      </form>
    </section>
  );
}
