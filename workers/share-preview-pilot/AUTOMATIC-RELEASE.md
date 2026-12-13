# Preview Worker releases from the public catalog

This change is inert until the owner installs the workflow. It reuses `history-map-share-pilot-dec13` and the repo's existing Cloudflare Actions secrets. It changes no Cloudflare route, DNS, `workers.dev`, Access, billing, analytics, other Worker, or GitHub access. Cloudflare documents the same Worker Editor permission for uploads, deployments and rollbacks. The existing token has passed upload; activation and rollback with it still need live confirmation.

## One-time owner setup

1. In Cloudflare, confirm this account is on **Workers Free**. Copy `workers/share-preview-pilot/share-preview-overlay.workflow.yml.txt` over `.github/workflows/share-preview-overlay.yml` on the PR branch using your existing GitHub access. Let the PR checks finish, then merge. Pull request checks do not receive Cloudflare secrets and nothing is deployed yet.
2. In the repo's **Settings > Secrets and variables > Actions > Variables**, set `SHARE_PREVIEW_RELEASE_ON_WORKERS_FREE` to the full 40-character SHA of the reviewed merge commit on `master`. The SHA both opts into releases and pins the Worker code, validator and lockfile. The next merged catalog update activates automatically. To verify now, run **Check and release the existing map share Worker** on `master` with both boxes selected. Watch for `Live and verified` plus the candidate and rollback IDs. No Cloudflare tag selection is needed.

The setting records your confirmation; it does not check the billing plan. Remove it before switching away from Free. Future **list-only** releases use the same trusted code with new validated data; if the Worker implementation or list schema changes, review the new code and update the pin once. A collaborator able to edit Actions workflows can alter workflows; the pin prevents ordinary list commits from replacing the secret-bearing release code, not changes to the workflow itself.

## Normal operation

- Keep reviewing lists before merge. As before, rebuild the tracked `docs/site/catalog.json` in the content PR. CI verifies that the compiled public lists match that catalog, then copies its bytes into the Worker build and derives its cache key. No generated Worker commit or tag selection is needed.
- Pull requests check the synced bundle without Cloudflare secrets. Relevant `master` updates check out the reviewed release code separately from catalog data, validate both and wait for Pages to serve the matching bytes. The job checks two existing cards and requires exactly one active Worker version at 100%. It uploads the candidate first, verifies traffic did not move, then promotes that version ID. A newer list/catalog revision or mismatched Pages bytes blocks deployment. Manual stage-only dispatch is available once the owner pin is set; leave **activate** unchecked.
- The candidate is checked on live canonical and legacy routes: first-print and Emmaus metadata, the legacy click-through state, and current and old image URLs. Image `HEAD` checks verify URL acceptance without spending Browser Run quota; the local Chromium render test checks the actual art. Verification failure rolls back only if this job's exact deployment is still live. Failed runs stay red even when rollback succeeds. If Cloudflare cannot confirm which deployment was created, consult the logged version IDs instead of guessing.
- Old `p1` image URLs use today's public catalog and server cache key. They do not archive removed or renamed events. Incompatible image versions, malformed URLs and removed/private state still get the generic image. External apps may cache an older card.
- Leave analytics as-is. Its existing workflow already responds separately to the public catalog and may update analytics/D1 as it does today. The initial pilot workflow refuses to create an existing Worker; do not use it for releases.

## Stop or recover

Remove the repository variable to stop future runs. A running job may retain the value it started with. Check its status before promoting anything in Cloudflare; do not run a console promotion at the same time. If rollback could not be confirmed, inspect **Cloudflare > Workers & Pages > history-map-share-pilot-dec13 > Deployments**. If the failed candidate is live, restore the exact previous version from the Actions log. Leave the canonical route and `workers.dev` unchanged. After fixing the issue and checking the existing links, run the workflow on current `master`, rather than re-activating an old tag.

References: [Cloudflare version deployments](https://developers.cloudflare.com/workers/versions-and-deployments/deployment-management/), [Worker permissions](https://developers.cloudflare.com/workers/authorization/workers/), [Browser Run pricing](https://developers.cloudflare.com/browser-run/pricing/).
