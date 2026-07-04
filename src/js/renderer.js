// ============================================================
// RENDERER — turns lesson data into DOM.
// Orthogonal by design: imports config only. The physics engine,
// challenge engine and diagram renderer are INJECTED as factories
// (deps), so this module never hard-depends on Matter.js/Mermaid.
// Swap any of them without touching this file (flexibility).
// ============================================================

import { CONFIG } from './config.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

export class LessonRenderer {
  /**
   * @param {LessonStore} store
   * @param {HTMLElement} mount  the #acts-container
   * @param {object} deps  { createScene, createChallenge, renderDiagram }
   */
  constructor(store, mount, deps) {
    this.store = store;
    this.mount = mount;
    this.deps = deps;
    this.sceneRecords = []; // { scene, actIndex } — for lifecycle + teardown
    this.challenges = [];
    this.actEls = [];
    this.currentIndex = -1;
    this.onAllActsComplete = () => {};
  }

  /** Build every act (hidden) and reveal the first. */
  render() {
    this.store.getActs().forEach((act, i) => {
      const section = this._buildAct(act, i);
      this.actEls.push(section);
      this.mount.appendChild(section);
    });
    this.showAct(0);
    return this;
  }

  showAct(index) {
    this.actEls.forEach((s, i) => s.classList.toggle('hidden', i !== index));
    this.currentIndex = index;
    // Only the visible act's simulations should run — pause the rest so we are
    // never animating several off-screen Matter.js engines at once.
    this.sceneRecords.forEach(({ scene, actIndex }) => {
      if (actIndex === index) scene.run();
      else scene.stop();
    });
    const section = this.actEls[index];
    if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  _advance() {
    const next = this.currentIndex + 1;
    if (next < this.actEls.length) {
      this.showAct(next);
    } else {
      this.onAllActsComplete();
    }
  }

  // --- act assembly ---------------------------------------------------

  _buildAct(act, index) {
    const section = el('section', 'section act-section');
    const inner = el('div', 'section-inner');

    const eyebrow = el('p', 'act-eyebrow', `Act ${index + 1} of ${this.store.getActCount()}`);
    const title = el('h2', 'section-title');
    title.innerHTML = `${act.title}`;
    const law = el('p', 'act-lawname', act.lawName || '');

    inner.append(eyebrow, title, law);
    inner.appendChild(this._buildNarrative(act.narrative));
    inner.appendChild(this._buildExperiment(act, index));

    const discovery = this._buildDiscovery(act, index);
    inner.appendChild(discovery);

    section.appendChild(inner);
    return section;
  }

  // --- narrative + POE ------------------------------------------------

  _buildNarrative(narrative) {
    const wrap = el('div', 'narrative-block');
    narrative.segments.forEach((seg) => {
      if (seg.type === 'question') {
        wrap.appendChild(this._buildQuestion(seg));
      } else {
        wrap.appendChild(this._buildProse(seg));
      }
    });
    return wrap;
  }

  _buildProse(seg) {
    const card = el('div', `notebook-card notebook-${seg.type}`);
    card.appendChild(el('p', 'notebook-text', seg.text));
    if (seg.annotation) card.appendChild(el('p', 'notebook-annotation', seg.annotation));
    return card;
  }

  _buildQuestion(seg) {
    const card = el('div', 'poe-card');
    card.appendChild(el('p', 'poe-prompt', seg.prompt));
    const optionsWrap = el('div', 'poe-options');
    const feedback = el('p', 'poe-feedback hidden');

    // A wrong guess is ruled out (disabled) but the student keeps trying other
    // options until they get it right — no more being locked out after one miss.
    const optionButtons = seg.options.map((option) => {
      const button = el('button', 'btn btn-option', option.text);
      button.addEventListener('click', () => {
        if (card.classList.contains('solved')) return;
        feedback.classList.remove('hidden', 'is-right', 'is-wrong');
        feedback.textContent =
          option.feedback || (option.correct ? 'Correct!' : 'Not quite — try another.');
        if (option.correct) {
          card.classList.add('solved');
          button.classList.add('correct');
          feedback.classList.add('is-right');
          optionButtons.forEach((other) => (other.disabled = true));
          this.deps.sound?.correct();
        } else {
          button.classList.add('incorrect');
          button.disabled = true;
          feedback.classList.add('is-wrong');
          this.deps.sound?.wrong();
        }
      });
      return button;
    });

    optionButtons.forEach((button) => optionsWrap.appendChild(button));
    card.append(optionsWrap, feedback);
    return card;
  }

  // --- experiment (canvas + sliders + readout) ------------------------

  _buildExperiment(act, index) {
    const exp = act.experiment;
    const block = el('div', 'experiment-block');
    block.appendChild(el('h3', 'block-heading', 'Experiment'));
    block.appendChild(el('p', 'block-desc', exp.description));

    const canvasContainer = el('div', 'canvas-container');
    block.appendChild(canvasContainer);

    const scene = this.deps.createScene(canvasContainer, { gravityY: exp.gravityY });
    scene.loadBodies(exp.bodies);
    // A pure F=ma demo needs no drag: a constant force must give a constant,
    // visible acceleration rather than decaying to a terminal velocity.
    if (exp.kind === 'force-accel') scene.setAirFriction(0);
    this.sceneRecords.push({ scene, actIndex: index });

    const readout = el('div', 'readout hidden');
    scene.onTick((rows) => this._updateReadout(readout, rows, exp));

    block.appendChild(this._buildControls(exp, scene, readout));
    block.appendChild(readout);

    if (Array.isArray(exp.proportionality)) {
      block.appendChild(this._buildProportionality(exp.proportionality));
    }

    // Gate: reveal the discovery once the student has explored.
    const revealBtn = el('button', 'btn btn-secondary reveal-btn', 'Reveal what you discovered →');
    revealBtn.addEventListener('click', () => {
      revealBtn.classList.add('hidden');
      this.deps.sound?.reveal();
      const disc = this.actEls[index].querySelector('.discovery-block');
      if (disc) {
        disc.classList.remove('hidden');
        disc.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    block.appendChild(revealBtn);
    return block;
  }

  /** The current value of the slider whose target is 'friction' (or null). */
  _frictionSliderValue(exp, values) {
    const frictionSlider = (exp.sliders || []).find((s) => s.target === 'friction');
    return frictionSlider ? values[frictionSlider.id] : null;
  }

  /**
   * Recompute which annotations are active and hand them to the scene.
   * 'always' annotations are permanent; 'friction-zero' appears only when the
   * friction slider is at (near) zero — this is Act 1's core "aha" moment.
   */
  _refreshAnnotations(scene, exp, values) {
    if (!Array.isArray(exp.annotations) || !exp.bodies || !exp.bodies.length) return;
    const frictionValue = this._frictionSliderValue(exp, values);
    const active = exp.annotations.filter((annotation) => {
      if (annotation.trigger === 'always') return true;
      if (annotation.trigger === 'friction-zero') {
        return frictionValue != null && frictionValue <= 0.02;
      }
      return false;
    });
    scene.setAnnotations(active.map((a) => ({ bodyId: exp.bodies[0].id, text: a.text })));
  }

  _buildControls(exp, scene, readout) {
    const controls = el('div', 'controls');
    const values = {};
    const firstBody = exp.bodies[0];
    const bodies = exp.bodies;

    (exp.sliders || []).forEach((slider) => {
      values[slider.id] = slider.default;
      controls.appendChild(
        this._buildSlider(slider, (v) => {
          values[slider.id] = v;
          this._applyLiveSlider(slider, v, scene, bodies);
          this._refreshAnnotations(scene, exp, values);
        })
      );
      // Apply initial value immediately.
      this._applyLiveSlider(slider, slider.default, scene, bodies);
    });

    this._refreshAnnotations(scene, exp, values);
    controls.appendChild(this._buildActionButton(exp, scene, values, firstBody, bodies, readout));
    return controls;
  }

  /** Live-updating sliders (friction, mass) act immediately; others store. */
  _applyLiveSlider(slider, v, scene, bodies) {
    if (slider.target === 'friction') {
      scene.setAirFriction(v);
    } else if (slider.target === 'mass') {
      scene.setMass(v, bodies[0].id);
    } else if (slider.target === 'massB' && bodies[1]) {
      scene.setMass(v, bodies[1].id);
    }
  }

  _buildActionButton(exp, scene, values, firstBody, bodies, readout) {
    const btn = el('button', 'btn btn-primary action-btn');
    btn.textContent = exp.kind === 'force-accel' ? 'Apply force' : 'Push!';

    // Find the control that drives motion by its `target`, not its id, so the
    // dispatch works for any lesson regardless of how the slider is named.
    const driveSlider = (exp.sliders || []).find((slider) =>
      ['impulse', 'force', 'throw'].includes(slider.target)
    );

    btn.addEventListener('click', () => {
      scene.reset();
      // re-apply live params after reset
      (exp.sliders || []).forEach((s) => this._applyLiveSlider(s, values[s.id], scene, bodies));

      const driveValue = driveSlider ? values[driveSlider.id] : 0.03;
      this.deps.sound?.push();
      if (exp.kind === 'force-accel') {
        scene.setAirFriction(0);
        scene.setConstantForce(firstBody.id, driveValue * CONFIG.physics.forceScale * 1000);
        readout.classList.remove('hidden');
      } else if (exp.kind === 'action-reaction') {
        scene.applyImpulse(bodies[0].id, -driveValue);
        if (bodies[1]) scene.applyImpulse(bodies[1].id, driveValue);
      } else {
        scene.applyImpulse(firstBody.id, driveValue);
      }
    });

    const resetBtn = el('button', 'btn btn-secondary', 'Reset');
    resetBtn.addEventListener('click', () => {
      scene.clearForces();
      scene.reset();
      (exp.sliders || []).forEach((s) => this._applyLiveSlider(s, values[s.id], scene, bodies));
    });

    const group = el('div', 'action-group');
    group.append(btn, resetBtn);
    return group;
  }

  _buildSlider(slider, onChange) {
    const wrap = el('div', 'slider-control');
    const label = el('label', null, slider.label);
    const value = el('span', 'slider-value', String(slider.default));
    const input = document.createElement('input');
    input.type = 'range';
    input.min = slider.min;
    input.max = slider.max;
    input.step = slider.step;
    input.value = slider.default;
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      value.textContent = String(v);
      onChange(v);
    });
    label.appendChild(value);
    wrap.append(label, input);
    return wrap;
  }

  _updateReadout(readout, rows, exp) {
    if (exp.kind !== 'force-accel') return;
    const r = rows[0];
    if (!r) return;
    readout.innerHTML = '';
    readout.appendChild(el('span', 'readout-item', `acceleration ≈ ${r.acceleration.toFixed(4)}`));
    readout.appendChild(el('span', 'readout-item', `speed ≈ ${r.speed.toFixed(2)}`));
  }

  _buildProportionality(steps) {
    const wrap = el('div', 'proportionality');
    wrap.appendChild(el('h4', 'prop-heading', 'Build the law, step by step'));
    steps.forEach((step) => {
      const card = el('div', 'prop-card');
      card.appendChild(el('p', 'prop-title', step.title));
      card.appendChild(el('p', 'prop-insight', step.insight));
      wrap.appendChild(card);
    });
    return wrap;
  }

  // --- discovery + visuals + challenge --------------------------------

  _buildDiscovery(act, index) {
    const block = el('div', 'discovery-block hidden');
    const disc = act.discovery;

    block.appendChild(el('h3', 'block-heading', 'The Discovery'));
    const statement = el('blockquote', 'discovery-statement', disc.statement);
    block.appendChild(statement);

    if (disc.formula) {
      block.appendChild(el('div', 'discovery-formula', disc.formula.replace(/\\times/g, '×').replace(/\\to/g, '→').replace(/[{}]/g, '')));
    }

    if (disc.realWorldExample) {
      const rw = el('div', 'real-world');
      rw.appendChild(el('span', 'real-world-label', 'Close to home'));
      rw.appendChild(el('p', null, disc.realWorldExample));
      block.appendChild(rw);
    }

    if (Array.isArray(disc.keyTerms) && disc.keyTerms.length) {
      const terms = el('div', 'key-terms');
      disc.keyTerms.forEach((t) => {
        const card = el('div', 'term-card');
        card.appendChild(el('span', 'term-name', t.term));
        card.appendChild(el('span', 'term-def', t.definition));
        terms.appendChild(card);
      });
      block.appendChild(terms);
    }

    // Visuals: infographic + mermaid diagram
    const infographic = this.store.getInfographic(act.id);
    if (infographic) block.appendChild(this._buildInfographic(infographic));

    const diagram = this.store.getDiagram(act.id);
    if (diagram) block.appendChild(this._buildDiagram(diagram, act.id));

    // Challenge
    block.appendChild(this._buildChallenge(act, index));

    // Practical application — where this law shows up in everyday Kenyan life.
    if (act.application) block.appendChild(this._buildApplication(act.application));
    return block;
  }

  _buildApplication(application) {
    const card = el('div', 'application-card');
    card.appendChild(el('span', 'application-label', 'Where you meet this law in Kenya'));
    card.appendChild(el('h4', 'application-title', application.title));
    if (application.scenario) card.appendChild(el('p', 'application-scenario', application.scenario));
    if (application.explanation) {
      card.appendChild(el('p', 'application-explanation', application.explanation));
    }
    if (application.takeaway) card.appendChild(el('p', 'application-takeaway', application.takeaway));
    return card;
  }

  _buildInfographic(info) {
    const card = el('div', 'infographic');
    card.appendChild(el('p', 'info-headline', info.headline));
    if (info.tagline) card.appendChild(el('p', 'info-tagline', info.tagline));
    if (info.keyStat) {
      const stat = el('div', 'info-stat');
      stat.appendChild(el('span', 'info-stat-value', info.keyStat.value));
      stat.appendChild(el('span', 'info-stat-caption', info.keyStat.caption));
      card.appendChild(stat);
    }
    if (Array.isArray(info.points)) {
      const list = el('ul', 'info-points');
      info.points.forEach((p) => list.appendChild(el('li', null, p)));
      card.appendChild(list);
    }
    if (info.example) card.appendChild(el('p', 'info-example', info.example));
    return card;
  }

  _buildDiagram(diagram, actId) {
    const wrap = el('div', 'diagram-block');
    wrap.appendChild(el('h4', 'diagram-title', diagram.title || 'Diagram'));
    const target = el('div', 'diagram-target');
    wrap.appendChild(target);
    this.deps.renderDiagram(diagram.code, target, actId);
    return wrap;
  }

  _buildChallenge(act, index) {
    const wrap = el('div', 'challenge-block');
    const cfg = act.challenge;
    wrap.appendChild(el('h3', 'block-heading', `Challenge — ${cfg.title}`));
    wrap.appendChild(el('p', 'block-desc', cfg.description));

    const canvasContainer = el('div', 'canvas-container');
    wrap.appendChild(canvasContainer);
    const uiContainer = el('div', 'challenge-ui');
    wrap.appendChild(uiContainer);

    const continueBtn = el('button', 'btn btn-primary continue-btn hidden', 'Continue the journey →');
    continueBtn.addEventListener('click', () => this._advance());
    wrap.appendChild(continueBtn);

    const scene = this.deps.createScene(canvasContainer, { gravityY: cfg.gravityY });
    this.sceneRecords.push({ scene, actIndex: index });
    const challenge = this.deps.createChallenge(uiContainer, scene, cfg, () => {
      continueBtn.classList.remove('hidden');
    });
    this.challenges.push(challenge);
    challenge.start();

    // Let the student skip ahead even if they can't win (never trap them).
    const skip = el('button', 'btn btn-secondary skip-btn', 'Skip challenge');
    skip.addEventListener('click', () => continueBtn.classList.remove('hidden'));
    wrap.appendChild(skip);
    return wrap;
  }

  destroy() {
    this.sceneRecords.forEach(({ scene }) => scene.destroy && scene.destroy());
    this.challenges.forEach((c) => c.destroy && c.destroy());
  }
}

export default LessonRenderer;
