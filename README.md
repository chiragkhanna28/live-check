# LiveCheck for SitecoreAI

Read-only Sitecore Marketplace app. For a page, and every item it uses, it shows per language whether the item is on Experience Edge, whether the live content matches, why not, and what to do next. It does not depend on the publishing mode.

## Status

Connection check passed and a first site check ran in SitecoreAI on 2026-12-02. Workflow, schedule, restriction and multi-language cases are not yet tested there.

## Extension points

| Extension point | Route |
|---|---|
| Page Builder context panel | `/panel` |
| SitecoreAI full screen | `/site` (site check, with the connection check under Troubleshooting) |

API access: **SitecoreAI APIs**. Permission: **Download files** (CSV). Authorization: built-in, client-side. No backend, storage, secrets or AI.

## How an item is checked

1. The page layouts (`xmc.preview.graphql`, `xmc.live.graphql`) list the items the page uses.
2. `xmc.authoring.graphql` gives the language version, workflow state and publishing settings (item, version, parents).
3. The same item is read from Edge preview and live, and its content fields are compared.

Content is grouped by component, with the field each item is picked in (for example **Category field**). Items with the same problem share one next step. A field that the layout does not name is shown as **Linked content**.

A source that can't be read gives **Couldn't check**, never **Not live yet**.

| Status | Meaning |
|---|---|
| Up to date | Live content matches the latest content |
| Needs publishing | Published, but fields differ |
| Waiting | Workflow, schedule or settings hold it back |
| Not live yet | Can be published, not on Edge |
| Should not be live | Publishing is off or over, still on Edge |
| Not in this language | Nothing to publish in this language |
| Couldn't check | Something could not be read |

## Run locally

1. In App Studio create an app with the two extension points, API access and permission above. Deployment URL: `http://localhost:3100`.
2. Install it in a non-production environment.
3. `npm install`, then `npm run dev`.
4. Open LiveCheck from the SitecoreAI Apps menu and run **Troubleshooting > Run connection check**.

Without SitecoreAI (development only, made-up content): `http://localhost:3100/panel?mock=1` and `/site?mock=1`.

`npm run verify` runs typecheck, lint, tests, build, audit and license check.

## Limits

- Personalized variants and website caches are not checked.
- Draft content is compared with live as the latest version; an older approved version that was never published is not detected.
- 200 items per page and 500 pages per language; both are reported when reached.
- Media items and dictionary entries are not checked on their own.
