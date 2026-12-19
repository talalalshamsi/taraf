// Static checks for the admin pages served next to the storefront on GitHub Pages.
// noindex and no-referrer are hygiene, not access control: real protection is the
// orders API's password check (Cloudflare Worker) and the Firebase rules. See HANDOFF.md.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const repo = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(repo, f), 'utf8');
const ADMIN = ['orders.html', 'orders-beta.html', 'filament.html', 'incira-ocr-v240.html', 'incira-ocr-v241.html'];

test('every admin page asks search engines not to index it', () => {
  for (const f of ADMIN) assert.match(read(f), /<meta name="robots" content="noindex,nofollow">/, f);
});
test('every admin page sends no Referer, so its address does not leak to outside scripts', () => {
  for (const f of ADMIN) assert.match(read(f), /<meta name="referrer" content="no-referrer">/, f);
});
test('the orders pages may only talk to their own back end', () => {
  assert.match(read('orders.html'), /connect-src https:\/\/incira-orders-api\.almazaji-ad\.workers\.dev"/);
  assert.match(read('orders-beta.html'), /connect-src 'self' https:\/\/\*\.googleapis\.com https:\/\/\*\.firebaseio\.com https:\/\/\*\.firebaseapp\.com"/);
});
test('the orders page keeps the admin password in memory only, never in browser storage', () => {
  const s = read('orders.html');
  assert.ok(!/(localStorage|sessionStorage)\.setItem\([^)]*(cloudToken|cloudPassword)/.test(s));
  assert.match(s, /let pendingCloud=null,cloudToken=''/);
});
test('the public storefront and sitemap do not link to admin pages', () => {
  const pub = read('index.html') + read('sitemap.xml');
  for (const f of ADMIN) assert.ok(!pub.includes(f), f + ' is linked from a public page');
});
test('no customer phone numbers are written into the admin pages', () => {
  for (const f of ADMIN) assert.ok(!/(?<!\d)(?:\+?971|0)5\d{8}(?!\d)/.test(read(f)), f);
});
