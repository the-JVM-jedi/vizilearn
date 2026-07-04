// ============================================================
// RENDERER — turns lesson data into DOM.
// Orthogonal by design: imports config only. The physics engine,
// challenge engine and diagram renderer are INJECTED as factories
// (deps), so this module never hard-depends on Matter.js/Mermaid.
// Swap any of them without touching this file (flexibility).
// ============================================================

import { CONFIG } from './config.js';

const makeElement = (tag, className, text) => {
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
    this.onActChange = () => {}; // (index, total) — drives the progress bar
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
    this.actEls.forEach((section, i) => section.classList.toggle('hidden', i !== index));
    this.currentIndex = index;
    // Only the visible act's simulations should run — pause the rest so we are
    // never animating several off-screen Matter.js engines at once.
    this.sceneRecords.forEach(({ scene, actIndex }) => {
      if (actIndex === index) scene.run();
      else scene.stop();
    });
    this.onActChange(index, this.actEls.length);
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
    const section = makeElement('section', 'section act-section');
    const inner = makeElement('div', 'section-inner');

    const eyebrow = makeElement('p', 'act-eyebrow', `Act ${index + 1} of ${this.store.getActCount()}`);
    const title = makeElement('h2', 'section-title');
    title.innerHTML = `${act.title}`;
    const law = makeElement('p', 'act-lawname', act.lawName || '');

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
    const wrapper = makeElement('div', 'narrative-block');
    narrative.segments.forEach((segment) => {
      if (segment.type === 'question') {
        wrapper.appendChild(this._buildQuestion(segment));
      } else {
        wrapper.appendChild(this._buildProse(segment));
      }
    });
    return wrapper;
  }

  _buildProse(segment) {
    const card = makeElement('div', `notebook-card notebook-${segment.type}`);
    card.appendChild(makeElement('p', 'notebook-text', segment.text));
    if (segment.annotation) card.appendChild(makeElement('p', 'notebook-annotation', segment.annotation));
    return card;
  }

  _buildQuestion(segment) {
    const card = makeElement('div', 'poe-card');
    card.appendChild(makeElement('p', 'poe-prompt', segment.prompt));
    const optionsWrap = makeElement('div', 'poe-options');
    const feedback = makeElement('p', 'poe-feedback hidden');

    // A wrong guess is ruled out (disabled) but the student keeps trying other
    // options until they get it right — no more being locked out after one miss.
    const optionButtons = segment.options.map((option) => {
      const button = makeElement('button', 'btn btn-option', option.text);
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
    const experiment = act.experiment;
    const block = makeElement('div', 'experiment-block');
    block.appendChild(makeElement('h3', 'block-heading', 'Experiment'));
    block.appendChild(makeElement('p', 'block-desc', experiment.description));

    const canvasContainer = makeElement('div', 'canvas-container');
    block.appendChild(canvasContainer);

    const scene = this.deps.createScene(canvasContainer, { gravityY: experiment.gravityY });
    scene.loadBodies(experiment.bodies);
    // A pure F=ma demo needs no drag: a constant force must give a constant,
    // visible acceleration rather than decaying to a terminal velocity.
    if (experiment.kind === 'force-accel') scene.setAirFriction(0);
    this.sceneRecords.push({ scene, actIndex: index });

    const readout = makeElement('div', 'readout hidden');
    scene.onTick((rows) => this._updateReadout(readout, rows, experiment));

    block.appendChild(this._buildControls(experiment, scene, readout));
    block.appendChild(readout);

    if (Array.isArray(experiment.proportionality)) {
      block.appendChild(this._buildProportionality(experiment.proportionality));
    }

    // Gate: reveal the discovery once the student has explored.
    const revealBtn = makeElement('button', 'btn btn-secondary reveal-btn', 'Reveal what you discovered →');
    revealBtn.addEventListener('click', () => {
      revealBtn.classList.add('hidden');
      this.deps.sound?.reveal();
      const discovery = this.actEls[index].querySelector('.discovery-block');
      if (discovery) {
        discovery.classList.remove('hidden');
        discovery.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    block.appendChild(revealBtn);
    return block;
  }

  /** The current value of the slider whose target is 'friction' (or null). */
  _frictionSliderValue(experiment, values) {
    const frictionSlider = (experiment.sliders || []).find((slider) => slider.target === 'friction');
    return frictionSlider ? values[frictionSlider.id] : null;
  }

  /**
   * Recompute which annotations are active and hand them to the scene.
   * 'always' annotations are permanent; 'friction-zero' appears only when the
   * friction slider is at (near) zero — this is Act 1's core "aha" moment.
   */
  _refreshAnnotations(scene, experiment, values) {
    if (!Array.isArray(experiment.annotations) || !experiment.bodies || !experiment.bodies.length) return;
    const frictionValue = this._frictionSliderValue(experiment, values);
    const active = experiment.annotations.filter((annotation) => {
      if (annotation.trigger === 'always') return true;
      if (annotation.trigger === 'friction-zero') {
        return frictionValue != null && frictionValue <= 0.02;
      }
      return false;
    });
    scene.setAnnotations(active.map((a) => ({ bodyId: experiment.bodies[0].id, text: a.text })));
  }

  _buildControls(experiment, scene, readout) {
    const controls = makeElement('div', 'controls');
    const values = {};
    const firstBody = experiment.bodies[0];
    const bodies = experiment.bodies;

    (experiment.sliders || []).forEach((slider) => {
      values[slider.id] = slider.default;
      controls.appendChild(
        this._buildSlider(slider, (v) => {
          values[slider.id] = v;
          this._applyLiveSlider(slider, v, scene, bodies);
          this._refreshAnnotations(scene, experiment, values);
        })
      );
      // Apply initial value immediately.
      this._applyLiveSlider(slider, slider.default, scene, bodies);
    });

    this._refreshAnnotations(scene, experiment, values);
    controls.appendChild(this._buildActionButton(experiment, scene, values, firstBody, bodies, readout));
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

  _buildActionButton(experiment, scene, values, firstBody, bodies, readout) {
    const btn = makeElement('button', 'btn btn-primary action-btn');
    btn.textContent = experiment.kind === 'force-accel' ? 'Apply force' : 'Push!';

    // Find the control that drives motion by its `target`, not its id, so the
    // dispatch works for any lesson regardless of how the slider is named.
    const driveSlider = (experiment.sliders || []).find((slider) =>
      ['impulse', 'force', 'throw'].includes(slider.target)
    );

    btn.addEventListener('click', () => {
      scene.reset();
      // re-apply live params after reset
      (experiment.sliders || []).forEach((slider) => this._applyLiveSlider(slider, values[slider.id], scene, bodies));

      const driveValue = driveSlider ? values[driveSlider.id] : 0.03;
      this.deps.sound?.push();
      if (experiment.kind === 'force-accel') {
        scene.setAirFriction(0);
        scene.setConstantForce(firstBody.id, driveValue * CONFIG.physics.forceScale * 1000);
        readout.classList.remove('hidden');
      } else if (experiment.kind === 'action-reaction') {
        scene.applyImpulse(bodies[0].id, -driveValue);
        if (bodies[1]) scene.applyImpulse(bodies[1].id, driveValue);
      } else {
        scene.applyImpulse(firstBody.id, driveValue);
      }
    });

    const resetBtn = makeElement('button', 'btn btn-secondary', 'Reset');
    resetBtn.addEventListener('click', () => {
      scene.clearForces();
      scene.reset();
      (experiment.sliders || []).forEach((slider) => this._applyLiveSlider(slider, values[slider.id], scene, bodies));
    });

    const group = makeElement('div', 'action-group');
    group.append(btn, resetBtn);
    return group;
  }

  _buildSlider(slider, onChange) {
    const wrapper = makeElement('div', 'slider-control');
    const label = makeElement('label', null, slider.label);
    const value = makeElement('span', 'slider-value', String(slider.default));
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
    wrapper.append(label, input);
    return wrapper;
  }

  _updateReadout(readout, rows, experiment) {
    if (experiment.kind !== 'force-accel') return;
    const r = rows[0];
    if (!r) return;
    readout.innerHTML = '';
    readout.appendChild(makeElement('span', 'readout-item', `acceleration ≈ ${r.acceleration.toFixed(4)}`));
    readout.appendChild(makeElement('span', 'readout-item', `speed ≈ ${r.speed.toFixed(2)}`));
  }

  _buildProportionality(steps) {
    const wrapper = makeElement('div', 'proportionality');
    wrapper.appendChild(makeElement('h4', 'prop-heading', 'Build the law, step by step'));
    steps.forEach((step) => {
      const card = makeElement('div', 'prop-card');
      card.appendChild(makeElement('p', 'prop-title', step.title));
      card.appendChild(makeElement('p', 'prop-insight', step.insight));
      wrapper.appendChild(card);
    });
    return wrapper;
  }

  // --- discovery + visuals + challenge --------------------------------

  _buildDiscovery(act, index) {
    const block = makeElement('div', 'discovery-block hidden');
    const discovery = act.discovery;

    block.appendChild(makeElement('h3', 'block-heading', 'The Discovery'));
    const statement = makeElement('blockquote', 'discovery-statement', discovery.statement);
    block.appendChild(statement);

    if (discovery.formula) {
      block.appendChild(makeElement('div', 'discovery-formula', discovery.formula.replace(/\\times/g, '×').replace(/\\to/g, '→').replace(/[{}]/g, '')));
    }

    if (discovery.realWorldExample) {
      const rw = makeElement('div', 'real-world');
      rw.appendChild(makeElement('span', 'real-world-label', 'Close to home'));
      rw.appendChild(makeElement('p', null, discovery.realWorldExample));
      block.appendChild(rw);
    }

    if (Array.isArray(discovery.keyTerms) && discovery.keyTerms.length) {
      const terms = makeElement('div', 'key-terms');
      discovery.keyTerms.forEach((t) => {
        const card = makeElement('div', 'term-card');
        card.appendChild(makeElement('span', 'term-name', t.term));
        card.appendChild(makeElement('span', 'term-def', t.definition));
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
    const card = makeElement('div', 'application-card');
    card.appendChild(makeElement('span', 'application-label', 'Where you meet this law in Kenya'));
    card.appendChild(makeElement('h4', 'application-title', application.title));
    if (application.scenario) card.appendChild(makeElement('p', 'application-scenario', application.scenario));
    if (application.explanation) {
      card.appendChild(makeElement('p', 'application-explanation', application.explanation));
    }
    if (application.takeaway) card.appendChild(makeElement('p', 'application-takeaway', application.takeaway));
    return card;
  }

  _buildInfographic(infographic) {
    const card = makeElement('div', 'infographic');
    card.appendChild(makeElement('p', 'infographic-headline', infographic.headline));
    if (infographic.tagline) card.appendChild(makeElement('p', 'infographic-tagline', infographic.tagline));
    if (infographic.keyStat) {
      const stat = makeElement('div', 'infographic-stat');
      stat.appendChild(makeElement('span', 'infographic-stat-value', infographic.keyStat.value));
      stat.appendChild(makeElement('span', 'infographic-stat-caption', infographic.keyStat.caption));
      card.appendChild(stat);
    }
    if (Array.isArray(infographic.points)) {
      const list = makeElement('ul', 'infographic-points');
      infographic.points.forEach((p) => list.appendChild(makeElement('li', null, p)));
      card.appendChild(list);
    }
    if (infographic.example) card.appendChild(makeElement('p', 'infographic-example', infographic.example));
    return card;
  }

  _buildDiagram(diagram, actId) {
    const wrapper = makeElement('div', 'diagram-block');
    wrapper.appendChild(makeElement('h4', 'diagram-title', diagram.title || 'Diagram'));
    const target = makeElement('div', 'diagram-target');
    wrapper.appendChild(target);
    this.deps.renderDiagram(diagram.code, target, actId);
    return wrapper;
  }

  _buildChallenge(act, index) {
    const wrapper = makeElement('div', 'challenge-block');
    const cfg = act.challenge;
    wrapper.appendChild(makeElement('h3', 'block-heading', `Challenge — ${cfg.title}`));
    wrapper.appendChild(makeElement('p', 'block-desc', cfg.description));

    const canvasContainer = makeElement('div', 'canvas-container');
    wrapper.appendChild(canvasContainer);
    const uiContainer = makeElement('div', 'challenge-ui');
    wrapper.appendChild(uiContainer);

    const continueBtn = makeElement('button', 'btn btn-primary continue-btn hidden', 'Continue the journey →');
    continueBtn.addEventListener('click', () => this._advance());
    wrapper.appendChild(continueBtn);

    const scene = this.deps.createScene(canvasContainer, { gravityY: cfg.gravityY });
    this.sceneRecords.push({ scene, actIndex: index });
    const challenge = this.deps.createChallenge(uiContainer, scene, cfg, () => {
      continueBtn.classList.remove('hidden');
    });
    this.challenges.push(challenge);
    challenge.start();

    // Let the student skip ahead even if they can't win (never trap them).
    const skip = makeElement('button', 'btn btn-secondary skip-btn', 'Skip challenge');
    skip.addEventListener('click', () => continueBtn.classList.remove('hidden'));
    wrapper.appendChild(skip);
    return wrapper;
  }

  destroy() {
    this.sceneRecords.forEach(({ scene }) => scene.destroy && scene.destroy());
    this.challenges.forEach((c) => c.destroy && c.destroy());
  }
}

export default LessonRenderer;
