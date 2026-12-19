# HANDOFF — INCIRA storefront (repo `talalalshamsi/taraf`)

Read this first. It is the single place where the current state of the website work is kept, so a new session can continue without re-reading old chats. Update it in the same PR as any change.

Last updated: 2026-12-19 09:45 (Dubai), by Claude (website owner since Dec 18, 2026).

## Roles (Talal's decision, Dec 18, 2026)
- Claude writes the website code and opens PRs.
- Sara (Muse-INCIRA-2) and a separate Claude session review and test.
- Only Talal merges and publishes. No merge to `main`, no deploy, no purchases without him.
- The app (`talalalshamsi/print3d-calc`) is handled separately. Personal projects (MY HOME 360, TALAL HUB) are out of scope.

## Brand (Talal's spec)
- Name INCIRA, app INCIRA PRO. Tagline: «فخامة التفاصيل… تبدأ بهدوء.»
- Colours: burgundy `#7A1322`, peach `#F2C4AA`, pearl cream `#F9EAE1`, ivory `#FCF5EE`; gold only as limited touches.
- Fonts: Amiri (Arabic headings), Tajawal (text and UI).
- Instagram @incira.ae (https://www.instagram.com/incira.ae/), WhatsApp +971507538825.
- Keep the original approved logo. Original files are kept untouched in `img/incira-logo-master.jpg` (1254 px) and `img/incira-logo-envelope-700.jpg`.
- No TARAF in anything a customer sees. Keep repo name, paths and storage keys (`taraf_intro`, `/taraf/` URL) until a safe migration exists.
- Prices: event styling in Al Ain only 350–750 AED; digital invitations 20–65 AED; giveaways and 3D by quote.
- TikTok account hidden until it is renamed. The ads pixel stays, but only after the visitor agrees.

## PR chain
1. PR #20 `incira-brand-v2` (head `a095a7e`): palette, iOS safe areas, TikTok profile removed. Claude's review: READY on code level. Sara's review: BLOCKED over palette, TikTok and price ranges; Talal's spec of Dec 18, 2026 (23:23 UTC, main chat) sets exactly this palette, hides the TikTok account and sets 350–750 / 20–65 AED, so Claude reads those as decided. Waiting on Talal's merge.
2. This PR `claude/incira-site-polish`, based on PR #20: the 8 website improvements below. Merge PR #20 first, then this one (GitHub retargets it to `main` automatically when #20 merges).

## What this PR changed
1. Speed: the logo, envelope logo and icons were embedded as base64 inside `index.html`. They are now image files. `index.html` went from 314 KB to about 52 KB. Header logo 24 KB (512 px), envelope logo 25 KB (440 px).
2. Images: every image has width and height (no layout jump). Images below the first screen load lazily.
3. Search: canonical link, `LocalBusiness` structured data (Al Ain, WhatsApp, Instagram, price range), `robots.txt`, `sitemap.xml`.
4. Accessibility: alt text on all 10 images that had none; lightbox gets the image's alt text; small gold text now `#86651A` (5:1 on ivory instead of 1.95:1); form field borders `#A8775F` (3.5:1); fields at least 48 px tall and 16 px text; unused font Aref Ruqaa and Tajawal 300 removed.
5. Old colours: envelope flap and button/card hover shadows moved from the old burgundy to `#7A1322` shades. Hard-coded pearl colour replaced with `var(--pearl)`.
6. `filament.html` (stock admin page) now has `noindex`. The order pages already had it. All five admin pages now also send no Referer (`no-referrer`). See «Admin pages: what protects them» below.
7. TikTok pixel: loads only after the visitor presses «موافق» on a small banner. The choice is saved in `localStorage` key `incira_consent` (`granted` or `denied`). «إعدادات الخصوصية» in the footer reopens the banner. Withdrawing consent stops tracking at once in the open page (Talal's review, Dec 19): the pixel runs in TikTok's consent mode (`holdConsent` before `load`, then `grantConsent`); «لا، شكرًا» calls `revokeConsent` and `disableCookie`, deletes TikTok's cookies (`_tt*`, `ttcsid*`) and our own event calls stop (flag `window.inciraTrack`). Sara's real-browser test (WebKit, Dec 19) confirmed events stop at once and `_ttp` is removed, but when TikTok's library is already loaded it re-writes its session cookies `ttcsid*` after each deletion, so those stay until the page closes (they are cleared again on `pagehide`, and a stored `denied` clears leftovers on the next visit). Page code cannot stop a loaded library from re-setting its own cookies. Choosing «موافق» again re-grants in the same page. A visitor whose stored choice is `denied` gets leftover TikTok cookies cleared on load. Events already sent before the withdrawal cannot be recalled.
8. Custom domain readiness: all page links are relative. Only these absolute URLs must change when a domain is added: `og:url`, `og:image`, `canonical`, the JSON-LD block (`url`, `image`, `logo`) in `index.html`, plus `sitemap.xml` and the `Sitemap:` line in `robots.txt`. `robots.txt` only works at a domain root, so it becomes effective with the custom domain. No CNAME file was added and no repo was renamed.

Brand items done in the same PR:
- Page description and share text now say invitations are sent electronically and 3D products are delivered (Sara's review, Dec 19).
- Share preview image was still the old TARAF logo (`img/og-image.jpg`). New `img/incira-og.jpg` (1200×630) is used instead. The old file is kept, not deleted.
- Favicon and iPhone home-screen icon are INCIRA files (`img/incira-favicon-32.png`, `img/incira-icon-180.jpg`), both plain downscales of the master logo (the icon PR #20 embedded was a tight crop that clipped the wordmark; it stays in PR #20's history). Old TARAF icon files are kept, not deleted.
- «INCIRA — سابقًا ترف» replaced by the tagline. Digital invitations note now «من 20 إلى 65 درهم».
- Instagram link uses the official URL.
- New FAQ «سياسة العربون والتعديلات والتسليم», written from rules already on the site (one-week confirmation for styling, 20 AED extra edit for invitations, 3D quote and approval before printing, delivery rules) plus Talal's deposit rule.
- Deposit (Talal, Dec 18, 2026: «العربون يكون نص القيمه»): half the order value, paid up front to confirm the order. Shown in the policy FAQ, the styling FAQ and the styling price card. When the remaining half is due was not stated, so the site does not say.

## Admin pages: what protects them (Dec 19, 2026)
`orders.html`, `orders-beta.html`, `filament.html`, `incira-ocr-v240.html`, `incira-ocr-v241.html` are served publicly by GitHub Pages like any other file. `noindex` only asks search engines not to list them; anyone with the address can open them. GitHub Pages cannot add a login in front of a page. What actually protects the data:
- `orders.html`: holds no orders in the file. It sends the admin password, as a Bearer token, to the Cloudflare Worker `incira-orders-api.almazaji-ad.workers.dev`, which must check it on every call. The password stays in memory only (not saved in the browser). CSP limits the page to that one back end. The Worker's code is not in this repo, so its check (strong password, rate limiting, no data without the password) was NOT verified here.
- `orders-beta.html`: Firebase email/password sign-in; data protection depends on the Firebase Security Rules of project `incira-f36a9` (not in this repo, not verified). The Firebase web key in `firebase-sync-beta.js` is public by design and already allowlisted in CI.
- `filament.html`: keeps stock and costs only in the browser's own storage (`localStorage`) on the device that uses it. The file has no data; a stranger opening it sees an empty tool. No CSP yet, because it loads OCR/barcode code from jsdelivr and a CSP needs a real-device test first.
- Checked: no customer phone numbers, emails, keys or stock values written into these files; the storefront and sitemap do not link to them (`tests/admin-pages.test.js`).
- Real access control needs a server-side layer, e.g. Cloudflare Access in front of the admin pages or moving them off the public site. That is a new service setup and needs Talal's approval; nothing was bought or set up.

## Tests run (Dec 19, 2026, head after `d6cf365`)
- `npm test` (Node 22, `node --test tests/*.test.js`): 12/12 tests pass — `site.dom.test.js` (37 page checks in jsdom), `admin-pages.test.js` (6), `brand.test.js` (5: palette, Amiri+Tajawal only, original logo files byte-identical, Instagram/WhatsApp, TikTok account hidden). The 7 new consent checks fail against the previous head `9c26549`, so they catch the old behaviour.
- CI replica on a local merge of `origin/main` (59aa500) + PR #20 + this PR, same steps as `.github/workflows/ci.yml`: whitespace/conflict markers OK; `node --check` on 7 JS files OK; 9 inline scripts in 6 HTML files OK; 4 JSON files OK; `npm ci` OK; `npm audit --audit-level=high` 0 vulnerabilities; no lint script (skipped, as in CI); tests 12/12; Gitleaks git scan: no leaks (the known Firebase web key is in `.gitleaksignore`).
- GitHub's own CI does not run on this PR yet: the workflow only runs for PRs into `main`. It will run when PR #20 is merged and GitHub retargets this PR to `main`. PR #20 shows no CI run because CI was added to `main` after its last push.
- Earlier: `tests/site.dom.test.js` 29/29 pass. Covers deposit text, share text wording, WhatsApp button lifted while the banner is open, consent banner, pixel not loaded before consent, accept / deny / returning visitor, privacy button, Instagram and WhatsApp links, no TikTok profile link, no TARAF in visible text or share text, tagline, alt text, image sizes, JSON-LD, canonical, no base64 left, order form WhatsApp message, lightbox alt, every local image file exists.
- Both inline scripts pass `node --check`. No duplicate ids. `sitemap.xml` parses.
- Run it again: `npm ci && npm test`.

## Not tested yet
- Real browsers (Chromium, WebKit/Safari) and a real iPhone: the build machine cannot download a browser. Asked Sara to test.
- Sara found the consent banner covered the WhatsApp button at 390×844 (Chromium emulation). Fixed: while the banner is open the button moves above it (`body.consent-open`, height measured in JS). Needs her re-check.
- Responsive layout was checked by Sara in Chromium and WebKit emulation (390×844, no horizontal overflow, 0 errors) at `d1f2fde`, not yet at the new head. Emulation is not a real iPhone: the real iPhone test stays pending until it is done.
- Live share preview (WhatsApp/Instagram) of `incira-og.jpg`, which needs the site published.
- Checked by Sara in Chromium and WebKit at `170aac5`: after withdrawal no new TikTok requests; `ttcsid*` session cookies are re-written by the loaded library until the page closes (see item 7).

## Open questions for Talal
- Custom domain (e.g. incira.ae): needs his decision and may cost money.
- When the remaining half of the order is due (at delivery or before), if he wants it on the site.
- Old TARAF image files in `img/` and `posts/` are unused by the site now. Delete only on his word.

## Merge order and other open PRs (checked Dec 19, 2026)
1. PR #20 (`incira-brand-v2` → `main`): mergeable, no conflicts with current `main` (main gained only CI commits since).
2. This PR (→ `incira-brand-v2`): mergeable. After #20 is merged, GitHub retargets it to `main` and CI runs; merge it after CI passes. Do not merge it before #20.
- PR #13 (Gemini edit, not a draft) and PR #19 (order-form Playwright checks) also change `index.html` and will conflict with #20/#21. Talal dropped Gemini on Dec 18; #13 should be closed or left unmerged (his call). PR #19's double-tap fix is now in this PR (credited); after #21 its `index.html` part should be dropped and only its e2e workflow kept, if wanted.
- PRs #14–#17 (INCIRA PRO app work) touch no storefront files.

## Next steps
1. Sara's browser and real iPhone results on this PR's new head; fix what she finds.
2. Talal merges PR #20, then this PR.
3. After publishing: check the share preview and that `img/incira-*.jpg` load on the live site.
4. Store items from his spec section 10 still open: product categories by occasion, quote request per product, secure link to the order system (needs a design that never exposes admin data, stock or costs).
