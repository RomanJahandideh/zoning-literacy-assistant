// Loads the knowledge base and the deterministic feasibility function from main.js
// (which otherwise needs a browser DOM) by evaluating the exact source text. No logic is copied.
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
function slice(from, to) {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`marker not found: ${from} / ${to}`);
  return src.slice(a, b);
}
const kb = slice('var CLAUSES', 'document.getElementById("bylaw-box")');
const clauseById = slice('function clauseById', '\n'); // one-line function
const feas = slice('function computeFeasibility', 'var feasBtn');
export const lib = new Function(`${kb}\n${clauseById}\n${feas}\nreturn { CLAUSES, BYLAW_HEADER, BYLAW_FOOTER, clauseById, computeFeasibility };`)();
