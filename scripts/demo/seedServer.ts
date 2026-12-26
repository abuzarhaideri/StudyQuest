/**
 * Empties the local database of the demo and fills it through the API's own services, so that passwords,
 * XP and streaks are what the real server would have stored.
 */
import type { D1Database } from '@cloudflare/workers-types/experimental';
import {
  addDays,
  dayStartUtcMs,
  localDayOf,
  type DailySummary,
} from '@studyquest/shared';
import { computePasswordKey } from '@/lib/api/passwordKey';
import { computeSyncEntries } from '@/lib/calculations/syncSummary';
import { register } from '../../apps/api/src/services/authService.ts';
import { acceptRequest, sendRequest } from '../../apps/api/src/services/friendService.ts';
import { createGroup, joinGroup } from '../../apps/api/src/services/groupService.ts';
import { submitSummary } from '../../apps/api/src/services/summaryService.ts';
import { execute } from '../../apps/api/src/utils/sql.ts';
import { GROUP_NAME, PEOPLE, summariesOf } from './people';
import { createPersona, HISTORY_DAYS, PERSONA } from './persona';

export interface DemoSeed {
  db: D1Database;
  passwordSecret: string;
  nowMs: number;
  tz: string;
}

export async function resetServer({ db, passwordSecret, nowMs, tz }: DemoSeed) {
  // Everything else belongs to an account and goes with it.
  await execute(db, 'DELETE FROM users', []);

  const joinedAt = (daysAgo: number) =>
    dayStartUtcMs(addDays(localDayOf(nowMs, tz), -daysAgo), tz);
  const createAccount = async (
    { username, displayName }: { username: string; displayName: string },
    password: string,
    daysAgo: number,
  ) => {
    const passwordKey = computePasswordKey(username, password);
    const input = { username, displayName, passwordKey };
    return (await register(db, passwordSecret, input, joinedAt(daysAgo))).user;
  };

  const riya = await createAccount(PERSONA, PERSONA.password, HISTORY_DAYS);
  const { sessions } = createPersona(nowMs, tz);
  await storeSummaries(db, riya.id, computeSyncEntries(sessions), nowMs);
  const { group } = await createGroup(db, riya.id, GROUP_NAME, joinedAt(80));

  for (const person of PEOPLE) {
    // Nobody signs in as them.
    const account = await createAccount(person, crypto.randomUUID(), person.days);
    await storeSummaries(db, account.id, summariesOf(person, nowMs, tz), nowMs);
    if (person.relation !== 'stranger') {
      await sendRequest(db, account, riya.username, joinedAt(1));
    }
    if (person.relation === 'friend') {
      await acceptRequest(db, riya.id, person.username);
    }
    if (person.inGroup && group.joinCode) {
      await joinGroup(db, account.id, group.joinCode, joinedAt(30));
    }
  }
}

/**
 * The last day goes through the API's own code, which works out XP and streak from the
 * whole history. The days before are only stored: one submission each would take minutes.
 */
async function storeSummaries(
  db: D1Database,
  userId: string,
  summaries: readonly DailySummary[],
  nowMs: number,
): Promise<void> {
  const last = summaries.at(-1);
  if (!last) return;
  await execute(
    db,
    `INSERT INTO daily_summaries (id, user_id, day, tz, minutes, submitted_at)
     SELECT lower(hex(randomblob(16))), ?, value ->> 'day', value ->> 'tz',
            value ->> 'minutes', ?
     FROM json_each(?)`,
    [userId, new Date(nowMs).toISOString(), JSON.stringify(summaries.slice(0, -1))],
  );
  await submitSummary(db, userId, last, nowMs);
}
