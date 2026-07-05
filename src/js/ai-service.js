// ============================================================
// AI SERVICE — generates a lesson JSON from a concept.
// Provider-agnostic (OpenAI / Gemini). Fully injectable: the
// fetch implementation is passed in, so this module is pure,
// testable, and never a hard dependency (reversibility).
// Imports config only.
// ============================================================

import { CONFIG } from './config.js';

export class AIServiceError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AIServiceError';
  }
}

/** Substitute {{CONCEPT}}, {{AGE}}, {{LOCALE}} in a prompt template. */
export function fillTemplate(template, { concept, age, locale }) {
  return template
    .replace(/\{\{CONCEPT\}\}/g, concept)
    .replace(/\{\{AGE\}\}/g, String(age))
    .replace(/\{\{LOCALE\}\}/g, locale);
}

/** Strip markdown code fences an LLM may wrap around JSON. */
export function stripFences(text) {
  return text
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
}

/** Parse LLM output text into a lesson object. Throws on invalid JSON. */
export function parseLesson(text) {
  const cleaned = stripFences(text);
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new AIServiceError('AI returned text that was not valid JSON.');
  }
}

/**
 * Build the HTTP request for a provider.
 * Returns { url, options } ready to hand to fetch.
 */
export function buildRequest(provider, { model, apiKey, prompt, endpoint }) {
  if (provider === 'openai') {
    return {
      url: endpoint,
      options: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          response_format: { type: 'json_object' },
        }),
      },
    };
  }
  if (provider === 'gemini') {
    const url = `${endpoint.replace('{model}', model)}?key=${apiKey}`;
    return {
      url,
      options: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      },
    };
  }
  throw new AIServiceError(`Unknown provider "${provider}".`);
}

/** Pull the generated text out of a provider's JSON response. */
export function extractText(provider, json) {
  if (provider === 'openai') {
    const text = json?.choices?.[0]?.message?.content;
    if (!text) throw new AIServiceError('OpenAI response had no content.');
    return text;
  }
  if (provider === 'gemini') {
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new AIServiceError('Gemini response had no content.');
    return text;
  }
  throw new AIServiceError(`Unknown provider "${provider}".`);
}

/**
 * Generate a lesson for a concept by calling an LLM.
 * @param {object} opts
 * @param {string} opts.concept
 * @param {string} opts.systemPrompt  raw template (with {{CONCEPT}} etc.)
 * @param {string} opts.apiKey
 * @param {function} opts.fetchImpl    (url, options) => Promise<Response>
 * @param {string} [opts.provider]     defaults to CONFIG.ai.provider
 * @param {number} [opts.age]
 * @param {string} [opts.locale]
 * @param {AbortSignal} [opts.signal]
 * @returns {Promise<object>} parsed lesson (NOT yet validated by LessonStore)
 */
export async function generateLesson(opts) {
  const provider = opts.provider || CONFIG.ai.provider;
  const model = opts.model || CONFIG.ai.models[provider];
  const endpoint = opts.endpoint || CONFIG.ai.endpoints[provider];
  const age = opts.age ?? 15;
  const locale = opts.locale ?? 'ke';

  if (!opts.apiKey) {
    throw new AIServiceError('An API key is required to generate a lesson.');
  }

  const prompt = fillTemplate(opts.systemPrompt, {
    concept: opts.concept,
    age,
    locale,
  });

  const { url, options } = buildRequest(provider, {
    model,
    apiKey: opts.apiKey,
    prompt,
    endpoint,
  });
  if (opts.signal) {
    options.signal = opts.signal;
  }

  const response = await opts.fetchImpl(url, options);
  if (!response.ok) {
    throw new AIServiceError(`AI request failed with status ${response.status}.`);
  }
  const json = await response.json();
  const text = extractText(provider, json);
  return parseLesson(text);
}

/**
 * Reversibility helper: try to generate live; on ANY failure fall back to a
 * loader (e.g. the bundled newton-laws.json). Guarantees the app has content.
 */
export async function generateLessonOrFallback(opts, fallbackLoader) {
  try {
    return await generateLesson(opts);
  } catch {
    return fallbackLoader();
  }
}

export default generateLesson;
