# LiveCheck for SitecoreAI

Read-only Sitecore Marketplace app. For a page, and every item it uses, it shows per language whether the item is on Experience Edge, whether the live content matches, why not, and what to do next. It does not depend on the publishing mode.

## Status

Connection check passed and a first site check ran in SitecoreAI on 2026-12-02. Workflow, schedule, restriction and multi-language cases are not yet tested there.

## Extension points

| Extension point | Route |
|---|---|
| Page Builder context panel | `/panel` |
| SitecoreAI full screen | `/site` (site check, with the connection check under Troubleshooting) |

API access: **SitecoreAI APIs**. Permissions: **Download files** (CSV) and **Copy to clipboard** (reports and paths). Authorization: built-in, client-side. No backend, secrets or AI. The only thing stored is the theme choice, in the browser.

Public pages: `/` (website), `/support`, `/privacy`, `/terms`. Publisher and contact are in `src/lib/app-info.ts`. Submission: [listing](docs/marketplace-listing.md), [security checklist](docs/security-checklist.md).

## How an item is checked

1. The page layouts (`xmc.preview.graphql`, `xmc.live.graphql`) list the items the page uses.
2. `xmc.authoring.graphql` gives the language version, workflow state and publishing settings (item, version, parents).
3. The same item is read from Edge preview and live, and its content fields are compared.

Content is grouped by component, with the field each item is picked in (for example **Category field**). Items with the same problem share one next step. A field that the layout does not name is shown as **Linked content**.

The page tree shows where each page stands: **Published**, **Partly published**, **Unpublished changes**, **Draft**, **Published, newer draft**, **Not published**, **Held back**, **Should not be live**, **Not in this language** or **Couldn't check**. Pages first get a light status (is the page live, is it a draft); **Live, not checked** means its content was not read yet. Selecting a page checks it and shows its result. The selected page is also where a scan starts (**Scan from**); **Check now** with **Include pages below** and **Check all languages** checks several pages at a time, shares requests and repeated items between them, and shows an overview.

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
- 200 items per page and 5000 pages per language; both are reported when reached.
- Images in image fields are checked for being live, not for a replaced file. A page with images inside rich text shows a note, because those images are not checked. Dictionary entries are not checked.
- What preview and live deliver is compared for every component. A difference that no item explains is shown as a note, so the page is never called published.
- Items that a component reads with a GraphQL query are judged on their own. The query must return their `id`; otherwise LiveCheck says they could not be checked.
- Other items picked in a field are judged by the copy the live page delivers, because that is what visitors get.
