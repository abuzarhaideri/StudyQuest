/**
 * Property 10 — Checkpoint toggle independence (Requirements 4.5, 4.6).
 *
 * Property: for any topic with any initial checkpoint state, toggling
 * checkpoint K and re-reading the record — only checkpoint K changes;
 * all others are identical to their state before the toggle.
 *
 * Uses fast-check with ≥100 runs and fake-indexeddb (no browser needed).
 *
 * **Validates: Requirements 4.5, 4.6**
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import type { StudyQuestDatabase } from '../../apps/web/src/lib/db/db';
import {
  addSubject,
  addTopic,
  toggleCheckpoint,
  updateTopic,
} from '../../apps/web/src/lib/db/index';
import {
  CHECKPOINT_KEYS,
  type CheckpointKey,
  type Checkpoints,
} from '../../apps/web/src/lib/db/schema';
import { createTestDb } from './helpers/testDb';

let db: StudyQuestDatabase;

beforeEach(() => {
  db = createTestDb();
});

afterEach(async () => {
  await db.delete();
});

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/** All valid checkpoint states (2^4 = 16 possibilities). */
const checkpointsArb = fc.record<Checkpoints>({
  earlyBird: fc.boolean(),
  intermediate: fc.boolean(),
  revisionDone: fc.boolean(),
  pro: fc.boolean(),
});

/** One of the four valid checkpoint keys. */
const checkpointKeyArb = fc.constantFrom<CheckpointKey>(
  'earlyBird',
  'intermediate',
  'revisionDone',
  'pro',
);

// ---------------------------------------------------------------------------
// Property test
// ---------------------------------------------------------------------------

describe('Checkpoint independence property (Property 10)', () => {
  it(
    'toggling checkpoint K changes only K, all others unchanged — ≥100 runs',
    async () => {
      // Create one shared subject to hold all topics for this run.
      const subject = await addSubject(db, { name: 'PropTestSubject', color: null });

      let runIndex = 0;

      await fc.assert(
        fc.asyncProperty(
          checkpointsArb,
          checkpointKeyArb,
          async (initialCheckpoints, key) => {
            runIndex += 1;

            // Create a fresh topic with arbitrary initial checkpoint state.
            const topic = await addTopic(db, {
              subjectId: subject.id,
              name: `Topic-${runIndex}`,
            });

            // Set the topic's checkpoints to the arbitrary initial state.
            await updateTopic(db, topic.id, { checkpoints: initialCheckpoints });

            // Record the state before toggle.
            const before = { ...initialCheckpoints };

            // Perform the toggle.
            const after = await toggleCheckpoint(db, topic.id, key);

            // ── Invariant 1: The targeted key is flipped.
            expect(after.checkpoints[key]).toBe(!before[key]);

            // ── Invariant 2: All other keys are unchanged.
            const otherKeys = CHECKPOINT_KEYS.filter((k) => k !== key);
            for (const otherKey of otherKeys) {
              expect(
                after.checkpoints[otherKey],
                `Key "${otherKey}" changed when only "${key}" was toggled`,
              ).toBe(before[otherKey]);
            }
          },
        ),
        { numRuns: 100 },
      );
    },
    30_000, // generous timeout for 100 async runs
  );

  it('toggling the same key twice returns to original state', async () => {
    const subject = await addSubject(db, { name: 'DoubleToggleSubject', color: null });

    await fc.assert(
      fc.asyncProperty(
        checkpointsArb,
        checkpointKeyArb,
        async (initialCheckpoints, key) => {
          const topic = await addTopic(db, {
            subjectId: subject.id,
            name: `DT-${Math.random()}`,
          });
          await updateTopic(db, topic.id, { checkpoints: initialCheckpoints });

          const afterFirst = await toggleCheckpoint(db, topic.id, key);
          const afterSecond = await toggleCheckpoint(db, topic.id, key);

          // After toggling twice, every key must equal the initial value.
          for (const k of CHECKPOINT_KEYS) {
            expect(afterSecond.checkpoints[k]).toBe(initialCheckpoints[k]);
          }

          // Intermediate state: the key was actually flipped.
          expect(afterFirst.checkpoints[key]).toBe(!initialCheckpoints[key]);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Example-based unit tests
// ---------------------------------------------------------------------------

describe('Checkpoint toggle examples', () => {
  it('toggling earlyBird does not change other flags', async () => {
    const subject = await addSubject(db, { name: 'ExampleSubject', color: null });
    const topic = await addTopic(db, { subjectId: subject.id, name: 'T1' });
    await updateTopic(db, topic.id, {
      checkpoints: {
        earlyBird: false,
        intermediate: true,
        revisionDone: false,
        pro: true,
      },
    });

    const result = await toggleCheckpoint(db, topic.id, 'earlyBird');
    expect(result.checkpoints.earlyBird).toBe(true);
    expect(result.checkpoints.intermediate).toBe(true); // unchanged
    expect(result.checkpoints.revisionDone).toBe(false); // unchanged
    expect(result.checkpoints.pro).toBe(true); // unchanged
  });

  it('toggling pro does not change other flags', async () => {
    const subject = await addSubject(db, { name: 'ExampleSubject2', color: null });
    const topic = await addTopic(db, { subjectId: subject.id, name: 'T2' });
    await updateTopic(db, topic.id, {
      checkpoints: {
        earlyBird: true,
        intermediate: true,
        revisionDone: true,
        pro: true,
      },
    });

    const result = await toggleCheckpoint(db, topic.id, 'pro');
    expect(result.checkpoints.pro).toBe(false);
    expect(result.checkpoints.earlyBird).toBe(true);
    expect(result.checkpoints.intermediate).toBe(true);
    expect(result.checkpoints.revisionDone).toBe(true);
  });

  it('sets a given value, whatever another tab stored meanwhile', async () => {
    const subject = await addSubject(db, { name: 'TwoTabs', color: null });
    const topic = await addTopic(db, { subjectId: subject.id, name: 'T4' });
    for (const done of [true, true, false, false]) {
      const result = await toggleCheckpoint(db, topic.id, 'pro', done);
      expect(result.checkpoints).toEqual({ ...topic.checkpoints, pro: done });
    }
  });

  it('all four checkpoints can be toggled independently in sequence', async () => {
    const subject = await addSubject(db, { name: 'SequenceSubject', color: null });
    const topic = await addTopic(db, { subjectId: subject.id, name: 'T3' });

    for (const key of CHECKPOINT_KEYS) {
      const before = await db.topics.get(topic.id);
      const result = await toggleCheckpoint(db, topic.id, key);
      expect(result.checkpoints[key]).toBe(!before!.checkpoints[key]);
      // All others unchanged
      for (const other of CHECKPOINT_KEYS.filter((k) => k !== key)) {
        expect(result.checkpoints[other]).toBe(before!.checkpoints[other]);
      }
    }
  });
});
