// ============================================================
// PHYSICS — Matter.js wrapper (the ONE scene class for every
// act, challenge, and the sandbox). DRY + orthogonal: it knows
// nothing about lessons or the DOM beyond its own canvas.
// All mechanics come from physics-core; this file is the engine
// glue (excluded from unit coverage, verified in-browser).
// ============================================================

import Matter from 'matter-js';
import { CONFIG } from './config.js';
import {
  accelerationFromForce,
  impulseToVelocity,
  annotationPosition,
  vectorMagnitude,
  clamp,
} from './physics-core.js';

const { Engine, Render, Runner, Bodies, Body, World, Events, Composite } = Matter;

export class PhysicsScene {
  /**
   * @param {HTMLElement} container  element to mount the canvas into
   * @param {object} [opts]
   * @param {number} [opts.gravityY]  world gravity (0 = top-down table)
   */
  constructor(container, opts = {}) {
    this.container = container;
    this.width = CONFIG.physics.canvasWidth;
    this.height = CONFIG.physics.canvasHeight;

    this.bodies = new Map(); // id -> Matter.Body
    this.meta = new Map(); // id -> body config (label, color, mass, shape)
    this.forces = new Map(); // id -> {x,y} constant force applied each tick
    this._previousSpeed = new Map(); // id -> speed last tick, for measured accel
    this._trails = new Map(); // id -> recent [{x,y}] positions, for motion trails
    this.annotations = []; // [{bodyId, text}]
    this.target = null; // {x, tolerance, label}
    this._tickCb = null;
    this._lastConfig = null;
    this._running = false;

    this.engine = Engine.create();
    this.engine.gravity.y = opts.gravityY ?? CONFIG.physics.gravityY;
    this.engine.gravity.x = 0;

    this.render = Render.create({
      element: container,
      engine: this.engine,
      options: {
        width: this.width,
        height: this.height,
        background: CONFIG.colors.bgPrimary,
        wireframes: false,
      },
    });

    this.runner = Runner.create();
    this._addBounds();
    this._wireEvents();
  }

  // --- world setup ----------------------------------------------------

  _addBounds() {
    const t = 60; // thick, mostly off-screen walls to contain bodies
    const opts = { isStatic: true, render: { fillStyle: 'transparent' } };
    this._bounds = [
      Bodies.rectangle(this.width / 2, -t / 2, this.width, t, opts), // top
      Bodies.rectangle(this.width / 2, this.height + t / 2, this.width, t, opts), // bottom
      Bodies.rectangle(-t / 2, this.height / 2, t, this.height, opts), // left
      Bodies.rectangle(this.width + t / 2, this.height / 2, t, this.height, opts), // right
    ];
    World.add(this.engine.world, this._bounds);
  }

  /** Build bodies declaratively from a lesson experiment/challenge config. */
  loadBodies(bodyConfigs) {
    this.clearBodies();
    this._lastConfig = JSON.parse(JSON.stringify(bodyConfigs));
    bodyConfigs.forEach((config) => this._createBody(config));
    return this;
  }

  _createBody(config) {
    // We draw each body ourselves in the overlay (gradient, glow, face, trail),
    // so Matter's own flat fill is switched off with render.visible = false.
    const render = { fillStyle: config.color || CONFIG.colors.accentGold, visible: false };
    let body;
    if (config.shape === 'circle') {
      body = Bodies.circle(config.x, config.y, config.radius, { render, frictionAir: 0.02 });
    } else {
      body = Bodies.rectangle(config.x, config.y, config.width, config.height, {
        render,
        frictionAir: 0.02,
        chamfer: { radius: 8 },
      });
    }
    Body.setMass(body, config.mass || 1);
    this.bodies.set(config.id, body);
    this.meta.set(config.id, { ...config });
    this._trails.set(config.id, []);
    World.add(this.engine.world, body);
    return body;
  }

  clearBodies() {
    this.bodies.forEach((b) => World.remove(this.engine.world, b));
    this.bodies.clear();
    this.meta.clear();
    this.forces.clear();
    this._trails.clear();
    this._previousSpeed.clear();
  }

  // --- parameter setters (bound to sliders by the renderer) -----------

  /** Air resistance models "surface friction" in these top-down scenes. */
  setAirFriction(value, bodyId = null) {
    this._forEachTarget(bodyId, (b) => {
      b.frictionAir = value;
    });
  }

  setMass(value, bodyId) {
    const b = this.bodies.get(bodyId);
    if (b) Body.setMass(b, value);
    const m = this.meta.get(bodyId);
    if (m) m.mass = value;
  }

  /** One-off push: convert impulse to a velocity via Δv = J/m. */
  applyImpulse(bodyId, impulseX) {
    const b = this.bodies.get(bodyId);
    if (!b) return;
    const rawVelocity = impulseToVelocity(impulseX * CONFIG.physics.impulseScale, b.mass);
    const max = CONFIG.physics.maxLaunchSpeed;
    const dv = clamp(rawVelocity, -max, max);
    Body.setVelocity(b, { x: dv, y: b.velocity.y });
  }

  /** Continuous force (used for the F=ma acceleration demo). */
  setConstantForce(bodyId, fx) {
    this.forces.set(bodyId, { x: fx, y: 0 });
  }

  clearForces() {
    this.forces.clear();
  }

  setTarget(target) {
    this.target = target;
  }

  setAnnotations(annotations) {
    this.annotations = annotations || [];
  }

  _forEachTarget(bodyId, fn) {
    if (bodyId) {
      const b = this.bodies.get(bodyId);
      if (b) fn(b);
    } else {
      this.bodies.forEach(fn);
    }
  }

  // --- queries --------------------------------------------------------

  getX(bodyId) {
    const b = this.bodies.get(bodyId);
    return b ? b.position.x : null;
  }

  getSpeed(bodyId) {
    const b = this.bodies.get(bodyId);
    return b ? vectorMagnitude(b.velocity.x, b.velocity.y) : 0;
  }

  /** True once every body is essentially at rest. */
  isAtRest(threshold = 0.05) {
    for (const b of this.bodies.values()) {
      if (vectorMagnitude(b.velocity.x, b.velocity.y) > threshold) return false;
    }
    return true;
  }

  // --- lifecycle ------------------------------------------------------

  onTick(cb) {
    this._tickCb = cb;
  }

  _wireEvents() {
    Events.on(this.engine, 'beforeUpdate', () => {
      this.forces.forEach((f, id) => {
        const b = this.bodies.get(id);
        if (b) Body.applyForce(b, b.position, { x: f.x, y: f.y });
      });
    });

    Events.on(this.render, 'afterRender', () => this._drawOverlay());

    Events.on(this.engine, 'afterUpdate', () => {
      if (!this._tickCb) return;
      const readouts = [];
      this.bodies.forEach((b, id) => {
        const appliedForce = this.forces.get(id);
        const speed = vectorMagnitude(b.velocity.x, b.velocity.y);
        const previousSpeed = this._previousSpeed.get(id) ?? 0;
        // Report a = F/m ONLY while the body is genuinely speeding up. A body
        // pinned against a wall (or at terminal velocity) is not accelerating,
        // so it must read zero — otherwise the F=ma readout would contradict
        // the very lesson it teaches.
        const isAccelerating = speed - previousSpeed > 0.001;
        this._previousSpeed.set(id, speed);
        readouts.push({
          id,
          x: b.position.x,
          speed,
          acceleration:
            appliedForce && isAccelerating
              ? accelerationFromForce(vectorMagnitude(appliedForce.x, appliedForce.y), b.mass)
              : 0,
        });
      });
      this._tickCb(readouts);
    });
  }

  /** Start the render + physics loops. Idempotent: safe to call repeatedly. */
  run() {
    if (this._running) return this;
    this._running = true;
    Render.run(this.render);
    Runner.run(this.runner, this.engine);
    return this;
  }

  /** Pause the loops. Idempotent. */
  stop() {
    if (!this._running) return this;
    this._running = false;
    Render.stop(this.render);
    Runner.stop(this.runner);
    return this;
  }

  reset() {
    if (this._lastConfig) this.loadBodies(this._lastConfig);
    return this;
  }

  destroy() {
    this.stop();
    World.clear(this.engine.world, false);
    Engine.clear(this.engine);
    Composite.clear(this.engine.world, false);
    if (this.render.canvas && this.render.canvas.parentNode) {
      this.render.canvas.parentNode.removeChild(this.render.canvas);
    }
    this.render.textures = {};
  }

  // --- overlay drawing (arrows, labels, target, annotations) ----------

  _drawOverlay() {
    const ctx = this.render.context;

    this._drawGround(ctx);
    if (this.target) this._drawTarget(ctx);

    this.bodies.forEach((body, id) => {
      const meta = this.meta.get(id) || {};
      this._recordTrail(id, body);
      this._drawTrail(ctx, id, meta);
      this._drawAvatar(ctx, body, meta);
      this._drawVelocityArrow(ctx, body);
      this._drawLabel(ctx, body, meta);
    });

    this.annotations.forEach((a) => {
      const body = this.bodies.get(a.bodyId);
      const meta = this.meta.get(a.bodyId);
      if (body && meta) {
        const pos = annotationPosition(
          { x: body.position.x, y: body.position.y, ...meta },
          'above-block'
        );
        this._drawAnnotation(ctx, pos, a.text);
      }
    });
  }

  /** A soft horizontal "floor" line to give the scene depth and grounding. */
  _drawGround(ctx) {
    const y = this.height - 34;
    ctx.save();
    const gradient = ctx.createLinearGradient(0, y, this.width, y);
    gradient.addColorStop(0, 'rgba(88,166,255,0)');
    gradient.addColorStop(0.5, 'rgba(88,166,255,0.25)');
    gradient.addColorStop(1, 'rgba(88,166,255,0)');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(this.width, y);
    ctx.stroke();
    ctx.restore();
  }

  _recordTrail(id, body) {
    const trail = this._trails.get(id);
    if (!trail) return;
    const speed = vectorMagnitude(body.velocity.x, body.velocity.y);
    // Only lay down a trail while the body is actually moving.
    if (speed > 0.6) {
      trail.push({ x: body.position.x, y: body.position.y });
      if (trail.length > 14) trail.shift();
    } else if (trail.length) {
      trail.shift();
    }
  }

  _drawTrail(ctx, id, meta) {
    const trail = this._trails.get(id);
    if (!trail || trail.length < 2) return;
    const color = meta.color || CONFIG.colors.accentGold;
    ctx.save();
    trail.forEach((point, i) => {
      const fade = (i + 1) / trail.length;
      ctx.globalAlpha = fade * 0.28;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 4 + fade * 6, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  /** Draw a body as a glowing, gradient-filled avatar with a face that
   *  reacts to its motion (squash-and-stretch, eyes that look where it goes). */
  _drawAvatar(ctx, body, meta) {
    const { x, y } = body.position;
    const color = meta.color || CONFIG.colors.accentGold;
    const vx = body.velocity.x;
    const speed = vectorMagnitude(vx, body.velocity.y);
    // Squash-and-stretch: stretch along travel, thin across it, capped.
    const stretch = 1 + Math.min(speed * 0.012, 0.28);
    const squash = 1 - Math.min(speed * 0.008, 0.18);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(body.angle);
    ctx.scale(stretch, squash);

    // Outer glow.
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;

    if (meta.shape === 'circle') {
      const r = meta.radius || 24;
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
      g.addColorStop(0, this._lighten(color));
      g.addColorStop(1, color);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const w = meta.width || 50;
      const h = meta.height || 40;
      const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
      g.addColorStop(0, this._lighten(color));
      g.addColorStop(1, color);
      ctx.fillStyle = g;
      this._roundedRect(ctx, -w / 2, -h / 2, w, h, 10);
      ctx.fill();
    }
    ctx.restore();

    this._drawFace(ctx, x, y, meta, vx, speed);
  }

  /** Two eyes with pupils that glance toward the direction of travel. */
  _drawFace(ctx, x, y, meta, vx, speed) {
    const size = meta.shape === 'circle' ? meta.radius || 24 : Math.min(meta.width || 50, 50) / 2;
    const eyeOffsetX = size * 0.36;
    const eyeY = y - size * 0.18;
    const eyeR = Math.max(3, size * 0.2);
    const pupilShift = Math.max(-eyeR * 0.6, Math.min(eyeR * 0.6, vx * 0.4));

    ctx.save();
    [-eyeOffsetX, eyeOffsetX].forEach((dx) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x + dx, eyeY, eyeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#141428';
      ctx.beginPath();
      ctx.arc(x + dx + pupilShift, eyeY, eyeR * 0.5, 0, Math.PI * 2);
      ctx.fill();
    });
    // A little smile that widens as the avatar picks up speed.
    const smileRadius = size * (0.28 + Math.min(speed * 0.01, 0.16));
    ctx.strokeStyle = '#141428';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y + size * 0.12, smileRadius, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  _roundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  /** Lighten a #rrggbb colour toward white for the gradient highlight. */
  _lighten(hex) {
    const value = hex.replace('#', '');
    if (value.length !== 6) return hex;
    const mix = (channel) => Math.round(channel + (255 - channel) * 0.45);
    const r = mix(parseInt(value.slice(0, 2), 16));
    const g = mix(parseInt(value.slice(2, 4), 16));
    const b = mix(parseInt(value.slice(4, 6), 16));
    return `rgb(${r}, ${g}, ${b})`;
  }

  _drawTarget(ctx) {
    const { x, tolerance, label } = this.target;
    ctx.save();
    ctx.strokeStyle = CONFIG.colors.accentGold;
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 40);
    ctx.lineTo(x, this.height - 20);
    ctx.stroke();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = CONFIG.colors.accentGold;
    ctx.fillRect(x - tolerance, 40, tolerance * 2, this.height - 60);
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.fillStyle = CONFIG.colors.accentGold;
    ctx.font = '13px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label || 'Target', x, 30);
    ctx.restore();
  }

  _drawVelocityArrow(ctx, b) {
    const scale = CONFIG.physics.velocityArrowScale;
    const vx = b.velocity.x * scale;
    const vy = b.velocity.y * scale;
    if (vectorMagnitude(vx, vy) < 3) return;
    this._arrow(ctx, b.position.x, b.position.y, b.position.x + vx, b.position.y + vy, CONFIG.colors.accentBlue);
  }

  _arrow(ctx, x1, y1, x2, y2, color) {
    const head = 8;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawLabel(ctx, body, meta) {
    const label = meta.label;
    if (!label) return;
    const halfHeight = meta.shape === 'circle' ? meta.radius || 24 : (meta.height || 40) / 2;
    ctx.save();
    ctx.fillStyle = CONFIG.colors.textSecondary;
    ctx.font = '600 12px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, body.position.x, body.position.y + halfHeight + 20);
    ctx.restore();
  }

  _drawAnnotation(ctx, pos, text) {
    ctx.save();
    ctx.font = '13px Inter, sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(text).width + 20;
    ctx.fillStyle = 'rgba(26,26,54,0.92)';
    ctx.strokeStyle = CONFIG.colors.accentGold;
    ctx.lineWidth = 1;
    const bx = pos.x - w / 2;
    const by = pos.y - 24;
    ctx.beginPath();
    ctx.roundRect(bx, by, w, 24, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = CONFIG.colors.textPrimary;
    ctx.fillText(text, pos.x, by + 16);
    ctx.restore();
  }
}

export default PhysicsScene;
