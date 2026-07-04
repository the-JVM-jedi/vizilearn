# Newton's Journey

An interactive web experience where a student walks in Isaac Newton's footsteps and
**rediscovers** the three laws of motion — through observation, experimentation, and
playful challenges — rendered in a 3Blue1Brown-inspired dark aesthetic.

Built for the ViziLearn Software Developer assessment.

---

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
```

Other scripts:

```bash
npm run build        # production build (Vite)
npm run preview      # serve the production build
npm test             # run the unit suite
npm run test:coverage # unit suite + coverage (100% on logic modules)
```

The app works fully offline with **zero API keys** — content ships as a hand-crafted
lesson / but in this case I used a one time AI generated content as the assessment instruction dictates. (`src/data/newton-laws.json`). AI generation is an *optional* enhancement (see
[AI generation](#ai-generation)).

---

## What it does (maps to the assessment)

| Assessment requirement | How it's met |
|------------------------|--------------|
| **AI-generated learning material** | A pedagogical system prompt (`src/prompts/system-prompt.txt`) instructs an LLM to emit a structured lesson JSON. The app *renders* that data. A hand-crafted version of the same schema ships as the reliable default. |
| **AI-generated visuals (≥2 types)** | (1) **Mermaid** concept diagrams and (2) **HTML/CSS infographic** cards — both driven by data in the lesson JSON, no image-generation API needed. |
| **Interactive learning** | Real-time **Matter.js** simulations with sliders (friction, force, mass), a **Predict → Observe → Explain** loop (retry a question until you get it right), on-canvas annotations, three playable **challenges**, and a free-play **sandbox**. Lively avatars (faces that track motion, squash-and-stretch, motion trails), synthesised **sound effects** with a mute toggle, and a journey **progress bar**. |

### Pedagogy
- **Rediscovery, not instruction** — the law is never stated first; the student derives it.
- **The student *is* Newton** — a first-person notebook narrative.
- **Stepwise rigour (Euler / 3B1B)** — Act 2 builds `F = ma` as `a ∝ F`, then `a ∝ 1/m`,
  then combines — never a formula from the sky.
- **Play as pedagogy** — each act ends in a physics mini-game.
- Real-world **Kenyan** examples throughout, and each act closes with a
  **practical application** card (matatu seatbelts, a loaded lorry on the Rift
  Valley escarpment, a fisherman's oar on Lake Victoria).

---

## Architecture

The whole system is driven by **one lesson JSON** — the single source of truth. The AI
generates it; every module renders from it. This is the metaprogramming heart:
swap the JSON → different lesson; swap the AI → same JSON; swap the physics engine →
only one file changes.

```
lesson.json ──► content.js (LessonStore, validation)
                    │
   ┌────────────────┼───────────────────────────┐
   ▼                ▼                             ▼
renderer.js     physics.js (Matter.js)      diagrams.js (Mermaid)
   │                │                             
   └──► challenges.js ──► challenge-logic.js (pure rules)
                     └──► physics-core.js (pure mechanics)

app.js orchestrates and INJECTS physics/challenge/diagram factories into the renderer.
```

The five design principles it was built on:

- **DRY** — one `PhysicsScene` class serves all acts, challenges, and the sandbox; one
  lesson JSON; shared CSS design tokens.
- **Orthogonality** — modules never import each other. The renderer imports *config only*;
  concrete engines are injected as factories by `app.js`.
- **Flexibility** — the concept is a parameter. Sliders, bodies, challenge rules are all
  data, not code.
- **Reversibility** — pre-generated JSON means the app never depends on a live API; the AI
  provider is swappable in one file (`ai-service.js`).
- **Metaprogramming** — the renderer doesn't know it teaches Newton's Laws; it renders
  whatever lesson data it's given.

### Layout

```
src/
├── main.js                 # entry → app.init()
├── js/
│   ├── app.js              # orchestrator (the only module that imports the others)
│   ├── config.js           # constants, tokens, AI config          ← 100% tested
│   ├── content.js          # LessonStore + schema validation       ← 100% tested
│   ├── ai-service.js       # provider-agnostic LLM client + fallback← 100% tested
│   ├── physics-core.js     # pure mechanics/geometry (F=ma, etc.)   ← 100% tested
│   ├── challenge-logic.js  # pure win-eval + attempt state machine  ← 100% tested
│   ├── physics.js          # Matter.js PhysicsScene wrapper (glue)
│   ├── challenges.js       # Challenge game loop (glue)
│   ├── diagrams.js         # Mermaid rendering (glue)
│   ├── audio.js            # Web Audio sound-effects engine (glue)
│   ├── renderer.js         # DOM rendering, POE, progressive disclosure (glue)
│   └── __tests__/          # Vitest suites
├── css/                    # design tokens + concern-split styles
├── data/newton-laws.json   # the lesson (single source of truth)
└── prompts/system-prompt.txt
```

---

## Testing

`npm run test:coverage` enforces **100% coverage** (lines/branches/functions/statements)
on the pure-logic modules — the physics maths, challenge rules, content validation, and
AI client — where correctness matters most (86 tests). DOM/canvas glue (renderer, Matter.js
wrapper, Mermaid) is verified in-browser with a headless Chrome smoke test rather than
counted, since asserting on canvas pixels adds little confidence for a lot of mocking.

---

## AI generation

Content generation is off by default. To enable live generation, set `CONFIG.ai.enabled`
to `true` in `src/js/config.js` and provide a key via a Vite env var:

```bash
echo "VITE_AI_KEY=sk-..." > .env.local
```

`ai-service.js` is provider-agnostic (OpenAI / Gemini) and always falls back to the bundled
lesson if a call fails — the app never breaks because of the network.
