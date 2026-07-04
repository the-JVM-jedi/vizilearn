// ============================================================
// CONTENT — the lesson data model.
// Loads a lesson JSON, validates its shape, and exposes typed
// accessors. Every other module reads the lesson through this.
// Pure logic: no DOM, no network (loading is injected).
// ============================================================

/** Error thrown when a lesson JSON fails validation. */
export class LessonValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LessonValidationError';
  }
}

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNonEmptyString = (v) => typeof v === 'string' && v.length > 0;

/**
 * Validate a lesson object. Throws LessonValidationError on the first
 * structural problem found. Returns the lesson unchanged on success.
 */
export function validateLesson(lesson) {
  if (!isObject(lesson)) {
    throw new LessonValidationError('Lesson must be an object.');
  }
  if (!isObject(lesson.meta)) {
    throw new LessonValidationError('Lesson.meta is required.');
  }
  if (!isNonEmptyString(lesson.meta.concept)) {
    throw new LessonValidationError('meta.concept must be a non-empty string.');
  }
  if (!Array.isArray(lesson.acts) || lesson.acts.length === 0) {
    throw new LessonValidationError('Lesson.acts must be a non-empty array.');
  }

  lesson.acts.forEach((act, i) => validateAct(act, i));

  if (!isObject(lesson.sandbox)) {
    throw new LessonValidationError('Lesson.sandbox is required.');
  }
  return lesson;
}

function validateAct(act, index) {
  const where = `acts[${index}]`;
  if (!isObject(act)) {
    throw new LessonValidationError(`${where} must be an object.`);
  }
  if (!isNonEmptyString(act.id)) {
    throw new LessonValidationError(`${where}.id must be a non-empty string.`);
  }
  if (!isNonEmptyString(act.title)) {
    throw new LessonValidationError(`${where}.title must be a non-empty string.`);
  }
  if (!isObject(act.narrative) || !Array.isArray(act.narrative.segments)) {
    throw new LessonValidationError(`${where}.narrative.segments must be an array.`);
  }
  act.narrative.segments.forEach((seg, j) =>
    validateSegment(seg, `${where}.narrative.segments[${j}]`)
  );
  if (!isObject(act.experiment)) {
    throw new LessonValidationError(`${where}.experiment is required.`);
  }
  if (!Array.isArray(act.experiment.bodies) || act.experiment.bodies.length === 0) {
    throw new LessonValidationError(`${where}.experiment.bodies must be a non-empty array.`);
  }
  if (!isObject(act.discovery) || !isNonEmptyString(act.discovery.statement)) {
    throw new LessonValidationError(`${where}.discovery.statement is required.`);
  }
  if (!isObject(act.challenge) || !isNonEmptyString(act.challenge.type)) {
    throw new LessonValidationError(`${where}.challenge.type is required.`);
  }
}

function validateSegment(seg, where) {
  if (!isObject(seg) || !isNonEmptyString(seg.type)) {
    throw new LessonValidationError(`${where}.type is required.`);
  }
  if (seg.type === 'question') {
    if (!isNonEmptyString(seg.prompt)) {
      throw new LessonValidationError(`${where}.prompt is required for a question.`);
    }
    if (!Array.isArray(seg.options) || seg.options.length < 2) {
      throw new LessonValidationError(`${where}.options must have at least 2 choices.`);
    }
    if (!seg.options.some((o) => isObject(o) && o.correct === true)) {
      throw new LessonValidationError(`${where} must have at least one correct option.`);
    }
  } else if (!isNonEmptyString(seg.text)) {
    throw new LessonValidationError(`${where}.text is required.`);
  }
}

/**
 * Wraps a validated lesson and provides safe, intention-revealing getters.
 */
export class LessonStore {
  constructor(lesson) {
    this.lesson = validateLesson(lesson);
  }

  /**
   * Build a store by loading JSON through an injected loader function.
   * The loader is any () => Promise<object> (fetch wrapper, import, etc.),
   * which keeps this module free of network/DOM concerns.
   */
  static async load(loader) {
    const data = await loader();
    return new LessonStore(data);
  }

  get meta() {
    return this.lesson.meta;
  }

  get title() {
    return this.meta.title || this.meta.concept;
  }

  getActs() {
    return this.lesson.acts;
  }

  getActCount() {
    return this.lesson.acts.length;
  }

  getAct(id) {
    const act = this.lesson.acts.find((a) => a.id === id);
    if (!act) {
      throw new LessonValidationError(`No act with id "${id}".`);
    }
    return act;
  }

  getActByIndex(index) {
    const act = this.lesson.acts[index];
    if (!act) {
      throw new LessonValidationError(`No act at index ${index}.`);
    }
    return act;
  }

  getExperiment(id) {
    return this.getAct(id).experiment;
  }

  getChallenge(id) {
    return this.getAct(id).challenge;
  }

  getDiagram(id) {
    return this.getAct(id).diagram || null;
  }

  getInfographic(id) {
    return this.getAct(id).infographic || null;
  }

  getSandbox() {
    return this.lesson.sandbox;
  }
}

export default LessonStore;
