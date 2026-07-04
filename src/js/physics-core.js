// ============================================================
// PHYSICS-CORE — pure mechanics & geometry.
// No Matter.js, no DOM. These functions are the physics truth
// that both the simulation (physics.js) and the challenge
// judge (challenge-logic.js) rely on. 100% unit-tested.
// ============================================================

export class PhysicsError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PhysicsError';
  }
}

/** Constrain v to [min, max]. */
export function clamp(v, min, max) {
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

/** Newton's 2nd law solved for acceleration: a = F / m. */
export function accelerationFromForce(force, mass) {
  if (mass <= 0) throw new PhysicsError('Mass must be positive.');
  return force / mass;
}

/** Newton's 2nd law solved for force: F = m * a. */
export function forceFromAcceleration(mass, acceleration) {
  return mass * acceleration;
}

/** Impulse (J = m·Δv) solved for the velocity change it produces: Δv = J / m. */
export function impulseToVelocity(impulse, mass) {
  if (mass <= 0) throw new PhysicsError('Mass must be positive.');
  return impulse / mass;
}

/**
 * Newton's 3rd law: one shared force magnitude, two bodies.
 * Equal and opposite force → accelerations scaled by each mass.
 * Returns { aA, aB } where aA is +force/massA and aB is -force/massB.
 */
export function reactionAccelerations(force, massA, massB) {
  return {
    aA: accelerationFromForce(force, massA),
    aB: -accelerationFromForce(force, massB),
  };
}

/** Deceleration from kinetic friction: a = μ · g (never negative). */
export function frictionDeceleration(frictionCoeff, gravity) {
  const d = frictionCoeff * gravity;
  return d < 0 ? 0 : d;
}

/**
 * Distance a body slides before friction brings it to rest.
 * v² = v0² − 2·a·d  ⇒  d = v0² / (2a). Zero deceleration ⇒ never stops.
 */
export function slideStopDistance(v0, deceleration) {
  if (deceleration <= 0) return Infinity;
  return (v0 * v0) / (2 * deceleration);
}

/** Predicted resting x-position of a sliding body. */
export function predictStopX(startX, v0, deceleration) {
  return startX + slideStopDistance(v0, deceleration);
}

/** Magnitude of a 2D vector. */
export function vectorMagnitude(x, y) {
  return Math.sqrt(x * x + y * y);
}

/** Scale a {x,y} vector by k. */
export function scaleVector(v, k) {
  return { x: v.x * k, y: v.y * k };
}

/** Convert metres to canvas pixels. */
export function metresToPixels(metres, pixelsPerMetre) {
  return metres * pixelsPerMetre;
}

/** Convert canvas pixels to metres. */
export function pixelsToMetres(pixels, pixelsPerMetre) {
  if (pixelsPerMetre <= 0) throw new PhysicsError('pixelsPerMetre must be positive.');
  return pixels / pixelsPerMetre;
}

/** Half-extents (dx, dy) of a body for annotation offsetting. */
function halfExtents(body) {
  if (body.shape === 'circle') {
    const r = body.radius || 0;
    return { dx: r, dy: r };
  }
  return { dx: (body.width || 0) / 2, dy: (body.height || 0) / 2 };
}

/**
 * Where to anchor an annotation relative to a body.
 * Supports 'above-block' / 'below-block'; anything else → the body centre.
 */
export function annotationPosition(body, position) {
  const { dy } = halfExtents(body);
  const gap = 14;
  if (position === 'above-block') {
    return { x: body.x, y: body.y - dy - gap };
  }
  if (position === 'below-block') {
    return { x: body.x, y: body.y + dy + gap };
  }
  return { x: body.x, y: body.y };
}

/**
 * Describe how a value changed relative to a baseline, e.g. "2× larger".
 * Used to narrate the proportionality steps (a ∝ F, a ∝ 1/m).
 */
export function proportionFactor(baseline, current) {
  if (baseline === 0) throw new PhysicsError('Baseline must be non-zero.');
  return current / baseline;
}
