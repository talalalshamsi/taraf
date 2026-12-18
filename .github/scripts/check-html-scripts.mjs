// Extracts inline <script> blocks from HTML files and checks their syntax with `node --check`.
// JSON script blocks (application/json, application/ld+json, importmap) are validated with JSON.parse.
// Usage: node check-html-scripts.mjs file1.html file2.html ...
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.log('No HTML files found to check.');
  process.exit(0);
}

const tmp = mkdtempSync(join(tmpdir(), 'html-js-'));
const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const JS_TYPES = new Set(['', 'text/javascript', 'application/javascript', 'module']);
const JSON_TYPES = new Set(['application/json', 'application/ld+json', 'importmap']);
let failures = 0;
let checked = 0;

for (const file of files) {
  const html = readFileSync(file, 'utf8');
  let match;
  let index = 0;
  while ((match = scriptRe.exec(html)) !== null) {
    const [, attrs, body] = match;
    index += 1;
    if (/\bsrc\s*=/i.test(attrs) || body.trim() === '') continue;

    const typeMatch = attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i);
    const type = (typeMatch ? typeMatch[1] : '').toLowerCase();
    const line = html.slice(0, match.index).split('\n').length;
    const label = `${file} (script #${index}, line ${line})`;

    if (JSON_TYPES.has(type)) {
      checked += 1;
      try {
        JSON.parse(body);
      } catch (err) {
        failures += 1;
        console.error(`✗ ${label}: invalid JSON — ${err.message}`);
      }
      continue;
    }
    if (!JS_TYPES.has(type)) continue; // templates, shaders, etc.

    checked += 1;
    const ext = type === 'module' ? '.mjs' : '.js';
    const tmpFile = join(tmp, `block-${checked}${ext}`);
    // Pad with newlines so error line numbers match the HTML file.
    writeFileSync(tmpFile, '\n'.repeat(line - 1) + body);
    const result = spawnSync(process.execPath, ['--check', tmpFile], { encoding: 'utf8' });
    if (result.status !== 0) {
      failures += 1;
      console.error(`✗ ${label}`);
      console.error(result.stderr.replaceAll(tmpFile, file).trim());
    } else {
      console.log(`✓ ${label}`);
    }
  }
}

rmSync(tmp, { recursive: true, force: true });
console.log(`\nChecked ${checked} inline script block(s) in ${files.length} HTML file(s); ${failures} failed.`);
process.exit(failures > 0 ? 1 : 0);
