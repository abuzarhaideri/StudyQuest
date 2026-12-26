'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  LoginForm as LoginSchema,
  RegisterForm as RegisterSchema,
} from '@studyquest/shared';
import { useOnline } from '@/hooks/useOnline';
import { CARD } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { TEXT_LINK } from '@/components/ui/buttonStyles';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { useAuth } from './AuthProvider';
import { BusyButton } from '@/components/ui/BusyButton';
import { NotConfigured } from './CloudGate';
import { safeReturnPath, withReturnPath } from './returnPath';
import { SharedDataNote } from './SharedDataNote';
import { FormError, TextField } from './TextField';
import { useCloudForm } from './useCloudForm';

export function LoginView() {
  return (
    <AccountPage
      title="Sign in"
      intro="An account adds leaderboards, friends and groups. The rest of StudyQuest works without one."
    >
      {(next) => (
        <>
          <LoginForm />
          <p className="text-sm text-muted-foreground">
            No account yet?{' '}
            <Link href={withReturnPath('/register', next)} className={TEXT_LINK}>
              Create one
            </Link>
          </p>
        </>
      )}
    </AccountPage>
  );
}

export function RegisterView() {
  return (
    <AccountPage
      title="Create an account"
      intro="Only needed for leaderboards, friends and groups. No email address is asked for."
    >
      {(next) => (
        <>
          <RegisterForm />
          <p className="text-sm text-muted-foreground">
            Already have an account?{' '}
            <Link href={withReturnPath('/login', next)} className={TEXT_LINK}>
              Sign in
            </Link>
          </p>
        </>
      )}
    </AccountPage>
  );
}

function AccountPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: (next: string) => React.ReactNode;
}) {
  const { status } = useAuth().state;
  const router = useRouter();
  const next = safeReturnPath(useSearchParams().get('next'));

  // Also covers a visitor who is signed in already, or signs in from another tab.
  useEffect(() => {
    if (status === 'signed-in') router.replace(next);
  }, [status, next, router]);

  return (
    <div className="space-y-6">
      <PageHeader title={title} description={intro} />
      {status === 'not-configured' ? (
        <NotConfigured />
      ) : status === 'loading' || status === 'signed-in' ? (
        <LoadingSkeleton label="Checking your account" />
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <div className="space-y-5">
            <OfflineHint />
            {children(next)}
          </div>
          <SharedDataNote />
        </div>
      )}
    </div>
  );
}

function OfflineHint() {
  if (useOnline()) return null;
  return (
    <p className="rounded-lg bg-muted p-3 text-sm text-foreground">
      You&apos;re offline. Connect to the internet to continue.
    </p>
  );
}

function LoginForm() {
  const { store } = useAuth();
  const form = useCloudForm({
    schema: LoginSchema,
    initial: { username: '', password: '' },
    submit: store.login,
  });
  return (
    <form {...form.formProps} aria-label="Sign in" className={`space-y-4 p-5 ${CARD}`}>
      <TextField
        {...form.field('username')}
        label="Username"
        autoComplete="username"
        literal
      />
      <TextField
        {...form.field('password')}
        label="Password"
        type="password"
        autoComplete="current-password"
      />
      <FormError message={form.formError} />
      <BusyButton type="submit" busy={form.busy} className="w-full">
        Sign in
      </BusyButton>
    </form>
  );
}

function RegisterForm() {
  const { store } = useAuth();
  const form = useCloudForm({
    schema: RegisterSchema,
    initial: { username: '', displayName: '', password: '' },
    submit: store.register,
    codeFields: { USERNAME_TAKEN: 'username' },
  });
  return (
    <form
      {...form.formProps}
      aria-label="Create an account"
      className={`space-y-4 p-5 ${CARD}`}
    >
      <TextField
        {...form.field('username')}
        label="Username"
        hint="3 to 30 lowercase letters, digits or underscores. Others use it to find you, and it cannot be changed."
        autoComplete="username"
        literal
      />
      <TextField
        {...form.field('displayName')}
        label="Display name"
        hint="Shown on leaderboards. It does not have to be your real name."
        autoComplete="nickname"
      />
      <TextField
        {...form.field('password')}
        label="Password"
        hint="At least 10 characters. It cannot be reset if you forget it."
        type="password"
        autoComplete="new-password"
      />
      <FormError message={form.formError} />
      <BusyButton type="submit" busy={form.busy} className="w-full">
        Create account
      </BusyButton>
    </form>
  );
}
