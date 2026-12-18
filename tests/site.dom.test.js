// Runs index.html's inline scripts in jsdom (no network) and checks consent + links.
const { JSDOM, VirtualConsole } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync(process.argv[2], 'utf8');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
function load(stored) {
  const errors = [];
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errors.push(String(e.message || e)));
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://talalalshamsi.github.io/taraf/', virtualConsole: vc,
    beforeParse(w) {
      if (stored) w.localStorage.setItem('incira_consent', stored);
      w.IntersectionObserver = class { observe(){} unobserve(){} };
      w.open = (u) => { w.__opened = u; };
      w.scrollTo = () => {};
    } });
  return { dom, w: dom.window, d: dom.window.document, errors };
}
// 1. first visit: banner shown, pixel not loaded
let { w, d, errors } = load(null);
ok(errors.length === 0, 'no script errors on first visit ' + errors.join(' | '));
ok(!d.getElementById('consent').hidden, 'consent banner visible on first visit');
ok(d.body.classList.contains('consent-open'), 'WhatsApp button lifted above the banner while it is open');
ok(typeof w.ttq === 'undefined', 'TikTok pixel NOT loaded before consent');
ok(![...d.scripts].some(s => (s.src || '').includes('tiktok')), 'no tiktok script tag before consent');
// tracking calls before consent are no-ops (no throw)
d.querySelector('.js-wa').dispatchEvent(new w.Event('click'));
ok(typeof w.ttq === 'undefined', 'click before consent does not load pixel');
// accept
d.getElementById('consentYes').click();
ok(d.getElementById('consent').hidden && !d.body.classList.contains('consent-open'), 'banner hides after accept and WhatsApp button returns');
ok(w.localStorage.getItem('incira_consent') === 'granted', 'choice stored');
ok(typeof w.ttq !== 'undefined', 'pixel object created after accept');
ok([...d.scripts].some(s => (s.src || '').includes('analytics.tiktok.com')), 'pixel script requested after accept');
// 2. returning visitor granted
({ w, d, errors } = load('granted'));
ok(d.getElementById('consent').hidden && typeof w.ttq !== 'undefined', 'granted visitor: no banner, pixel loads');
// 3. denied
({ w, d, errors } = load('denied'));
ok(d.getElementById('consent').hidden && typeof w.ttq === 'undefined', 'denied visitor: no banner, no pixel');
d.getElementById('privacyBtn').click();
ok(!d.getElementById('consent').hidden, 'privacy settings button reopens banner');
// links and content
ok(d.querySelector('.js-ig').href === 'https://www.instagram.com/incira.ae/', 'Instagram link ' + d.querySelector('.js-ig').href);
ok(d.querySelector('.js-wa').href.startsWith('https://wa.me/971507538825?text='), 'WhatsApp link');
ok(!/tiktok\.com\/@/.test(d.body.innerHTML), 'no TikTok profile link in page');
{ const b = d.body.cloneNode(true); b.querySelectorAll('script,style').forEach(e => e.remove());
  const vis = b.textContent + ' ' + [...b.querySelectorAll('[alt],[aria-label],[title],[placeholder]')].map(e => (e.getAttribute('alt')||'')+(e.getAttribute('aria-label')||'')+(e.getAttribute('title')||'')+(e.getAttribute('placeholder')||'')).join(' ') + ' ' + d.title + ' ' + [...d.querySelectorAll('meta[name=description],meta[property^="og:title"],meta[property^="og:description"],meta[property="og:site_name"]')].map(m=>m.content).join(' ');
  ok(!/ترف|taraf/i.test(vis), 'no TARAF/ترف in visible text, alt, labels, title or share text'); }
ok((d.body.textContent.match(/عربون نص قيمة الطلب|نص قيمة الطلب/g)||[]).length === 3, 'deposit = half the order value in 3 places');
ok(!/الدعوات? الرقمية[^.]*تُسلّم|رقمية فاخرة ومطبوعات[^.]*تُسلّم/.test(d.querySelector('meta[property="og:description"]').content + d.querySelector('meta[name=description]').content), 'share/meta text does not say invitations are delivered');
ok(d.querySelector('.tagline').textContent === 'فخامة التفاصيل… تبدأ بهدوء.', 'tagline present');
ok([...d.querySelectorAll('img')].filter(i => i.getAttribute('alt') === '' && i.closest('#lb') === null).length === 0, 'every content image has alt text');
ok([...d.querySelectorAll('img[src^="img/"]')].every(i => i.getAttribute('width') && i.getAttribute('height')), 'every image has width/height');
const ld = JSON.parse(d.querySelector('script[type="application/ld+json"]').textContent);
ok(ld['@type'] === 'LocalBusiness' && ld.telephone === '+971507538825', 'JSON-LD parses');
ok(d.querySelector('link[rel=canonical]').href === 'https://talalalshamsi.github.io/taraf/', 'canonical');
ok(!/base64/.test(html), 'no base64 images left in HTML');
// order form opens WhatsApp with a message
d.getElementById('name').value = 'اختبار'; d.getElementById('service').value = 'دعوة رقمية'; d.getElementById('details').value = 'تجربة';
d.getElementById('orderForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
ok((w.__opened || '').startsWith('https://wa.me/971507538825?text='), 'order form builds WhatsApp message');
// lightbox alt
const g = d.querySelector('.gallery img'); g.click();
ok(d.querySelector('#lb img').alt === g.alt && d.getElementById('lb').classList.contains('on'), 'lightbox copies alt text');
// referenced local files exist
const base = process.argv[3];
const refs = [...html.matchAll(/(?:src|href)="(img\/[^"]+)"/g)].map(m => m[1]).concat([...html.matchAll(/url\("(img\/[^"]+)"\)/g)].map(m => m[1]));
const missing = refs.filter(r => !fs.existsSync(base + '/' + r));
ok(missing.length === 0, 'all ' + refs.length + ' local image refs exist ' + missing.join(','));
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
