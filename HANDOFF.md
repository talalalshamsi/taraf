# HANDOFF — INCIRA storefront (repo `talalalshamsi/taraf`)

Read this first. It is the single place where the current state of the website work is kept, so a new session can continue without re-reading old chats. Update it in the same PR as any change.

Last updated: 2026-12-19 (Dubai), by Claude (website owner since Dec 18, 2026).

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
6. `filament.html` (stock admin page) now has `noindex`. The order pages already had it.
7. TikTok pixel: loads only after the visitor presses «موافق» on a small banner. The choice is saved in `localStorage` key `incira_consent` (`granted` or `denied`). «إعدادات الخصوصية» in the footer reopens the banner. If a visitor changes from yes to no, the pixel stops from the next page load.
8. Custom domain readiness: all page links are relative. Only these absolute URLs must change when a domain is added: `og:url`, `og:image`, `canonical`, the JSON-LD block (`url`, `image`, `logo`) in `index.html`, plus `sitemap.xml` and the `Sitemap:` line in `robots.txt`. `robots.txt` only works at a domain root, so it becomes effective with the custom domain. No CNAME file was added and no repo was renamed.

Brand items done in the same PR:
- Page description and share text now say invitations are sent electronically and 3D products are delivered (Sara's review, Dec 19).
- Share preview image was still the old TARAF logo (`img/og-image.jpg`). New `img/incira-og.jpg` (1200×630) is used instead. The old file is kept, not deleted.
- Favicon and iPhone home-screen icon are INCIRA files (`img/incira-favicon-32.png`, `img/incira-icon-180.jpg`), both plain downscales of the master logo (the icon PR #20 embedded was a tight crop that clipped the wordmark; it stays in PR #20's history). Old TARAF icon files are kept, not deleted.
- «INCIRA — سابقًا ترف» replaced by the tagline. Digital invitations note now «من 20 إلى 65 درهم».
- Instagram link uses the official URL.
- New FAQ «سياسة العربون والتعديلات والتسليم», written from rules already on the site (one-week confirmation for styling, 20 AED extra edit for invitations, 3D quote and approval before printing, delivery rules) plus Talal's deposit rule.
- Deposit (Talal, Dec 18, 2026: «العربون يكون نص القيمه»): half the order value, paid up front to confirm the order. Shown in the policy FAQ, the styling FAQ and the styling price card. When the remaining half is due was not stated, so the site does not say.

## Tests run (Dec 19, 2026)
- `tests/site.dom.test.js` in jsdom (Node 22): 29/29 pass. Covers deposit text, share text wording, WhatsApp button lifted while the banner is open, consent banner, pixel not loaded before consent, accept / deny / returning visitor, privacy button, Instagram and WhatsApp links, no TikTok profile link, no TARAF in visible text or share text, tagline, alt text, image sizes, JSON-LD, canonical, no base64 left, order form WhatsApp message, lightbox alt, every local image file exists.
- Both inline scripts pass `node --check`. No duplicate ids. `sitemap.xml` parses.
- Run it again: `npm i jsdom@24` in a scratch folder, then `node tests/site.dom.test.js index.html .` (set `NODE_PATH` to that folder's `node_modules`).

## Not tested yet
- Real browsers (Chromium, WebKit/Safari) and a real iPhone: the build machine cannot download a browser. Asked Sara to test.
- Sara found the consent banner covered the WhatsApp button at 390×844 (Chromium emulation). Fixed: while the banner is open the button moves above it (`body.consent-open`, height measured in JS). Needs her re-check.
- Live share preview (WhatsApp/Instagram) of `incira-og.jpg`, which needs the site published.
- GitHub Pages CI, if any.

## Open questions for Talal
- Custom domain (e.g. incira.ae): needs his decision and may cost money.
- When the remaining half of the order is due (at delivery or before), if he wants it on the site.
- Old TARAF image files in `img/` and `posts/` are unused by the site now. Delete only on his word.

## Next steps
1. Sara's browser and iPhone results on this PR; fix what she finds.
2. Talal merges PR #20, then this PR.
3. After publishing: check the share preview and that `img/incira-*.jpg` load on the live site.
4. Store items from his spec section 10 still open: product categories by occasion, quote request per product, secure link to the order system (needs a design that never exposes admin data, stock or costs).
