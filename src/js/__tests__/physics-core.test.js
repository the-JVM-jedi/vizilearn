import { describe, it, expect } from 'vitest';
import {
  clamp,
  accelerationFromForce,
  forceFromAcceleration,
  impulseToVelocity,
  reactionAccelerations,
  frictionDeceleration,
  slideStopDistance,
  predictStopX,
  vectorMagnitude,
  scaleVector,
  metresToPixels,
  pixelsToMetres,
  annotationPosition,
  proportionFactor,
  PhysicsError,
} from '../physics-core.js';

describe('clamp', () => {
  it('clamps below, within, above', () => {
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(99, 0, 10)).toBe(10);
  });
});

describe('accelerationFromForce', () => {
  it('computes a = F/m', () => {
    expect(accelerationFromForce(10, 2)).toBe(5);
  });
  it('throws on non-positive mass', () => {
    expect(() => accelerationFromForce(10, 0)).toThrow(PhysicsError);
  });
});

describe('forceFromAcceleration', () => {
  it('computes F = m*a', () => {
    expect(forceFromAcceleration(3, 4)).toBe(12);
  });
});

describe('impulseToVelocity', () => {
  it('computes dv = J/m', () => {
    expect(impulseToVelocity(6, 3)).toBe(2);
  });
  it('throws on non-positive mass', () => {
    expect(() => impulseToVelocity(6, -1)).toThrow(PhysicsError);
  });
});

describe('reactionAccelerations', () => {
  it('gives equal-and-opposite forces, mass-scaled accelerations', () => {
    const { aA, aB } = reactionAccelerations(10, 2, 5);
    expect(aA).toBe(5);
    expect(aB).toBe(-2);
  });
});

describe('frictionDeceleration', () => {
  it('computes mu*g', () => {
    expect(frictionDeceleration(0.5, 10)).toBe(5);
  });
  it('never returns negative', () => {
    expect(frictionDeceleration(-0.5, 10)).toBe(0);
  });
});

describe('slideStopDistance', () => {
  it('computes v0^2/(2a)', () => {
    expect(slideStopDistance(10, 5)).toBe(10);
  });
  it('returns Infinity with zero deceleration', () => {
    expect(slideStopDistance(10, 0)).toBe(Infinity);
  });
});

describe('predictStopX', () => {
  it('adds slide distance to start', () => {
    expect(predictStopX(100, 10, 5)).toBe(110);
  });
});

describe('vector helpers', () => {
  it('magnitude', () => {
    expect(vectorMagnitude(3, 4)).toBe(5);
  });
  it('scale', () => {
    expect(scaleVector({ x: 2, y: -3 }, 2)).toEqual({ x: 4, y: -6 });
  });
});

describe('unit conversion', () => {
  it('metres to pixels', () => {
    expect(metresToPixels(2, 40)).toBe(80);
  });
  it('pixels to metres', () => {
    expect(pixelsToMetres(80, 40)).toBe(2);
  });
  it('pixelsToMetres throws on non-positive ppm', () => {
    expect(() => pixelsToMetres(80, 0)).toThrow(PhysicsError);
  });
});

describe('annotationPosition', () => {
  const rect = { x: 100, y: 200, width: 40, height: 20, shape: 'rectangle' };
  const circle = { x: 100, y: 200, radius: 15, shape: 'circle' };

  it('positions above a rectangle', () => {
    expect(annotationPosition(rect, 'above-block')).toEqual({ x: 100, y: 200 - 10 - 14 });
  });
  it('positions below a rectangle', () => {
    expect(annotationPosition(rect, 'below-block')).toEqual({ x: 100, y: 200 + 10 + 14 });
  });
  it('positions above a circle using radius', () => {
    expect(annotationPosition(circle, 'above-block')).toEqual({ x: 100, y: 200 - 15 - 14 });
  });
  it('defaults to the centre for unknown positions', () => {
    expect(annotationPosition(rect, 'wherever')).toEqual({ x: 100, y: 200 });
  });
  it('treats missing dimensions as zero', () => {
    expect(annotationPosition({ x: 5, y: 5 }, 'above-block')).toEqual({ x: 5, y: 5 - 14 });
  });
  it('treats a circle with no radius as zero extent', () => {
    expect(annotationPosition({ x: 5, y: 5, shape: 'circle' }, 'above-block')).toEqual({
      x: 5,
      y: 5 - 14,
    });
  });
});

describe('proportionFactor', () => {
  it('computes current/baseline', () => {
    expect(proportionFactor(2, 6)).toBe(3);
  });
  it('throws when baseline is zero', () => {
    expect(() => proportionFactor(0, 6)).toThrow(PhysicsError);
  });
});
