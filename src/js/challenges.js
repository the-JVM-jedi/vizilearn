// ============================================================
// CHALLENGES — glue between a PhysicsScene and the pure rules in
// challenge-logic. Builds the game UI, fires attempts, watches
// for the body to come to rest, and judges the result.
// (DOM glue — verified in-browser, not unit-counted.)
// ============================================================

import { CONFIG } from './config.js';
import {
  createChallengeState,
  recordAttempt,
  evaluateChallenge,
  attemptsRemaining,
  isPlayable,
} from './challenge-logic.js';

export class Challenge {
  /**
   * @param {HTMLElement} container
   * @param {PhysicsScene} scene
   * @param {object} config  lesson challenge config
   * @param {function} [onWin]  called once when the challenge is won
   */
  constructor(container, scene, config, onWin = () => {}, sound = null) {
    this.container = container;
    this.scene = scene;
    this.config = config;
    this.onWin = onWin;
    this.sound = sound;
    this.state = createChallengeState(config.maxAttempts || 5);
    this.controls = config.controls || (config.control ? [config.control] : []);
    this.values = {};
    this._watcher = null;
    this._won = false;
    this._inFlight = false;
  }

  start() {
    this._resetBody();
    this.scene.setTarget({
      x: this.config.setup.targetX,
      tolerance: this.config.setup.tolerance,
      label: 'Target',
    });
    this.scene.run();
    this._renderUI();
  }

  _resetBody() {
    const s = this.config.setup;
    const startX = s.startX ?? 100;
    const mass = s.bodyMass ?? s.boatMass ?? this._controlDefault('mass') ?? 3;
    this.scene.loadBodies([
      {
        id: 'player',
        shape: 'rectangle',
        width: 56,
        height: 40,
        x: startX,
        y: 300,
        color: CONFIG.colors.accentGold,
        label: 'Newton',
        mass,
      },
    ]);
    this.scene.setAirFriction(s.friction ?? 0.02);
  }

  _controlDefault(target) {
    const c = this.controls.find((ctrl) => ctrl.target === target);
    return c ? c.default : undefined;
  }

  _fire() {
    if (!isPlayable(this.state) || this._inFlight) return;
    this._inFlight = true;
    this._resetBody();

    // Apply the mass control first (it changes how the impulse becomes speed).
    // Looked up by `target`, not by a hard-coded id, so AI-generated lessons
    // that name the slider differently still work.
    const massControl = this.controls.find((control) => control.target === 'mass');
    if (massControl) {
      const massValue = this.values[massControl.id];
      if (massValue != null) this.scene.setMass(massValue, 'player');
    }

    // Launch impulse from whichever control drives motion (again by target).
    const driveControl = this.controls.find(
      (control) =>
        control.target === 'impulse' ||
        control.target === 'force' ||
        control.target === 'throw'
    );
    const impulse = driveControl ? this.values[driveControl.id] : 0.02;
    this.scene.applyImpulse('player', impulse);
    if (this.sound) this.sound.push();

    this._renderUI(); // re-render so the Fire button reads as disabled in flight
    this._watchForRest();
  }

  _watchForRest() {
    clearInterval(this._watcher);
    let lastX = this.scene.getX('player');
    let stalledTicks = 0;
    let elapsedTicks = 0;
    this._watcher = setInterval(() => {
      elapsedTicks += 1;
      const currentX = this.scene.getX('player');
      const movedSinceLastTick = Math.abs(currentX - lastX);
      lastX = currentX;
      stalledTicks = movedSinceLastTick < 0.5 ? stalledTicks + 1 : 0;
      // Judge only once the crate has genuinely settled — position stable for
      // ~0.4s, which covers both a body at rest and one pinned against a wall —
      // with a generous hard cap so we never wait forever on a slow glide.
      const hasSettled = stalledTicks >= 4;
      if (hasSettled || elapsedTicks > 120) {
        clearInterval(this._watcher);
        this._judge();
      }
    }, 100);
  }

  _judge() {
    this._inFlight = false;
    const finalX = this.scene.getX('player');
    const evaluation = evaluateChallenge(this.config.type, { finalX }, this.config.setup);
    this.state = recordAttempt(this.state, evaluation);
    if (this.state.status === 'won' && !this._won) {
      this._won = true;
      if (this.sound) this.sound.win();
      this.onWin();
    } else if (this.state.status === 'lost' && this.sound) {
      this.sound.lose();
    }
    this._renderUI(evaluation);
  }

  // --- UI -------------------------------------------------------------

  _renderUI(lastEval = null) {
    this.container.innerHTML = '';
    const panel = document.createElement('div');
    panel.className = 'challenge-panel';

    this.controls.forEach((ctrl) => {
      if (this.values[ctrl.id] == null) this.values[ctrl.id] = ctrl.default;
      panel.appendChild(this._buildSlider(ctrl));
    });

    const actions = document.createElement('div');
    actions.className = 'challenge-actions';

    const fireBtn = document.createElement('button');
    fireBtn.className = 'btn btn-primary';
    fireBtn.textContent = this._inFlight ? 'Firing…' : 'Fire!';
    fireBtn.disabled = !isPlayable(this.state) || this._inFlight;
    fireBtn.addEventListener('click', () => this._fire());
    actions.appendChild(fireBtn);

    const status = document.createElement('p');
    status.className = 'challenge-status';
    status.textContent = `Attempts left: ${attemptsRemaining(this.state)}`;
    actions.appendChild(status);
    panel.appendChild(actions);

    if (lastEval) panel.appendChild(this._buildFeedback(lastEval));
    this.container.appendChild(panel);
  }

  _buildSlider(ctrl) {
    const wrap = document.createElement('div');
    wrap.className = 'slider-control';
    const label = document.createElement('label');
    label.textContent = ctrl.label;
    const value = document.createElement('span');
    value.className = 'slider-value';
    value.textContent = this.values[ctrl.id];
    const input = document.createElement('input');
    input.type = 'range';
    input.min = ctrl.min;
    input.max = ctrl.max;
    input.step = ctrl.step;
    input.value = this.values[ctrl.id];
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      this.values[ctrl.id] = v;
      value.textContent = v;
    });
    label.appendChild(value);
    wrap.appendChild(label);
    wrap.appendChild(input);
    return wrap;
  }

  _buildFeedback(evaluation) {
    const fb = document.createElement('div');
    fb.className = 'challenge-feedback';
    if (this.state.status === 'won') {
      fb.classList.add('is-win');
      fb.textContent = this.config.successText || 'You did it!';
    } else if (this.state.status === 'lost') {
      fb.classList.add('is-lose');
      fb.textContent = `${this.config.failText || 'Out of attempts.'} (The target was ${
        this.config.setup.targetX
      }.)`;
    } else {
      fb.classList.add('is-try');
      const hint = evaluation.direction === 'short' ? 'Too soft — push harder.' : 'Too hard — ease off.';
      fb.textContent = `${this.config.failText || 'Try again.'} ${hint}`;
    }
    return fb;
  }

  destroy() {
    clearInterval(this._watcher);
  }
}

export default Challenge;
