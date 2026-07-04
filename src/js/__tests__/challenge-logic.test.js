import { describe, it, expect } from 'vitest';
import {
  evaluateReachX,
  evaluateChallenge,
  createChallengeState,
  recordAttempt,
  attemptsRemaining,
  isPlayable,
  ChallengeError,
} from '../challenge-logic.js';

describe('evaluateReachX', () => {
  it('wins within tolerance (exact)', () => {
    expect(evaluateReachX(600, 610, 30)).toEqual({
      won: true,
      distance: 10,
      direction: 'exact',
    });
  });
  it('detects short of target', () => {
    const r = evaluateReachX(500, 600, 30);
    expect(r.won).toBe(false);
    expect(r.direction).toBe('short');
  });
  it('detects overshoot', () => {
    const r = evaluateReachX(700, 600, 30);
    expect(r.won).toBe(false);
    expect(r.direction).toBe('over');
  });
  it('throws on negative tolerance', () => {
    expect(() => evaluateReachX(1, 1, -1)).toThrow(ChallengeError);
  });
});

describe('evaluateChallenge', () => {
  it('dispatches reach-x', () => {
    const r = evaluateChallenge('reach-x', { finalX: 605 }, { targetX: 600, tolerance: 30 });
    expect(r.won).toBe(true);
  });
  it('throws on unknown type', () => {
    expect(() => evaluateChallenge('mystery', {}, {})).toThrow(/Unknown challenge type/);
  });
});

describe('createChallengeState', () => {
  it('creates a fresh playing state', () => {
    expect(createChallengeState(5)).toEqual({
      attempts: 0,
      maxAttempts: 5,
      status: 'playing',
      history: [],
    });
  });
  it('throws when maxAttempts < 1', () => {
    expect(() => createChallengeState(0)).toThrow(ChallengeError);
  });
});

describe('recordAttempt', () => {
  it('marks won when the attempt wins', () => {
    const s = createChallengeState(3);
    const next = recordAttempt(s, { won: true, distance: 0, direction: 'exact' });
    expect(next.status).toBe('won');
    expect(next.attempts).toBe(1);
    expect(next.history).toHaveLength(1);
    // original state is untouched (immutability)
    expect(s.attempts).toBe(0);
  });

  it('stays playing while attempts remain', () => {
    const s = createChallengeState(3);
    const next = recordAttempt(s, { won: false, distance: 99, direction: 'short' });
    expect(next.status).toBe('playing');
    expect(attemptsRemaining(next)).toBe(2);
  });

  it('marks lost when the final attempt fails', () => {
    let s = createChallengeState(2);
    s = recordAttempt(s, { won: false, distance: 99, direction: 'over' });
    s = recordAttempt(s, { won: false, distance: 99, direction: 'over' });
    expect(s.status).toBe('lost');
    expect(attemptsRemaining(s)).toBe(0);
    expect(isPlayable(s)).toBe(false);
  });

  it('rejects attempts after the game is over', () => {
    let s = createChallengeState(1);
    s = recordAttempt(s, { won: true });
    expect(() => recordAttempt(s, { won: false })).toThrow(/already over/);
  });
});

describe('isPlayable', () => {
  it('true while playing, false otherwise', () => {
    expect(isPlayable(createChallengeState(1))).toBe(true);
  });
});
