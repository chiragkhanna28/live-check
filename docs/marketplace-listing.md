# Marketplace listing

Text for **App studio > LiveCheck**. Replace `https://<your-domain>` with the final HTTPS address.

## Configuration tab

| Setting | Value |
|---|---|
| Extension points | Full screen `/site`, Page context panel `/panel` |
| API access | SitecoreAI |
| Permissions | **Download files** (Export CSV), **Copy to clipboard** (Copy report, Copy path) |
| Authorization | Built-in |
| Deployment URL | `https://<your-domain>` |

## Overview tab

**Headline** (max 500 characters)

> See which parts of a page are really live, what still needs publishing, and exactly what to do next.

**Description**

> Publishing a page does not always publish everything on it. A datasource, a shared item or an image can stay behind, and nobody notices until a visitor does.
>
> LiveCheck compares the latest version of a page with Experience Edge, for the page and the items it uses: datasources, items picked in fields, shared global content and images in image fields. Each problem comes with a plain next step: which item to publish, or what holds it back (workflow, schedule or publishing settings).
>
> - **In Page Builder:** check the open page in a panel, in every language.
> - **Full screen:** browse the site with a status for every page, scan a section, see shared items that fix several pages at once, and export CSV.
> - **Side by side:** see what visitors see now next to your latest version.
>
> LiveCheck only reads. It never changes or publishes content, and your content stays in your browser. Personalized versions, dictionary entries, images in rich text and website caches are not checked.

**Financial model:** Free

**Screenshots:** `branding/screenshots/` (made-up demo content)

**Links**

| Link | URL |
|---|---|
| Website | `https://<your-domain>/` |
| Support | `https://<your-domain>/support` |
| Privacy policy | `https://<your-domain>/privacy` |
| Terms and conditions | `https://<your-domain>/terms` |

**Data usage disclosure**

> LiveCheck has no database and no server that receives customer content.
>
> **1. Site content and settings.** Source: SitecoreAI, through the Marketplace SDK. Purpose: compare the latest version with the published version. Retention: browser memory until the app is closed or reloaded. Storage region: the user's device; not stored by us. Access: the signed-in user only. Protection: TLS in transit, read only, no transfer to other hosts. Deletion: closing the app.
>
> **2. SitecoreAI context (environment context IDs, site, page, language).** Source: Marketplace SDK. Purpose: read from the right environment. Retention, region, access, protection and deletion: as in 1.
>
> **3. Theme choice.** Source: the user. Purpose: show the light or dark theme. Retention: the browser's local storage until cleared. Region: the user's device. Access: the user. Deletion: clear browser storage.
>
> **4. Technical request data (such as IP address, browser type, time, requested file).** Source: the user's device. Purpose: deliver the app's files and keep the service secure. Retention: **[hosting provider's log retention]**. Region: **[hosting provider and region]**. Access: **[who at Icreon can see the logs]** and the hosting provider. Protection: TLS in transit; **[provider's encryption at rest]**. Deletion: at the end of retention.
>
> **5. Support emails.** Source: the sender. Purpose: answer the request. Retention: as long as needed to handle it, unless the law requires longer. Region: **[Icreon email provider and region]**. Access: the support contact at Icreon. Protection: **[provider's encryption]**. Deletion: on request.
>
> **Rights.** Requests to see, correct, export or delete personal data (GDPR, CCPA and others): chirag.khanna@icreon.com. No data is sold. No cookies, analytics or tracking.

**AI usage disclosure:** off. The app uses no AI or ML.

## Submission details tab

- **Contact:** Chirag Khanna, chirag.khanna@icreon.com
- **App functionality:**

> LiveCheck is a client-side app with built-in authorization. It uses the Marketplace SDK (`client` and `xmc`) to read sites, page layouts, items and publishing settings in SitecoreAI, and the preview and live endpoints of Experience Edge. GraphQL goes through SDK mutations because they are POST requests; only queries are sent, so nothing is written. The UI uses Sitecore's Blok components and theme.
>
> To test: install it in an environment with a site, open LiveCheck from the Apps menu and select a page. Change a field of a datasource without publishing it, then select Check again. Publish it and check once more. The Page Builder panel gives the same result for the open page.

- **Security attestation:** tick only after every open point in [security-checklist.md](security-checklist.md) is closed.
