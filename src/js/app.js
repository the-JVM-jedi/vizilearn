// ============================================================
// APP — the orchestrator. The ONLY module that imports the others.
// It loads content, injects concrete implementations into the
// renderer, and drives the top-level flow. Everything else stays
// orthogonal and unaware of each other.
// ============================================================

import { CONFIG } from './config.js';
import { LessonStore } from './content.js';
import { generateLessonOrFallback } from './ai-service.js';
import { PhysicsScene } from './physics.js';
import { Challenge } from './challenges.js';
import { renderDiagram } from './diagrams.js';
import { LessonRenderer } from './renderer.js';
import { sound } from './audio.js';
import fallbackLesson from '../data/newton-laws.json';

const $ = (sel) => document.querySelector(sel);

/** Obtain the lesson data: live AI if enabled+keyed, else bundled JSON. */
async function loadLessonData() {
  const key = import.meta.env && import.meta.env.VITE_AI_KEY;
  if (CONFIG.ai.enabled && key) {
    let systemPrompt = '';
    try {
      systemPrompt = await (await fetch(CONFIG.ai.systemPromptUrl)).text();
    } catch {
      return fallbackLesson;
    }
    return generateLessonOrFallback(
      {
        concept: fallbackLesson.meta.concept,
        systemPrompt,
        apiKey: key,
        fetchImpl: (u, o) => fetch(u, o),
      },
      () => fallbackLesson
    );
  }
  return fallbackLesson;
}

/** Renderer dependency bundle — the wiring seam for reversibility. */
const deps = {
  createScene: (container, opts) => new PhysicsScene(container, opts),
  createChallenge: (container, scene, config, onWin) =>
    new Challenge(container, scene, config, onWin, sound),
  renderDiagram,
  sound,
};

/** A slim progress bar pinned to the top of the viewport. */
function createProgressBar() {
  const track = document.createElement('div');
  track.className = 'progress-track';
  const fill = document.createElement('div');
  fill.className = 'progress-fill';
  track.appendChild(fill);
  document.body.appendChild(track);
  return fill;
}

const PRESENTATIONS = ['notebook', 'blueprint'];

/**
 * Swap the active presentation skin. This is a pure CSS class toggle — no
 * re-render — so switching mid-lesson never loses the learner's progress
 * (answered questions, act position, challenge attempts all survive).
 */
function applyPresentation(name) {
  PRESENTATIONS.forEach((p) => document.body.classList.remove(`presentation-${p}`));
  document.body.classList.add(`presentation-${name}`);
}

/**
 * A floating button that lets the learner switch, on their own accord,
 * between the two presentations of the identical lesson data. The lesson
 * JSON's meta.presentation sets which one opens first — the "director's"
 * default choice — but the learner is always free to switch it themselves.
 */
function createPresentationToggle(initial) {
  const labels = { notebook: '📓 Notebook', blueprint: '📐 Blueprint' };
  let current = initial;
  const button = document.createElement('button');
  button.className = 'presentation-toggle';
  button.setAttribute('aria-label', 'Switch presentation style');
  button.textContent = labels[current];
  button.addEventListener('click', () => {
    current = current === 'notebook' ? 'blueprint' : 'notebook';
    applyPresentation(current);
    button.textContent = labels[current];
    sound.click();
  });
  document.body.appendChild(button);
  return button;
}

/** A floating button that lets the learner mute/unmute the sound effects. */
function createSoundToggle() {
  const button = document.createElement('button');
  button.className = 'sound-toggle';
  button.setAttribute('aria-label', 'Toggle sound');
  button.textContent = '🔊';
  button.addEventListener('click', () => {
    sound.unlock();
    const muted = sound.toggleMute();
    button.textContent = muted ? '🔇' : '🔊';
    if (!muted) sound.click();
  });
  document.body.appendChild(button);
}

function initSandbox(store) {
  const section = $('#sandbox-section');
  const container = $('#sandbox-canvas-container');
  const controlsEl = $('#sandbox-controls');
  const sandbox = store.getSandbox();
  section.classList.remove('hidden');

  const scene = new PhysicsScene(container, { gravityY: sandbox.gravityY });
  const bodyDef = sandbox.availableBodies[0];
  scene.loadBodies([{ ...bodyDef, id: 'sb-1', x: 200, y: 300 }]);
  if (sandbox.annotations) {
    scene.setAnnotations([{ bodyId: 'sb-1', text: 'Push me — watch inertia!' }]);
  }
  scene.run();

  const values = {};
  controlsEl.innerHTML = '';
  (sandbox.sliders || []).forEach((slider) => {
    values[slider.id] = slider.default;
    const wrap = document.createElement('div');
    wrap.className = 'slider-control';
    const label = document.createElement('label');
    label.textContent = slider.label;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = slider.min;
    input.max = slider.max;
    input.step = slider.step;
    input.value = slider.default;
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      values[slider.id] = v;
      if (slider.target === 'friction') scene.setAirFriction(v);
    });
    if (slider.target === 'friction') scene.setAirFriction(slider.default);
    label.appendChild(input);
    wrap.appendChild(label);
    controlsEl.appendChild(wrap);
  });

  const pushBtn = document.createElement('button');
  pushBtn.className = 'btn btn-primary';
  pushBtn.textContent = 'Push';
  pushBtn.addEventListener('click', () => scene.applyImpulse('sb-1', values.push ?? 0.03));
  controlsEl.appendChild(pushBtn);
}

export async function init() {
  const loading = $('#loading-screen');
  const app = $('#app');

  let store;
  try {
    const data = await loadLessonData();
    store = new LessonStore(data);
  } catch (err) {
    loading.querySelector('.loading-subtitle').textContent =
      'Could not load the lesson. Please refresh.';
    // eslint-disable-next-line no-console
    console.error(err);
    return;
  }

  // Reveal the app shell.
  setTimeout(() => {
    loading.classList.add('fade-out');
    app.classList.remove('hidden');
    setTimeout(() => loading.classList.add('hidden'), CONFIG.timing.fadeOut);
  }, CONFIG.timing.loadingMin);

  createSoundToggle();
  const progressFill = createProgressBar();
  const initialPresentation = PRESENTATIONS.includes(store.meta.presentation)
    ? store.meta.presentation
    : 'notebook';
  applyPresentation(initialPresentation);
  createPresentationToggle(initialPresentation);

  const renderer = new LessonRenderer(store, $('#acts-container'), deps);
  // Progress spans the acts plus a final step for the sandbox/finish.
  renderer.onActChange = (index, total) => {
    progressFill.style.width = `${((index + 1) / (total + 1)) * 100}%`;
  };
  renderer.onAllActsComplete = () => {
    initSandbox(store);
    progressFill.style.width = '100%';
    $('#completion-section').classList.remove('hidden');
    $('#sandbox-section').scrollIntoView({ behavior: 'smooth' });
  };

  $('#btn-begin').addEventListener('click', () => {
    sound.unlock(); // first user gesture — unlock audio, then play a soft cue
    sound.reveal();
    $('#hero').classList.add('hidden');
    renderer.render();
  });

  $('#btn-restart').addEventListener('click', () => window.location.reload());

  return { store, renderer };
}

export default init;
