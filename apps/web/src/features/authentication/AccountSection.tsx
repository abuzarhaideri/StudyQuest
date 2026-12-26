'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { LogOut, Trash2 } from 'lucide-react';
import { DisplayNamePatch, type Account } from '@studyquest/shared';
import { getDb } from '@/lib/db';
import { useCloudAction } from '@/lib/api/useCloudAction';
import { buttonClass } from '@/components/ui/buttonStyles';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { deleteEverythingLocal } from '@/features/settings/deleteLocalData';
import { SettingsSection } from '@/features/settings/SettingsSection';
import { submissionLog } from '@/features/sync/SyncProvider';
import { SyncStatusLine } from '@/features/sync/SyncStatusLine';
import { useAuth } from './AuthProvider';
import { BusyButton } from '@/components/ui/BusyButton';
import { Notice } from '@/components/ui/Notice';
import { withReturnPath } from './returnPath';
import { FormError, TextField } from './TextField';
import { useCloudForm } from './useCloudForm';

/** Account controls on the settings page. */
export function AccountSection() {
  const { state, recheck } = useAuth();
  const [farewell, setFarewell] = useState<string | null>(null);

  return (
    <SettingsSection id="account" title="Account">
      {/* Not `space-y`: the notice is there without being visible. */}
      <div className="flex flex-col gap-4">
        <Notice message={state.status === 'signed-in' ? null : farewell} />
        {state.status === 'signed-in' ? (
          <SignedIn
            key={state.account.id}
            account={state.account}
            onFarewell={setFarewell}
          />
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {state.status === 'signed-out' && state.expired
                ? 'Your session has expired. StudyQuest keeps working on this device without an account.'
                : 'You are using StudyQuest without an account. Everything is stored on this device.'}
            </p>
            {state.status === 'signed-out' && (
              <div className="flex flex-wrap gap-2">
                <Link
                  href={withReturnPath('/login', '/settings')}
                  className={buttonClass('secondary')}
                >
                  Sign in
                </Link>
                <Link
                  href={withReturnPath('/register', '/settings')}
                  className={buttonClass('secondary')}
                >
                  Create an account
                </Link>
              </div>
            )}
            {state.status === 'unknown' && (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  If you are signed in, your account shows up here once the server can be
                  reached.
                </p>
                <button
                  type="button"
                  onClick={() => void recheck()}
                  className={buttonClass('secondary')}
                >
                  Check again
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </SettingsSection>
  );
}

function SignedIn({
  account,
  onFarewell,
}: {
  account: Account;
  onFarewell: (message: string) => void;
}) {
  const { store } = useAuth();
  const signOut = useCloudAction();

  async function handleSignOut() {
    if (await signOut.run(store.logout)) {
      onFarewell('You are signed out. Everything on this device is still here.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <p className="break-words text-sm text-foreground">
          Signed in as <strong className="font-semibold">@{account.username}</strong>
        </p>
        <SyncStatusLine />
      </div>
      <DisplayNameForm account={account} />
      <div className="space-y-3 border-t border-border pt-5">
        <div className="flex flex-wrap gap-2">
          <BusyButton
            variant="secondary"
            busy={signOut.busy}
            onClick={() => void handleSignOut()}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </BusyButton>
          <DeleteAccount account={account} onFarewell={onFarewell} />
        </div>
        <FormError message={signOut.error} />
        <p className="text-sm text-muted-foreground">
          Signing out keeps everything on this device.
        </p>
      </div>
    </div>
  );
}

function DisplayNameForm({ account }: { account: Account }) {
  const { store } = useAuth();
  const [saved, setSaved] = useState<string | null>(null);
  const form = useCloudForm({
    schema: DisplayNamePatch,
    initial: { displayName: account.displayName },
    submit: async ({ displayName }) => {
      setSaved(null);
      await store.updateDisplayName(displayName);
      setSaved('Your display name is saved.');
    },
  });

  return (
    <form
      {...form.formProps}
      aria-label="Change display name"
      className="max-w-sm space-y-3"
    >
      <TextField
        {...form.field('displayName')}
        label="Display name"
        hint="Other users see it on leaderboards and in groups."
        autoComplete="nickname"
      />
      <FormError message={form.formError} />
      <BusyButton type="submit" variant="secondary" busy={form.busy}>
        Save name
      </BusyButton>
      <Notice message={saved} />
    </form>
  );
}

function DeleteAccount({
  account,
  onFarewell,
}: {
  account: Account;
  onFarewell: (message: string) => void;
}) {
  const { store } = useAuth();
  const [open, setOpen] = useState(false);
  const [purge, setPurge] = useState(false);
  const action = useCloudAction();
  const purgeId = useId();

  function openDialog() {
    action.clearError();
    setPurge(false);
    setOpen(true);
  }

  async function confirm() {
    if (!(await action.run(store.deleteAccount))) return;
    submissionLog.clear();
    if (!purge) {
      onFarewell('Your account is deleted. Your study data is still on this device.');
      return;
    }
    try {
      await deleteEverythingLocal(getDb());
      onFarewell('Your account and all study data on this device are deleted.');
    } catch {
      onFarewell(
        'Your account is deleted, but the data on this device could not be. Use "Delete data from this device" below.',
      );
    }
  }

  return (
    <>
      <button type="button" onClick={openDialog} className={buttonClass('warning')}>
        <Trash2 className="h-4 w-4" aria-hidden="true" />
        Delete account
      </button>
      <ConfirmDialog
        open={open}
        title={`Delete the account @${account.username}?`}
        message={
          <div className="space-y-3">
            <p>
              This permanently removes your account, scores, friends and the groups you
              own from the server. It cannot be undone.
            </p>
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                id={purgeId}
                checked={purge}
                onChange={(event) => setPurge(event.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card"
              />
              <label htmlFor={purgeId} className="text-foreground">
                Also delete all study data and settings on this device
              </label>
            </div>
            <p>
              {purge
                ? 'Your sessions, subjects, topics and exams are erased too.'
                : 'Your study data stays on this device.'}
            </p>
            <FormError message={action.error} />
          </div>
        }
        confirmLabel="Delete account"
        onConfirm={confirm}
        onCancel={() => setOpen(false)}
        dangerous
      />
    </>
  );
}
