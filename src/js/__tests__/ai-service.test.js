import { describe, it, expect, vi } from 'vitest';
import {
  fillTemplate,
  stripFences,
  parseLesson,
  buildRequest,
  extractText,
  generateLesson,
  generateLessonOrFallback,
  AIServiceError,
} from '../ai-service.js';

const okResponse = (json) => ({ ok: true, json: async () => json });

describe('fillTemplate', () => {
  it('substitutes all placeholders globally', () => {
    const out = fillTemplate('{{CONCEPT}} for a {{AGE}}yo in {{LOCALE}}. {{CONCEPT}}!', {
      concept: 'Gravity',
      age: 15,
      locale: 'ke',
    });
    expect(out).toBe('Gravity for a 15yo in ke. Gravity!');
  });
});

describe('stripFences', () => {
  it('removes ```json fences', () => {
    expect(stripFences('```json\n{"a":1}\n```')).toBe('{"a":1}');
  });
  it('removes bare ``` fences', () => {
    expect(stripFences('```\n{"a":1}\n```')).toBe('{"a":1}');
  });
  it('leaves unfenced text alone', () => {
    expect(stripFences('{"a":1}')).toBe('{"a":1}');
  });
});

describe('parseLesson', () => {
  it('parses valid (fenced) JSON', () => {
    expect(parseLesson('```json\n{"x":2}\n```')).toEqual({ x: 2 });
  });
  it('throws AIServiceError on invalid JSON', () => {
    expect(() => parseLesson('not json')).toThrow(AIServiceError);
  });
});

describe('buildRequest', () => {
  it('builds an OpenAI request with auth header', () => {
    const { url, options } = buildRequest('openai', {
      model: 'gpt-4o',
      apiKey: 'sk-123',
      prompt: 'hi',
      endpoint: 'https://api.openai.com/v1/chat/completions',
    });
    expect(url).toContain('openai.com');
    expect(options.headers.Authorization).toBe('Bearer sk-123');
    expect(JSON.parse(options.body).model).toBe('gpt-4o');
  });

  it('builds a Gemini request with key in query and model substituted', () => {
    const { url, options } = buildRequest('gemini', {
      model: 'gemini-1.5-pro',
      apiKey: 'g-key',
      prompt: 'hi',
      endpoint: 'https://x/models/{model}:generateContent',
    });
    expect(url).toBe('https://x/models/gemini-1.5-pro:generateContent?key=g-key');
    const body = JSON.parse(options.body);
    expect(body.contents[0].parts[0].text).toBe('hi');
    expect(body.generationConfig.responseMimeType).toBe('application/json');
  });

  it('throws on unknown provider', () => {
    expect(() => buildRequest('claude', {})).toThrow(/Unknown provider/);
  });
});

describe('extractText', () => {
  it('extracts OpenAI content', () => {
    expect(
      extractText('openai', { choices: [{ message: { content: 'X' } }] })
    ).toBe('X');
  });
  it('throws when OpenAI content missing', () => {
    expect(() => extractText('openai', {})).toThrow(/no content/);
  });
  it('extracts Gemini content', () => {
    expect(
      extractText('gemini', { candidates: [{ content: { parts: [{ text: 'Y' }] } }] })
    ).toBe('Y');
  });
  it('throws when Gemini content missing', () => {
    expect(() => extractText('gemini', {})).toThrow(/no content/);
  });
  it('throws on unknown provider', () => {
    expect(() => extractText('nope', {})).toThrow(/Unknown provider/);
  });
});

describe('generateLesson', () => {
  const sysPrompt = 'Make {{CONCEPT}} for {{AGE}} in {{LOCALE}}';

  it('generates a lesson via OpenAI (defaults applied)', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      okResponse({ choices: [{ message: { content: '{"ok":true}' } }] })
    );
    const lesson = await generateLesson({
      concept: 'Newton',
      provider: 'openai',
      systemPrompt: sysPrompt,
      apiKey: 'sk',
      fetchImpl,
    });
    expect(lesson).toEqual({ ok: true });
    const [, options] = fetchImpl.mock.calls[0];
    // default age 15 / locale ke were interpolated into the prompt
    expect(JSON.parse(options.body).messages[0].content).toBe(
      'Make Newton for 15 in ke'
    );
    expect(options.signal).toBeUndefined();
  });

  it('honours explicit provider/model/endpoint/age/locale and passes a signal', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      okResponse({ candidates: [{ content: { parts: [{ text: '{"g":1}' }] } }] })
    );
    const controller = new AbortController();
    const lesson = await generateLesson({
      concept: 'Waves',
      provider: 'gemini',
      model: 'gemini-x',
      endpoint: 'https://h/models/{model}:go',
      age: 12,
      locale: 'ug',
      apiKey: 'k',
      systemPrompt: sysPrompt,
      fetchImpl,
      signal: controller.signal,
    });
    expect(lesson).toEqual({ g: 1 });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toContain('gemini-x');
    expect(options.signal).toBe(controller.signal);
    expect(JSON.parse(options.body).contents[0].parts[0].text).toBe(
      'Make Waves for 12 in ug'
    );
  });

  it('throws when no API key given', async () => {
    await expect(
      generateLesson({ concept: 'x', systemPrompt: sysPrompt, fetchImpl: vi.fn() })
    ).rejects.toThrow(/API key is required/);
  });

  it('throws when the HTTP response is not ok', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    await expect(
      generateLesson({
        concept: 'x',
        systemPrompt: sysPrompt,
        apiKey: 'sk',
        fetchImpl,
      })
    ).rejects.toThrow(/status 500/);
  });
});

describe('generateLessonOrFallback', () => {
  it('returns the generated lesson on success', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      okResponse({ choices: [{ message: { content: '{"live":1}' } }] })
    );
    const result = await generateLessonOrFallback(
      { concept: 'x', provider: 'openai', systemPrompt: 's', apiKey: 'sk', fetchImpl },
      () => ({ fallback: true })
    );
    expect(result).toEqual({ live: 1 });
  });

  it('falls back when generation throws', async () => {
    const result = await generateLessonOrFallback(
      { concept: 'x', systemPrompt: 's', fetchImpl: vi.fn() }, // no key -> throws
      () => ({ fallback: true })
    );
    expect(result).toEqual({ fallback: true });
  });
});
