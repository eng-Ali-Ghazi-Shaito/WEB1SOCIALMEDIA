# Macgram SEO Fix Summary

## What changed

- Replaced the homepage redirect to `/feed` with a public, crawlable Macgram landing page. It uses the existing authentication-page styling, links to signup and login, and explains photo sharing, finding people, and messaging.
- Added homepage `WebSite` structured data and a specific title, description, canonical URL, and Open Graph and Twitter metadata. Scoped the canonical URL and Open Graph URL to the homepage so profile pages do not point search engines to the homepage as their canonical page.
- Added `src/app/robots.ts` to allow crawling of the public homepage, exclude app/API routes from crawling, and point crawlers to the sitemap.
- Added `src/app/sitemap.ts` listing `https://macgram.xyz` as the public canonical page.

## Why

Before these changes, the homepage redirected to `/feed`; the live crawler response showed “Loading your account…”. The live site also returned 404 for both `/robots.txt` and `/sitemap.xml`. The public homepage now provides readable page content and metadata for search crawlers.

## Validation

- `npx tsc --noEmit` — passed.
- `npm test -- --run` — passed: 168 tests passed, 22 skipped.
- Local HTTP checks — homepage, `/robots.txt`, and `/sitemap.xml` returned 200; rendered title, description, canonical URL, Open Graph title, and visible page content were confirmed.
- `npm run build` — passed after the landing-page improvements. The earlier `/conversations/[id]` prerender error was not reproducible on the current build.
- Playwright note: `playwright.config.ts:3` intentionally rejects a missing or non-isolated `DATABASE_URL`; the throw is on line 4. Before `npm run test:e2e`, set `E2E_POSTGRES_URL` to a local PostgreSQL admin connection with permission to create databases, as shown in `README.md`.

## To appear in search

Deploy these changes, then submit `https://macgram.xyz/sitemap.xml` in Google Search Console and request indexing for the homepage. Search engines control indexing and ranking, so visibility and timing cannot be guaranteed.
