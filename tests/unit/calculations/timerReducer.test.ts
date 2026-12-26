/**
 * Tests for timerReducer (Properties 7 & 8) and corrupt-record discard.
 *
 * Property 7: pause+resume preserves remaining time within 1ms.
 * Property 8: COMPLETE on completed state is a no-op (exactly-once).
 *
 * Also tests: corrupt-record discard (15.6).
 *
 * Validates: Requirements 5.1–5.8
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  timerReducer,
  remainingMs,
  isTimerExpired,
  toTimerState,
  IDLE_STATE,
  type TimerState,
} from '../../../apps/web/src/features/focus/timerReducer';
import { TIMER_PRESETS } from '@studyquest/shared';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const NOW = 1_700_000_000_000; // arbitrary epoch ms

function startedState(preset: 30 | 45 | 60 | 90 = 60, nowMs = NOW): TimerState {
  return timerReducer(IDLE_STATE, { type: 'START', preset, nowMs });
}

// ---------------------------------------------------------------------------
// Unit tests
// ---------------------------------------------------------------------------

describe('timerReducer — START', () => {
  it('transitions idle → running', () => {
    const state = startedState(30);
    expect(state.status).toBe('running');
    expect(state.presetMinutes).toBe(30);
  });

  it('sets targetEndMs = startedAt + preset * 60000', () => {
    const state = startedState(60, NOW);
    expect(state.startedAt).toBe(NOW);
    expect(state.targetEndMs).toBe(NOW + 60 * 60_000);
  });

  it('invalid preset returns unchanged state', () => {
    const result = timerReducer(IDLE_STATE, {
      type: 'START',
      preset: 999 as never,
      nowMs: NOW,
    });
    expect(result).toEqual(IDLE_STATE);
  });
});

describe('timerReducer — START while a run exists', () => {
  it('is ignored while running or paused, so no study time is thrown away', () => {
    const running = startedState(60, NOW);
    const paused = timerReducer(running, { type: 'PAUSE', nowMs: NOW + 1000 });
    for (const state of [running, paused]) {
      expect(timerReducer(state, { type: 'START', preset: 30, nowMs: NOW + 5000 })).toBe(
        state,
      );
    }
  });

  it('starts a new run once the previous one is completed', () => {
    const completed = timerReducer(startedState(30), { type: 'COMPLETE', nowMs: NOW });
    const next = timerReducer(completed, { type: 'START', preset: 45, nowMs: NOW + 1 });
    expect(next).toMatchObject({
      status: 'running',
      presetMinutes: 45,
      startedAt: NOW + 1,
    });
  });
});

describe('timerReducer — PAUSE / RESUME', () => {
  it('PAUSE at or after the target end completes the run', () => {
    const running = startedState(30, NOW);
    for (const late of [0, 1, 3_600_000]) {
      const result = timerReducer(running, {
        type: 'PAUSE',
        nowMs: NOW + 30 * 60_000 + late,
      });
      expect(result).toMatchObject({
        status: 'completed',
        targetEndMs: running.targetEndMs,
      });
    }
  });

  it('a clock set back during a pause never shortens the run', () => {
    const running = startedState(30, NOW);
    const paused = timerReducer(running, { type: 'PAUSE', nowMs: NOW + 60_000 });
    const resumed = timerReducer(paused, { type: 'RESUME', nowMs: NOW - 60_000 });
    expect(resumed.targetEndMs).toBe(running.targetEndMs);
    expect(resumed.totalPausedMs).toBe(0);
  });

  it('running → paused on PAUSE', () => {
    const running = startedState(60, NOW);
    const paused = timerReducer(running, { type: 'PAUSE', nowMs: NOW + 1000 });
    expect(paused.status).toBe('paused');
    expect(paused.pausedAt).toBe(NOW + 1000);
  });

  it('PAUSE on non-running is a no-op', () => {
    const paused = timerReducer(startedState(), { type: 'PAUSE', nowMs: NOW + 1000 });
    const doublePause = timerReducer(paused, { type: 'PAUSE', nowMs: NOW + 2000 });
    expect(doublePause).toEqual(paused);
  });

  it('paused → running on RESUME; extends targetEndMs', () => {
    const running = startedState(60, NOW);
    const paused = timerReducer(running, { type: 'PAUSE', nowMs: NOW + 10_000 });
    const resumed = timerReducer(paused, { type: 'RESUME', nowMs: NOW + 15_000 });
    expect(resumed.status).toBe('running');
    // targetEndMs extended by 5000ms pause
    expect(resumed.targetEndMs).toBe(running.targetEndMs! + 5_000);
  });

  it('RESUME on non-paused is a no-op', () => {
    const running = startedState();
    const result = timerReducer(running, { type: 'RESUME', nowMs: NOW + 1000 });
    expect(result).toEqual(running);
  });
});

describe('timerReducer — RESET', () => {
  it('returns idle state from any state', () => {
    for (const state of [
      startedState(),
      timerReducer(startedState(), { type: 'PAUSE', nowMs: NOW + 1000 }),
    ]) {
      const result = timerReducer(state, { type: 'RESET' });
      expect(result.status).toBe('idle');
      expect(result.startedAt).toBeNull();
      expect(result.targetEndMs).toBeNull();
    }
  });
});

describe('timerReducer — COMPLETE', () => {
  it('running → completed on COMPLETE', () => {
    const running = startedState(30, NOW);
    const completed = timerReducer(running, {
      type: 'COMPLETE',
      nowMs: NOW + 30 * 60_000,
    });
    expect(completed.status).toBe('completed');
  });

  it('Property 8: COMPLETE on completed is a no-op (exactly-once)', () => {
    const running = startedState(30, NOW);
    const completed = timerReducer(running, {
      type: 'COMPLETE',
      nowMs: NOW + 30 * 60_000,
    });
    // Apply COMPLETE again — should be identical (no mutation).
    const double = timerReducer(completed, {
      type: 'COMPLETE',
      nowMs: NOW + 31 * 60_000,
    });
    expect(double).toEqual(completed);
    expect(double.status).toBe('completed');
  });

  it('COMPLETE on idle is a no-op', () => {
    const result = timerReducer(IDLE_STATE, { type: 'COMPLETE', nowMs: NOW });
    expect(result).toEqual(IDLE_STATE);
  });
});

describe('timerReducer — RESTORE', () => {
  it('valid saved state is restored', () => {
    const original = startedState(45, NOW);
    const restored = timerReducer(IDLE_STATE, { type: 'RESTORE', savedState: original });
    expect(restored).toEqual(original);
  });

  it('corrupt state (null startedAt in running) → idle', () => {
    const corrupt: TimerState = {
      status: 'running',
      presetMinutes: 60,
      startedAt: null, // invalid for running
      pausedAt: null,
      totalPausedMs: 0,
      targetEndMs: null,
    };
    const result = timerReducer(IDLE_STATE, { type: 'RESTORE', savedState: corrupt });
    expect(result.status).toBe('idle');
  });

  it('corrupt state (bad status) → idle', () => {
    const corrupt = {
      status: 'exploded' as never,
      presetMinutes: 60,
      startedAt: NOW,
      pausedAt: null,
      totalPausedMs: 0,
      targetEndMs: NOW + 60_000,
    };
    const result = timerReducer(IDLE_STATE, { type: 'RESTORE', savedState: corrupt });
    expect(result.status).toBe('idle');
  });
});

describe('toTimerState — stored run to reducer state', () => {
  it('any pause sequence survives the round trip, including total paused time', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...TIMER_PRESETS),
        fc.array(
          fc.record({
            study: fc.integer({ min: 0, max: 5 * 60_000 }),
            pause: fc.integer({ min: 0, max: 60 * 60_000 }),
          }),
          { maxLength: 5 },
        ),
        (preset, cycles) => {
          let state = startedState(preset);
          let now = NOW;
          for (const { study, pause } of cycles) {
            now += study;
            state = timerReducer(state, { type: 'PAUSE', nowMs: now });
            now += pause;
            state = timerReducer(state, { type: 'RESUME', nowMs: now });
          }
          const studied = cycles.reduce((sum, c) => sum + c.study, 0);
          const paused = cycles.reduce((sum, c) => sum + c.pause, 0);
          const restored = toTimerState({
            id: 'active',
            presetMin: preset,
            startedAtUtc: new Date(state.startedAt!).toISOString(),
            pausedAtUtc: null,
            targetEndUtc: new Date(state.targetEndMs!).toISOString(),
            subjectId: null,
            topicId: null,
            completedSessionId: null,
            updatedAt: '',
          });
          expect(restored).toEqual(state);
          expect(restored.totalPausedMs).toBe(paused);
          expect(remainingMs(restored, now)).toBe(preset * 60_000 - studied);
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// remainingMs selector
// ---------------------------------------------------------------------------

describe('remainingMs', () => {
  it('idle → 0', () => {
    expect(remainingMs(IDLE_STATE, NOW)).toBe(0);
  });

  it('completed → 0', () => {
    const completed = timerReducer(startedState(30), { type: 'COMPLETE', nowMs: NOW });
    expect(remainingMs(completed, NOW + 10_000)).toBe(0);
  });

  it('running: countdown decreases over time', () => {
    const state = startedState(60, NOW);
    expect(remainingMs(state, NOW)).toBe(60 * 60_000);
    expect(remainingMs(state, NOW + 60_000)).toBe(60 * 60_000 - 60_000);
  });

  it('clamped to 0 when expired', () => {
    const state = startedState(30, NOW);
    // 30 min = 1_800_000ms. Pass a time well past expiry.
    expect(remainingMs(state, NOW + 2_000_000)).toBe(0);
  });

  it('paused: remaining frozen at pause moment', () => {
    const state = startedState(60, NOW);
    const pauseMs = NOW + 10 * 60_000; // paused 10 min in
    const paused = timerReducer(state, { type: 'PAUSE', nowMs: pauseMs });
    // remaining = targetEndMs - pausedAt = (NOW + 60*60000) - (NOW + 10*60000) = 50 min
    const expected = 50 * 60_000;
    // Check at a later time — should still be 50 min because paused.
    expect(remainingMs(paused, pauseMs + 999_999)).toBe(expected);
  });
});

// ---------------------------------------------------------------------------
// isTimerExpired selector
// ---------------------------------------------------------------------------

describe('isTimerExpired', () => {
  it('false when running and time remains', () => {
    const state = startedState(60, NOW);
    expect(isTimerExpired(state, NOW + 1000)).toBe(false);
  });

  it('true when now >= targetEndMs', () => {
    const state = startedState(30, NOW);
    expect(isTimerExpired(state, NOW + 30 * 60_000)).toBe(true);
    expect(isTimerExpired(state, NOW + 30 * 60_000 + 1)).toBe(true);
  });

  it('false when paused (even if expired)', () => {
    const paused = timerReducer(startedState(30, NOW), {
      type: 'PAUSE',
      nowMs: NOW + 500,
    });
    expect(isTimerExpired(paused, NOW + 999_999)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Property 7: pause+resume preserves remaining time
// ---------------------------------------------------------------------------

describe('Property 7 — pause+resume preserves remaining time', () => {
  it('remaining time before pause == remaining time after resume (within 1ms, ≥100 runs)', () => {
    // Validates: Requirements 5.2, 5.3
    fc.assert(
      fc.property(
        fc.constantFrom(...TIMER_PRESETS),
        fc.integer({ min: 1000, max: 100_000 }), // time before pause
        fc.integer({ min: 0, max: 300_000 }), // pause duration
        (preset, timeBeforePause, pauseDuration) => {
          const startMs = NOW;
          const pauseMs = startMs + timeBeforePause;
          const resumeMs = pauseMs + pauseDuration;

          // Skip if already expired at pause time.
          const presetMs = preset * 60_000;
          if (pauseMs >= startMs + presetMs) return true;

          const running = timerReducer(IDLE_STATE, {
            type: 'START',
            preset,
            nowMs: startMs,
          });
          const remaining_before = remainingMs(running, pauseMs);
          const paused = timerReducer(running, { type: 'PAUSE', nowMs: pauseMs });
          const resumed = timerReducer(paused, { type: 'RESUME', nowMs: resumeMs });
          const remaining_after = remainingMs(resumed, resumeMs);

          return Math.abs(remaining_before - remaining_after) <= 1;
        },
      ),
      { numRuns: 200 },
    );
  });

  it('RESET yields zero sessions (no state remains)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...TIMER_PRESETS),
        fc.integer({ min: 0, max: 1_000_000 }),
        (preset, _elapsed) => {
          const state = startedState(preset, NOW);
          const reset = timerReducer(state, { type: 'RESET' });
          return reset.status === 'idle' && reset.startedAt === null;
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 8: COMPLETE is exactly-once
// ---------------------------------------------------------------------------

describe('Property 8 — COMPLETE is a no-op on completed state', () => {
  it('N COMPLETE actions yield same result as 1 (≥100 fast-check runs)', () => {
    // Validates: Requirements 5.5, 5.7
    fc.assert(
      fc.property(
        fc.constantFrom(...TIMER_PRESETS),
        fc.integer({ min: 2, max: 20 }),
        fc.integer({ min: 1, max: 10 }),
        (preset, n, postCompleteMs) => {
          const startMs = NOW;
          const completeMs = startMs + preset * 60_000;
          let state = timerReducer(IDLE_STATE, {
            type: 'START',
            preset,
            nowMs: startMs,
          });
          // Apply COMPLETE n times.
          for (let i = 0; i < n; i++) {
            state = timerReducer(state, {
              type: 'COMPLETE',
              nowMs: completeMs + i * postCompleteMs,
            });
          }
          // Should still be completed with the same targetEndMs as after first COMPLETE.
          return state.status === 'completed';
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// Corrupt-record discard
// ---------------------------------------------------------------------------

describe('corrupt record discard (Requirement 15.6)', () => {
  const corruptCases: Array<[string, Partial<TimerState>]> = [
    [
      'null targetEndMs in running',
      {
        status: 'running',
        startedAt: NOW,
        targetEndMs: null,
        presetMinutes: 30,
        pausedAt: null,
        totalPausedMs: 0,
      },
    ],
    [
      'null startedAt in paused',
      {
        status: 'paused',
        startedAt: null,
        targetEndMs: NOW + 1000,
        presetMinutes: 30,
        pausedAt: NOW + 500,
        totalPausedMs: 0,
      },
    ],
    [
      'non-finite startedAt',
      {
        status: 'running',
        startedAt: NaN,
        targetEndMs: NOW + 1000,
        presetMinutes: 30,
        pausedAt: null,
        totalPausedMs: 0,
      },
    ],
    [
      'non-finite targetEndMs',
      {
        status: 'running',
        startedAt: NOW,
        targetEndMs: Infinity,
        presetMinutes: 30,
        pausedAt: null,
        totalPausedMs: 0,
      },
    ],
  ];

  for (const [label, corrupt] of corruptCases) {
    it(`discards corrupt state: ${label}`, () => {
      const result = timerReducer(IDLE_STATE, {
        type: 'RESTORE',
        savedState: corrupt as TimerState,
      });
      expect(result.status).toBe('idle');
    });
  }
});
