// ============================================================
// CHALLENGE-LOGIC — pure rules for the mini-games.
// Judges outcomes and tracks attempt state. No DOM, no physics
// engine — it receives the final position the simulation produced
// and decides win/lose. 100% unit-tested.
// ============================================================

export class ChallengeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ChallengeError';
  }
}

/**
 * Judge a "reach-x" attempt: did the body come to rest within tolerance
 * of the target x?
 * @returns {{ won: boolean, distance: number, direction: 'short'|'over'|'exact' }}
 */
export function evaluateReachX(finalX, targetX, tolerance) {
  if (tolerance < 0) throw new ChallengeError('Tolerance must be non-negative.');
  const delta = finalX - targetX;
  const distance = Math.abs(delta);
  const won = distance <= tolerance;
  let direction;
  if (delta < -tolerance) direction = 'short';
  else if (delta > tolerance) direction = 'over';
  else direction = 'exact';
  return { won, distance, direction };
}

/** Dispatch to the right evaluator by challenge type. */
export function evaluateChallenge(type, result, setup) {
  if (type === 'reach-x') {
    return evaluateReachX(result.finalX, setup.targetX, setup.tolerance);
  }
  throw new ChallengeError(`Unknown challenge type "${type}".`);
}

/** Fresh attempt-tracking state for a challenge. */
export function createChallengeState(maxAttempts) {
  if (maxAttempts < 1) throw new ChallengeError('maxAttempts must be at least 1.');
  return {
    attempts: 0,
    maxAttempts,
    status: 'playing', // 'playing' | 'won' | 'lost'
    history: [],
  };
}

/**
 * Fold a judged attempt into the state, returning a NEW state.
 * Once 'won' or 'lost', further attempts are rejected.
 */
export function recordAttempt(state, evaluation) {
  if (state.status !== 'playing') {
    throw new ChallengeError('Challenge is already over.');
  }
  const attempts = state.attempts + 1;
  const history = [...state.history, evaluation];
  let status = 'playing';
  if (evaluation.won) {
    status = 'won';
  } else if (attempts >= state.maxAttempts) {
    status = 'lost';
  }
  return { ...state, attempts, history, status };
}

/** Attempts still available. */
export function attemptsRemaining(state) {
  return Math.max(0, state.maxAttempts - state.attempts);
}

/** Is the challenge still in progress? */
export function isPlayable(state) {
  return state.status === 'playing';
}
