'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { GroupCreate, GroupJoin } from '@studyquest/shared';
import { cloudApi } from '@/lib/api';
import { useCloudQuery } from '@/lib/api/useCloudQuery';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { BusyButton } from '@/components/ui/BusyButton';
import { CloudData } from '@/features/authentication/CloudData';
import { CloudGate } from '@/features/authentication/CloudGate';
import { FormError, TextField } from '@/features/authentication/TextField';
import { useCloudForm } from '@/features/authentication/useCloudForm';

export function groupPath(id: string): string {
  return `/groups/detail?id=${encodeURIComponent(id)}`;
}

export function GroupsView() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Groups"
        description="Members of a group see each other's display name, username, XP, streak and hours this month, nothing else."
      />
      <CloudGate purpose="create or join groups">{() => <Groups />}</CloudGate>
    </div>
  );
}

function Groups() {
  const query = useCloudQuery(cloudApi.groups);
  return (
    <div className="space-y-5">
      <div className="grid gap-5 md:grid-cols-2">
        <JoinGroup />
        <CreateGroup onUncertain={query.reload} />
      </div>
      <CloudData query={query} loadingLabel="Loading your groups">
        {({ groups }) => (
          <Card id="my-groups" title="Your groups" flush>
            {groups.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-muted-foreground">
                No groups yet. Join one with a code from a friend, or create your own and
                share its code.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {groups.map((group) => (
                  <li key={group.id}>
                    <Link
                      href={groupPath(group.id)}
                      className="flex min-h-14 items-center justify-between gap-3 rounded-lg px-5 py-3 hover:bg-background/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                    >
                      <span className="min-w-0 break-words">
                        <span className="font-medium">{group.name}</span>
                        <span className="block text-sm text-muted-foreground">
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
            )}
          </Card>
        )}
      </CloudData>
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
    <Card id="join" title="Join a group">
      <form {...form.formProps} aria-label="Join a group" className="space-y-4">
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
    </Card>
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
    <Card id="create" title="Create a group">
      <form {...form.formProps} aria-label="Create a group" className="space-y-4">
        <TextField
          {...form.field('name')}
          label="Group name"
          hint="Members see it. You get a code to share."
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
    </Card>
  );
}
