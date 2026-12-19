// Brand checks against Talal's approved identity (Dec 18-19, 2026).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const repo = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(path.join(repo, f))).digest('hex');

test('approved palette: burgundy, peach, pearl cream, ivory', () => {
  for (const c of ['#7A1322', '#F2C4AA', '#F9EAE1', '#FCF5EE']) assert.ok(html.toUpperCase().includes(c), c);
});
test('approved fonts only: Amiri and Tajawal', () => {
  const fams = [...html.matchAll(/family=([A-Za-z+]+)/g)].map(m => m[1]);
  assert.deepStrictEqual(fams.sort(), ['Amiri', 'Tajawal']);
  assert.ok(!/Aref Ruqaa/.test(html));
});
test('original logo files are byte-for-byte the approved originals (no redesign)', () => {
  assert.strictEqual(sha('img/incira-logo-master.jpg'), 'fcdd6112cbc910040dbf69b9a98b8926090594a15e03a9692bf9cd0fcd59bc43');
  assert.strictEqual(sha('img/incira-logo-envelope-700.jpg'), '8e83170b9b8a859efcf84f4628bb7ca69f8184f35598f4b3e949ee43669a8e2a');
});
test('Instagram @incira.ae and WhatsApp +971507538825', () => {
  assert.match(html, /instagram:"incira\.ae"/);
  assert.match(html, /whatsapp:"971507538825"/);
});
test('old TikTok account stays hidden', () => {
  assert.ok(!/tiktok\.com\/@/i.test(html));
});
