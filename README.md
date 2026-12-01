# Zoning Literacy Assistant

A tool that answers plain-language zoning questions and checks specific sites for compliance, grounded entirely in a real bylaw excerpt: every answer traces back through retrieval, synthesis, and an independent verification pass, cites the exact clause it used, and says "not covered" instead of guessing when the excerpt doesn't address something. It's agentic in a specific, checkable sense: each stage is a separate model call with a narrow job, not one call trusted to do everything at once, and every answer keeps a traceable record of which clauses it retrieved and what its own reviewer flagged, so uncertainty is shown, not hidden.

**Try it live:** [romanjahandideh.github.io/zoning-literacy-assistant](https://romanjahandideh.github.io/zoning-literacy-assistant/), or open `index.html` locally (see "Run it locally" below).

## How to test it

You'll need your own Anthropic API key (pasted into the page, sent directly to Anthropic, never to this site or stored anywhere, see "Tech" below).

1. **A grounded answer.** Click the example question *"Can I build a duplex on a 33 foot wide lot?"* You should see a green "grounded in the excerpt" badge, a plain-language answer, the exact clause quotes it used, and a trace line showing which clause numbers were retrieved and that verification found no gaps.
2. **An honest refusal.** Click *"How many storeys can a laneway house have?"* The bylaw excerpt mentions laneway houses but deliberately doesn't detail their height, so this should come back with an orange "not covered" badge instead of a guessed number, that's the behavior the whole project is built to demonstrate.
3. **Structured compliance.** Switch to the "Check my site" tab, enter a lot width and depth (the defaults are a real Vancouver lot size), and click "Check compliance." You should get a plain-language summary plus a data table (unit-count tier, setbacks, buildable footprint, FSR, estimated floors and GFA), each line citing a clause number. Toggle the rental-bonus checkbox and re-run, the FSR and resulting floor count should change, that's the bylaw's actual conditional rule (0.70 base, rising to 1.00), not a fixed number.

## Why this, specifically

A lot of "AI reads zoning" demos are really design tools: useful once you already know what a setback or an FSR is. But improving regulatory literacy also means serving someone who doesn't, a homeowner wondering if they can add a unit, a renter trying to understand what's changing on their block. That's a different interface than sliders and a 3D model: it's a question and a trustworthy answer.

So this is deliberately not a generator. It's a two-part system: grounded question answering, and structured site compliance.

## Ask a question: retrieve, answer, verify

Each question runs through three separate model calls, not one:

1. **Retrieval.** Claude sees only the *titles* of the bylaw's clauses, not their text, and picks which clause IDs are relevant to the question, including clauses that interact with each other (a question about unit count also needs the lot-threshold clause, for instance). If nothing looks relevant, the pipeline stops here and reports "not covered", no wasted synthesis call, no risk of the model reaching for outside knowledge to fill the gap.
2. **Synthesis.** A second call sees only the *full text* of the retrieved clauses (not the whole document) and answers from that, quoting the exact sentences it used.
3. **Verification.** A third, independent call checks the answer against its own quotes, and separately checks the *full list* of clause titles against what was actually retrieved, flagging if a clause that should have been considered was missed. This is the reviewer-agent pattern applied to a question instead of a design proposal.

Every answer shows its trace: which clauses were retrieved, and what verification found. One of the built-in example questions asks about laneway house height, which the excerpt deliberately doesn't detail, so you can watch the pipeline correctly return "not covered" instead of a plausible-sounding number.

## Check my site: deterministic compliance, AI narration

The second tab takes a specific lot (width, depth, whether a unit will be secured rental) and produces a structured feasibility report. The arithmetic, which unit-count tier the lot qualifies for, the buildable footprint after setbacks, floors allowed by FSR, estimated gross floor area, is computed **directly in code** from the bylaw's real numeric thresholds, the same rectangle setback/FAR logic used in the [parametric massing generator](https://github.com/RomanJahandideh/parametric-massing-generator). Claude never does the math; it's handed the already-computed numbers and asked only to narrate them in plain language with clause citations. That split matters: an LLM asked to do zoning arithmetic from scratch can get it wrong in ways that are hard to catch, deterministic code either has a bug you can test for, or it doesn't.

## Knowledge base

The built-in excerpt is the City of Vancouver's **R1-1 (Residential Inclusive)** district, the multiplex zoning that replaced single-family-only RS zoning citywide in November 2023, base provisions only: permitted uses, unit-count thresholds by frontage and lot area, setbacks, height, floor space ratio (including the conditional FSR bonus for secured rental), building dimensions, outdoor space, parking, and tree retention. It's structured as ten individually addressable clauses, not one flat block of text, specifically so retrieval can work on it. It's simplified and may not reflect the current official bylaw, this is a demo, not planning or legal advice.

## Tech

- Plain JavaScript, no framework, no build step
- Calls Claude directly from the browser using **your own Anthropic API key**, via the `anthropic-dangerous-direct-browser-access` header, the documented "bring your own key" pattern for client-side apps. The key is kept in your browser's localStorage only, never sent anywhere but directly to Anthropic, and never touches this site, there is no backend, it's a static page.
- A prompt prefill (`{`) forces a bare JSON object back from the model on every call, retrieval, synthesis, verification, and narration alike, parsed and rendered directly, no free-form text to sanitize
- Tested without a real API key (tests added to this repository in December 2026):
  - `npm test`: deterministic tests of the knowledge base and `computeFeasibility` (worked 10 m x 37 m example, the FSR 0.70 to 1.00 rental branch, inclusive unit-count thresholds, the 3-storey cap, and lots too shallow for the setbacks).
  - `npm run test:pipeline`: request-interception tests that run the real page in Chromium and answer each API call with a scripted response, covering the grounded retrieve/answer/verify path, the one-call "not covered" short-circuit, discarding non-existent clause ids, verifier warnings, a failed verification that still shows the answer, API errors and malformed model output, the site check sending its computed numbers unchanged, and the key being sent only to api.anthropic.com. These test the pipeline's logic, not the quality of a real model's answers.
- Known limitations, kept as they are and covered by tests: the site check asks for an API key before running even its deterministic arithmetic, and if the narration call fails the computed table is not shown.

## Run it locally

No build step. Serve the folder and open `index.html`:

```
npx serve .
```

## Licence

MIT, for Roman Jahandideh's original code and documentation only. City of Vancouver data and regulatory content,
and third-party libraries, keep their own terms and attribution; see [LICENSE](LICENSE) for the full scope.
