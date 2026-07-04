import { describe, it, expect } from 'vitest';
import {
  LessonStore,
  LessonValidationError,
  validateLesson,
} from '../content.js';

// A minimal valid lesson used as a baseline; tests clone + mutate it.
function validLesson() {
  return {
    meta: { concept: 'Newton', title: 'Newton Journey' },
    acts: [
      {
        id: 'act-1',
        title: 'Act One',
        narrative: {
          segments: [
            { type: 'notebook', text: 'hello' },
            {
              type: 'question',
              prompt: 'what?',
              options: [
                { text: 'a', correct: false, feedback: 'no' },
                { text: 'b', correct: true, feedback: 'yes' },
              ],
            },
          ],
        },
        experiment: { kind: 'friction-slide', bodies: [{ id: 'b', shape: 'rectangle', mass: 1 }] },
        discovery: { statement: 'a law' },
        challenge: { type: 'reach-x' },
        diagram: { type: 'mermaid', code: 'graph LR' },
        infographic: { headline: 'h' },
      },
    ],
    sandbox: { title: 'sb' },
  };
}

const clone = (o) => JSON.parse(JSON.stringify(o));

describe('validateLesson', () => {
  it('accepts a well-formed lesson', () => {
    expect(() => validateLesson(validLesson())).not.toThrow();
    expect(validateLesson(validLesson()).acts).toHaveLength(1);
  });

  it.each([
    ['non-object lesson', null],
    ['array lesson', []],
    ['string lesson', 'x'],
  ])('rejects %s', (_label, bad) => {
    expect(() => validateLesson(bad)).toThrow(LessonValidationError);
  });

  it('rejects missing meta', () => {
    const l = clone(validLesson());
    delete l.meta;
    expect(() => validateLesson(l)).toThrow(/meta is required/);
  });

  it('rejects empty concept', () => {
    const l = clone(validLesson());
    l.meta.concept = '';
    expect(() => validateLesson(l)).toThrow(/concept/);
  });

  it('rejects non-array or empty acts', () => {
    const l1 = clone(validLesson());
    l1.acts = 'nope';
    expect(() => validateLesson(l1)).toThrow(/acts must be a non-empty array/);
    const l2 = clone(validLesson());
    l2.acts = [];
    expect(() => validateLesson(l2)).toThrow(/acts must be a non-empty array/);
  });

  it('rejects missing sandbox', () => {
    const l = clone(validLesson());
    delete l.sandbox;
    expect(() => validateLesson(l)).toThrow(/sandbox is required/);
  });
});

describe('validateLesson — act shape', () => {
  it('rejects non-object act', () => {
    const l = clone(validLesson());
    l.acts[0] = 42;
    expect(() => validateLesson(l)).toThrow(/must be an object/);
  });

  it('rejects act without id', () => {
    const l = clone(validLesson());
    l.acts[0].id = '';
    expect(() => validateLesson(l)).toThrow(/id must be/);
  });

  it('rejects act without title', () => {
    const l = clone(validLesson());
    l.acts[0].title = '';
    expect(() => validateLesson(l)).toThrow(/title must be/);
  });

  it('rejects bad narrative.segments', () => {
    const l = clone(validLesson());
    l.acts[0].narrative = {};
    expect(() => validateLesson(l)).toThrow(/segments must be an array/);
  });

  it('rejects missing experiment', () => {
    const l = clone(validLesson());
    delete l.acts[0].experiment;
    expect(() => validateLesson(l)).toThrow(/experiment is required/);
  });

  it('rejects experiment without a bodies array', () => {
    const l = clone(validLesson());
    delete l.acts[0].experiment.bodies;
    expect(() => validateLesson(l)).toThrow(/experiment.bodies must be a non-empty array/);
    const l2 = clone(validLesson());
    l2.acts[0].experiment.bodies = [];
    expect(() => validateLesson(l2)).toThrow(/experiment.bodies must be a non-empty array/);
  });

  it('rejects missing discovery statement', () => {
    const l = clone(validLesson());
    l.acts[0].discovery = {};
    expect(() => validateLesson(l)).toThrow(/discovery.statement is required/);
  });

  it('rejects missing challenge type', () => {
    const l = clone(validLesson());
    l.acts[0].challenge = {};
    expect(() => validateLesson(l)).toThrow(/challenge.type is required/);
  });
});

describe('validateLesson — segment shape', () => {
  it('rejects segment without type', () => {
    const l = clone(validLesson());
    l.acts[0].narrative.segments[0] = { text: 'x' };
    expect(() => validateLesson(l)).toThrow(/type is required/);
  });

  it('rejects text segment without text', () => {
    const l = clone(validLesson());
    l.acts[0].narrative.segments[0] = { type: 'notebook' };
    expect(() => validateLesson(l)).toThrow(/text is required/);
  });

  it('rejects question without prompt', () => {
    const l = clone(validLesson());
    l.acts[0].narrative.segments[1].prompt = '';
    expect(() => validateLesson(l)).toThrow(/prompt is required/);
  });

  it('rejects question with fewer than 2 options', () => {
    const l = clone(validLesson());
    l.acts[0].narrative.segments[1].options = [{ text: 'a', correct: true }];
    expect(() => validateLesson(l)).toThrow(/at least 2 choices/);
  });

  it('rejects question with no correct option', () => {
    const l = clone(validLesson());
    l.acts[0].narrative.segments[1].options = [
      { text: 'a', correct: false },
      { text: 'b', correct: false },
    ];
    expect(() => validateLesson(l)).toThrow(/at least one correct option/);
  });
});

describe('LessonStore', () => {
  it('constructs from a valid lesson and exposes meta/title', () => {
    const s = new LessonStore(validLesson());
    expect(s.meta.concept).toBe('Newton');
    expect(s.title).toBe('Newton Journey');
    expect(s.getActCount()).toBe(1);
    expect(s.getActs()).toHaveLength(1);
  });

  it('falls back to concept when title missing', () => {
    const l = clone(validLesson());
    delete l.meta.title;
    expect(new LessonStore(l).title).toBe('Newton');
  });

  it('throws on invalid lesson at construction', () => {
    expect(() => new LessonStore({})).toThrow(LessonValidationError);
  });

  it('load() uses an injected loader', async () => {
    const s = await LessonStore.load(async () => validLesson());
    expect(s.getActCount()).toBe(1);
  });

  it('getAct returns the matching act and throws otherwise', () => {
    const s = new LessonStore(validLesson());
    expect(s.getAct('act-1').title).toBe('Act One');
    expect(() => s.getAct('nope')).toThrow(/No act with id/);
  });

  it('getActByIndex returns act or throws out of range', () => {
    const s = new LessonStore(validLesson());
    expect(s.getActByIndex(0).id).toBe('act-1');
    expect(() => s.getActByIndex(9)).toThrow(/No act at index/);
  });

  it('exposes experiment/challenge/diagram/infographic/sandbox', () => {
    const s = new LessonStore(validLesson());
    expect(s.getExperiment('act-1').kind).toBe('friction-slide');
    expect(s.getChallenge('act-1').type).toBe('reach-x');
    expect(s.getDiagram('act-1').type).toBe('mermaid');
    expect(s.getInfographic('act-1').headline).toBe('h');
    expect(s.getSandbox().title).toBe('sb');
  });

  it('returns null when diagram/infographic absent', () => {
    const l = clone(validLesson());
    delete l.acts[0].diagram;
    delete l.acts[0].infographic;
    const s = new LessonStore(l);
    expect(s.getDiagram('act-1')).toBeNull();
    expect(s.getInfographic('act-1')).toBeNull();
  });
});
