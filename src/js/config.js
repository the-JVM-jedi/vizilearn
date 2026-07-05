// ============================================================
// CONFIG — single source of constants for the whole app.
// Imported by everything; imports nothing (orthogonality root).
// ============================================================

export const CONFIG = {
  // --- Lesson data source ---
  lessonDataUrl: '/src/data/newton-laws.json',

  // --- AI generation (opt-in; app works fully without it) ---
  ai: {
    enabled: false, // flip to true + supply a key to generate live
    provider: 'openai', // 'openai' | 'gemini'
    // Keys are read from Vite env at runtime (import.meta.env) in ai-service;
    // never hard-code secrets here.
    models: {
      openai: 'gpt-4o',
      gemini: 'gemini-3.5-flash',
    },
    endpoints: {
      openai: 'https://api.openai.com/v1/chat/completions',
      gemini:
        'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
    },
    systemPromptUrl: '/src/prompts/system-prompt.txt',
    timeoutMs: 45000,
  },

  // --- Palette (mirrors CSS custom properties so canvas can use them) ---
  colors: {
    bgPrimary: '#0b0b1a',
    bgSurface: '#1a1a36',
    textPrimary: '#e8e6f0',
    textSecondary: '#9b97b0',
    accentGold: '#f5a623',
    accentBlue: '#58a6ff',
    accentTeal: '#3ecfb4',
    accentRed: '#ff6b6b',
    accentGreen: '#69db7c',
  },

  // --- Physics defaults (Matter.js world units) ---
  physics: {
    canvasWidth: 800,
    canvasHeight: 400,
    // Matter.js gravity.y; 0 for top-down "table" scenes, ~1 for gravity scenes.
    gravityY: 0,
    // Pixels per metre — used to translate slider "real" values to sim scale.
    pixelsPerMetre: 40,
    groundY: 340, // y of the floor surface in gravity scenes
    // Scale factor applied to slider "force" values before feeding Matter forces.
    forceScale: 0.001,
    velocityArrowScale: 4, // px per unit velocity, for the drawn arrow
    // Slider "impulse" values are multiplied by this before becoming a launch
    // velocity (Δv = impulse · impulseScale / mass).
    impulseScale: 1000,
    // Launch velocity is clamped to this many px/step so a hard push can never
    // exceed the containment walls' thickness and tunnel out of the world.
    maxLaunchSpeed: 30,
  },

  // --- Timing (ms) ---
  timing: {
    loadingMin: 600,
    revealStagger: 120,
    fadeOut: 600,
  },
};

export default CONFIG;
