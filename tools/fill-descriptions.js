// Fills EMPTY menu descriptions in index.html from tools/menu-descriptions.json.
//   node tools/fill-descriptions.js           fill the empty fields, then report
//   node tools/fill-descriptions.js --check   report only (exit 1 if a product still lacks a description)
// description = English, descriptionAr = Arabic (both shown under the name in the detail sheet).
// A field that already has text is NEVER changed, so any later edit made on the menu stays.
// New products: add an entry (en / ar) to menu-descriptions.json and run this again; until then
// they are listed as missing. Entries with "review" are deliberately left empty (ambiguous names).
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'index.html');
const SOURCE = JSON.parse(fs.readFileSync(path.join(__dirname, 'menu-descriptions.json'), 'utf8'));
const check = process.argv.includes('--check');

const html = fs.readFileSync(FILE, 'utf8');
const start = html.indexOf('const products = [');
const end = html.indexOf('\n];', start);
if (start < 0 || end < 0) throw new Error('products array not found in index.html');
const head = html.slice(0, start);
const body = html.slice(start, end);
const tail = html.slice(end);

const filled = { en: [], ar: [] };
const review = [];
const missing = [];
const out = body.split('\n').map((line) => {
  const m = /^(\s*)(\{"id":.*\})(,?)\s*$/.exec(line);
  if (!m) return line;
  const p = JSON.parse(m[2]);
  const src = SOURCE[p.id] || {};
  const has = (v) => typeof v === 'string' && v.trim() !== '';
  let changed = false;
  const next = {};
  for (const [k, v] of Object.entries(p)) {
    next[k] = v;
    if (k === 'description') {
      if (!has(v) && has(src.en)) { next.description = src.en; filled.en.push(p.id); changed = true; }
      if (!has(p.descriptionAr) && has(src.ar)) { next.descriptionAr = src.ar; filled.ar.push(p.id); changed = true; }
      else if (has(p.descriptionAr)) next.descriptionAr = p.descriptionAr;
    }
  }
  if (!('description' in p) && (has(src.en) || has(src.ar))) {
    if (has(src.en)) { next.description = src.en; filled.en.push(p.id); }
    if (has(src.ar) && !has(p.descriptionAr)) { next.descriptionAr = src.ar; filled.ar.push(p.id); }
    changed = true;
  }
  const final = changed ? next : p;
  if (src.review && (!has(final.description) || !has(final.descriptionAr))) review.push(`${p.id} — ${src.review}`);
  else if (!has(final.description) || !has(final.descriptionAr))
    missing.push(`${p.id} (${p.name}): ${!has(final.description) ? 'English ' : ''}${!has(final.descriptionAr) ? 'Arabic' : ''}`.trim());
  return changed && !check ? m[1] + JSON.stringify(final) + m[3] : line;
});

if (!check && (filled.en.length || filled.ar.length)) fs.writeFileSync(FILE, head + out.join('\n') + tail);
console.log(`${check ? 'Would fill' : 'Filled'}: ${filled.en.length} English, ${filled.ar.length} Arabic description(s).`);
if (review.length) console.log(`\nNeeds Marinette's review (left empty on purpose):\n  ${review.join('\n  ')}`);
if (missing.length) console.log(`\nNo text yet (add to tools/menu-descriptions.json):\n  ${missing.join('\n  ')}`);
if (check && (filled.en.length || filled.ar.length || missing.length)) process.exitCode = 1;
