# Parallax Parfums — Website

A static, single-page brochure site for Parallax Parfums, a niche fragrance house in Santa Clara, CA. Built as a high-fidelity reference implementation that can be ported into a Shopify theme operating in "Catalogue Mode" later.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Homepage: hero, story teaser, two reserves, events, newsletter, footer. |
| `story.html` | The Story page — "The Invisible Architecture." Four chapters: the engineer's formula, the art of the parallax, engineered for endurance, crafted in Santa Clara. |
| `styles.css` | Global styling and dual-theme token system (`[data-mode="lucent"]` / `[data-mode="umbra"]`). |
| `story.css` | Page-specific styling for `story.html`. Layered on top of `styles.css`. |
| `script.js` | Mode toggle (with `localStorage` persistence), parallax scroll, scroll-triggered reveals, faux-coordinate readout. Shared by both pages. |
| `discovery-set.html` / `.css` / `.js` | Discovery set page: choose six scents, then pay on Square. Not linked or indexed yet. |
| `reviews.html`, `review.html`, `studio.html` | Public reviews, the form to write one, and the owner's private view. Each has a matching script; `reviews.css` styles all three. |
| `discovery-set-thanks.html` | Where customers land after paying. |
| `worker/` | The store API (stock, checkout, paid-order checks). Runs on Cloudflare Workers. |
| `wrangler.jsonc`, `.assetsignore` | Cloudflare hosting config, and the files it must not publish. |
| `BRIEF.md` | The original design & development brief from the client, kept for reference. |

## How to view

Open `index.html` directly in a browser. No build step, no dependencies — fonts are pulled from Google Fonts via `<link>`.

## Design system

**Typography**
- Display: Cormorant Garamond (300, 400; italic)
- Body: Manrope (200–600)
- Engineering / spec: JetBrains Mono (300–500)

**Themes** (governed by `data-mode` on `<html>`)
- `lucent` (default) — raw linen `#f4f1ea`, warm near-black ink, cashmere-taupe accents
- `umbra` — charred wood `#0d0a08`, bone ink, deep copper accents `#b87333`

The two reserves inside the Collections section use *locally scoped* tokens so the Umbra and Lucent flacons always render in their own color world, independent of the global mode. The global toggle still shifts everything else (nav, story, events, etc.) so a visitor can experience the entire site in either perspective.

## Architecture decisions

- **Single page, anchored sections.** A brochure site that loads instantly on mobile (per the brief — visitors are likely standing at a farmers market). No router, no SPA framework. All five required sections (Home, Story, Collections, Events, Newsletter) live in `index.html`.
- **Parallax is GPU-only.** `transform: translate3d` driven by a `requestAnimationFrame`-throttled scroll listener. Skips elements out of viewport. Honors `prefers-reduced-motion`.
- **Local SEO.** `<title>`, meta description, keywords, and a `LocalBusiness` JSON-LD block all reference Santa Clara and the Bay Area. The footer also surfaces coordinates.
- **"Where to Experience" CTAs** on every fragrance anchor to `#events` per the brief — no "Add to Cart" buttons. The one page that sells is `discovery-set.html`.

## Discovery set store

Customers choose six different 2 mL vials. Square holds the stock and takes the payment; the site only shows what is left and sends the customer to Square's checkout.

**Rules**, all in `worker/scents.js`: six per set, no duplicates, sold out at 2 vials left (`SOLD_OUT_AT`), ships to the lower 48 plus DC. To release a scent, delete its `comingSoon` line; to add one, add a row.

**In Square**, items are matched by SKU:
- `DISCOVERY-SET`: the set, with a fixed price that includes shipping. Changing the price in Square changes the site.
- `2ML-ROSE-HIVE`, `2ML-ROSE-SPARK`, and so on: one per scent, with stock tracking on. A vial that is missing or untracked shows as sold out.

**Settings** (Cloudflare; keys go in as secrets, never in this repo):

| Name | Value |
| --- | --- |
| `STORE_MODE` | `demo` (made-up stock, no money), `sandbox` (Square's test system) or `production` |
| `SQUARE_ACCESS_TOKEN` | Secret, from the Square developer dashboard |
| `SQUARE_LOCATION_ID` | The Square location that holds the vials |
| `SQUARE_WEBHOOK_KEY` | Secret. Signs `payment.updated` notifications sent to `/api/square-webhook` |
| `REVIEW_SECRET` | Secret, any long random text. Set once and never change it, or past buyers can't be matched |
| `STUDIO_KEY` | Secret. The passphrase for `/studio` |
| `CA_TAX_PERCENT` | Optional, e.g. `9.75`. Adds sales tax to California orders |

If anything is missing or misspelled, the page says the set isn't available and takes no orders.

**Still to confirm in Square's sandbox**, since so far it has only run against a stand-in: the $0 vial lines are accepted and lower stock, the ship-to address comes back as a two-letter state, the HOLD note can be written to a paid order, and Square sends the buyer's email and receipt number with each payment.

**Reviews.** Only paid buyers can leave one. When Square reports a paid set, the Worker saves the receipt number, the six scents and a scrambled form of the email (never the email itself). The form at `/review` needs a matching email and receipt, allows only the scents in that order, once each, and opens 3 days after payment. New reviews show straight away. In `/studio` the owner sees demand by scent and can hide a review for abuse, personal information, spam or being off topic, never for a low rating. The rules are in `worker/reviews.js`; the data is in Cloudflare D1 (`DB` in `wrangler.jsonc`), whose tables are created on first use. The sample reviews in `worker/demo-reviews.js` appear only in `demo` mode.

**Run it:** `npx wrangler dev` &nbsp; **Test it:** `node --test worker/test/*.test.js`

**At launch:** remove the `noindex` line from `discovery-set.html` and `reviews.html` (keep it on `review.html` and `studio.html`), add both pages to `sitemap.xml` and the nav, and update the "There is no shipping" wording on the homepage and the "exclusively in person" wording on the Story page. Put a card in each box with a QR code to `parallaxparfums.com/review`. GitHub Pages can't run the store API and doesn't allow online stores, so the domain must point to Cloudflare first.

## Migration path to Shopify (Catalogue Mode)

When porting:

1. Map each fragrance card (`.frag`) to a Shopify product. Use product metafields for `top_notes`, `heart_notes`, `base_notes`, `feel`, and `sku_display`.
2. Map the two reserves to collections (`umbra-reserve`, `lucent-reserve`).
3. Replace the static event list with a metaobject (e.g. `event`) that the studio team can edit in the Shopify admin.
4. Set product templates so the primary CTA is "Where to Experience" linking to `/pages/events` (not "Add to Cart"). When online shipping launches, swap that template to the standard cart-add template.
5. The newsletter form should be wired to Shopify's customer/email-capture endpoint or Klaviyo.
6. POS: tag the Shopify channel as "Point of Sale" so the same product database powers in-person sales at markets.

## Performance notes

- ~1 HTML file, ~1 CSS file, ~1 JS file (total well under 50 KB before compression).
- No external JS libraries.
- Two Google Font families with `display=swap`.
- SVG flacons are inline — no image requests.

## Accessibility

- Semantic landmarks (`<header>`, `<nav>`, `<main>`, `<section>`, `<footer>`).
- Reduced-motion preference is honored (animations and parallax collapse to instant transitions).
- Mode toggle is a real `<button>` with an `aria-label`.
- All interactive elements are keyboard-reachable.
- Focus styles are inherited from the browser default; consider tightening these in the Shopify port to match the design system.
