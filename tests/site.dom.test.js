// Runs index.html's inline scripts in jsdom (no network) and checks consent, links and content.
// Works both as `node tests/site.dom.test.js [index.html] [repo dir]` and under `node --test` (CI).
const path = require('path');
const fs = require('fs');
let JSDOM, VirtualConsole, CookieJar;
try { ({ JSDOM, VirtualConsole, CookieJar } = require('jsdom')); }
catch (e) { console.error('jsdom is not installed: run `npm ci` first (it is a devDependency in package.json).'); process.exit(1); }
const repo = path.resolve(process.argv[3] || path.join(__dirname, '..'));
const html = fs.readFileSync(process.argv[2] && !process.argv[2].startsWith('-') ? process.argv[2] : path.join(repo, 'index.html'), 'utf8');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
function load(stored, cookieJar) {
  const errors = [];
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errors.push(String(e.message || e)));
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://talalalshamsi.github.io/taraf/', virtualConsole: vc, cookieJar,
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
// 1b. withdraw consent in the SAME open page: tracking stops at once
const q = name => [...w.ttq].filter(e => Array.isArray(e) && e[0] === name).length;
d.querySelector('.js-wa').dispatchEvent(new w.Event('click'));
const tracksBefore = q('track');
ok(tracksBefore > 0, 'after accept, a WhatsApp click is tracked (' + tracksBefore + ')');
w.document.cookie = '_ttp=test123; path=/'; w.document.cookie = '_tt_enable_cookie=1; path=/'; w.document.cookie = 'keepme=1; path=/';
d.getElementById('privacyBtn').click();
d.getElementById('consentNo').click();
ok(w.inciraTrack === false && w.localStorage.getItem('incira_consent') === 'denied', 'withdraw: flag off and choice stored as denied');
ok(q('revokeConsent') === 1 && q('disableCookie') === 1, 'withdraw: TikTok revokeConsent + disableCookie sent in the open page');
ok(!/(^|; )_ttp=/.test(w.document.cookie) && !/_tt_enable_cookie=/.test(w.document.cookie), 'withdraw: TikTok cookies removed at once');
ok(/keepme=1/.test(w.document.cookie), 'withdraw: other cookies untouched');
d.querySelector('.js-wa').dispatchEvent(new w.Event('click'));
d.getElementById('name').value = 'x'; d.getElementById('service').value = 'دعوة رقمية'; d.getElementById('details').value = 'y';
d.getElementById('orderForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
ok(q('track') === tracksBefore, 'withdraw: later clicks and form sends are NOT tracked');
// accept again in the same page
d.getElementById('privacyBtn').click(); d.getElementById('consentYes').click();
ok(w.inciraTrack === true && q('grantConsent') === 2, 'accept again in the same page re-grants consent');
// 2. returning visitor granted
({ w, d, errors } = load('granted'));
ok(JSON.stringify([...w.ttq].filter(Array.isArray).slice(0,3).map(e=>e[0])) === '["holdConsent","grantConsent","page"]', 'pixel loads in TikTok consent mode (hold, grant, then page)');
ok(d.getElementById('consent').hidden && typeof w.ttq !== 'undefined', 'granted visitor: no banner, pixel loads');
// 3. denied
{ const jar = new CookieJar(); jar.setCookieSync('_ttp=old; Path=/', 'https://talalalshamsi.github.io/taraf/');
  ({ w, d, errors } = load('denied', jar)); }
ok(!/_ttp=/.test(w.document.cookie), 'denied visitor: leftover TikTok cookie from an earlier visit is cleared');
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
// Order integration uses a mocked API; never creates real customer records.
(async()=>{
const send=()=>d.getElementById('orderForm').dispatchEvent(new w.Event('submit',{cancelable:true}));
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
for(const [id,value] of Object.entries({name:'اختبار',phone:'0500000000',service:'دعوة رقمية',details:'تجربة'}))d.getElementById(id).value=value;
let calls=[],finish;
w.fetch=(url,options)=>{calls.push({url,payload:JSON.parse(options.body)});return new Promise(resolve=>{finish=resolve;});};
send();send();
ok(calls.length===1,'double submit makes one API request');
ok(calls[0]?.url.endsWith('/request'),'correct API route');
const id=calls[0].payload.id;
finish({ok:false,json:async()=>({error:'temporary'})});await tick();
ok(d.getElementById('orderStatus').textContent.includes('لم نتأكد'),'failure is not shown as success');
ok(!d.getElementById('orderWhatsApp').hidden,'WhatsApp fallback available');
send();ok(calls[1]?.payload.id===id,'retry reuses request ID');
finish({ok:true,json:async()=>({ok:true,id})});await tick();
ok(d.getElementById('orderStatus').textContent.includes('تم تسجيل'),'success requires API acknowledgement');
d.getElementById('details').value='طلب جديد';send();
ok(calls[2]?.payload.id!==id,'changed request gets new ID');
finish({ok:true,json:async()=>({ok:true,id:'wrong'})});await tick();
ok(d.getElementById('orderStatus').textContent.includes('لم نتأكد'),'mismatched acknowledgement rejected');
// required fields: the browser blocks an empty form before any script runs
ok(['name','phone','service','details'].every(id => d.getElementById(id).required), 'name, service and details are required fields');
// lightbox alt
const g = d.querySelector('.gallery img'); g.click();
ok(d.querySelector('#lb img').alt === g.alt && d.getElementById('lb').classList.contains('on'), 'lightbox copies alt text');
// referenced local files exist
const base = repo;
const refs = [...html.matchAll(/(?:src|href)="(img\/[^"]+)"/g)].map(m => m[1]).concat([...html.matchAll(/url\("(img\/[^"]+)"\)/g)].map(m => m[1]));
const missing = refs.filter(r => !fs.existsSync(base + '/' + r));
ok(missing.length === 0, 'all ' + refs.length + ' local image refs exist ' + missing.join(','));
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);

})().catch(e=>{console.error(e);process.exit(1);});
