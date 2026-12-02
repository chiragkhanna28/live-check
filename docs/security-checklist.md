# Sitecore security checklist

Against the [Sitecore security checklist](https://doc.sitecore.com/mp/en/developers/marketplace/sitecore-security-checklist.html) (revision of 27 January 2026), checked 2 December 2026. **Done** was checked in the code or by running it. **Open** needs Icreon.

| Requirement | Status | Evidence or action |
|---|---|---|
| Escrow-ready copy of every version | Open | Tag each release in Git and keep a copy under Icreon's control. The repository is on a personal account |
| Privacy policy | Done, needs approval | `/privacy`. Icreon legal must approve the text |
| Data processing addendum (GDPR) | Open | Provide Icreon's DPA. Little applies: no customer content reaches Icreon |
| DSAR process | Open | `/privacy` gives the contact. Name who handles requests |
| Data inventory | Done, needs details | `/privacy` and [marketplace-listing.md](marketplace-listing.md). Add hosting and email providers |
| Encryption of stored data | Open | The app stores nothing on a server. Confirm it for the provider's request logs |
| TLS 1.2 or higher, strong ciphers | Open | Check on the final domain |
| HSTS, at least one year | Done | `next.config.ts`; confirmed on a production build |
| No secrets in code, URLs, config, logs | Done | None exist. Built-in authorization, `.env*` ignored |
| Secured hosting, RBAC, least privilege | Open | Host under an Icreon account. Limit who can deploy; use MFA |
| Secure coding practice (OWASP) | Done | Typed code, lint, tests, output escaped by React |
| Only supported Sitecore APIs and SDKs | Done | Marketplace SDK 0.5.0 |
| Endpoints stable and documented | Not applicable | The app has no endpoints of its own, only pages |
| Security headers and cookies | Done | CSP, HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP. No cookies. CSP allows inline scripts, which Next.js static pages need |
| Untrusted data validated | Done | GraphQL variables, no HTML from content, CSV formula escaping (`csv.test.ts`) |
| Sensitive actions protected | Not applicable | Read only |
| Tenant isolation | Done | No server state. Context comes from the host for each session |
| Authenticate every Sitecore request | Done | Through the SDK, with the signed-in user's access |
| No hard-coded tokens; tokens scoped to the user | Done | The app never sees a token |
| Security logging, UTC, tamper-proof | Open | No server code to log from. Agree with Sitecore that hosting and Sitecore logs are enough |
| Third-party code reputable and maintained | Done | 87 production packages, locked versions |
| No known critical or high vulnerabilities | Done | `npm run audit`: 0. Repeat for each release |
| No copyleft | Done | `npm run licenses`. Blok is Apache-2.0 |
| SBOM | Done | `npm run sbom` for each release |
| Security testing (OWASP Top 10, SANS 25) | Open | Reviewed in code only. Icreon should run a scan of the final domain |
| Vulnerability monitoring and SLA | Open | Name an owner. Turn on dependency alerts |
| AI sections | Not applicable | No AI or ML |
| Security contact, monitored alias | Open | Today a personal mailbox. Create an alias, then change `src/lib/app-info.ts` |
| Incident response plan, yearly practice | Open | Draft below; Icreon must adopt it |

## Incident response (draft)

1. Report to the security contact. Record the time in UTC, what happened and who is affected.
2. Contain: take the deployment offline or roll back to the last good release.
3. Tell **security@sitecore.com** at once, within 72 hours of confirmation at the latest. Within **24 hours** for a 0-day.
4. Tell all customers within the same limits.
5. If a critical vulnerability can't be fixed in time, tell Sitecore and remove the app from the Marketplace.
6. Fix, test, release, and write down what was learned. Practise once a year.

## Before submitting

1. Deploy under an Icreon account to the final HTTPS domain. Set it as the deployment URL.
2. Complete Icreon's developer profile. Register the app under Icreon's organization.
3. Icreon legal approves `/privacy` and `/terms`: legal entity name, address, governing law, liability.
4. Fill in everything in **[brackets]** in [marketplace-listing.md](marketplace-listing.md).
5. Add **Copy to clipboard** to the app's permissions and update the test installation.
6. Test in SitecoreAI from a second environment: install, both extension points, workflow, schedule and multi-language content, copy and export.
7. Close the open points above, then tick the attestation.
