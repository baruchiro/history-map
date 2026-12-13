# Same-host share preview overlay

GitHub Pages serves the exact shared public view at `/share/` even if this Worker is absent. The overlay adds Open Graph metadata only. It reuses the existing isolated renderer without changing its existing `workers.dev` share links. Unsupported future catalog entries and renderer failure use the static generic card. A stale client card never changes the map destination.

## Before enabling

- Confirm the target account is still on Workers Free. Do not create a subscription or deploy into an unknown account. This code does not add Browser Run, KV, D1, or a paid service.
- Deploy `wrangler.share-overlay.toml` from the repo through the approved manual workflow. The config must have neither a public preview hostname nor a production route at initial deploy. Before the first deploy, verify the exact script name is unused. Do not overwrite an existing script or change the analytics/pilot workers.
- In Cloudflare, check that Universal SSL for `baruchiro.com` is Active and covers its first-level `history` subdomain. Check that the GitHub origin serves a certificate valid for `history.baruchiro.com` and that the effective Cloudflare origin TLS mode on this hostname is Full (strict). Do not weaken TLS or change the setting for all of `baruchiro.com`. If a hostname-scoped change is needed, confirm it separately first.
- Review existing matching redirects, cache rules, bot/WAF rules, and Worker routes in the zone. `/share/` must not reuse a cached card across queries or require a crawler challenge. Do not change unrelated rules. A cache override wrestling the `Cache-Control: no-store` response requires separately scoped review. Check the main site and normal GitHub Pages updates again once proxied.
- GitHub Pages normally handles origin-certificate renewal. GitHub's public health-check tracker documents cases in which proxying obstructs renewal. Record the actual origin cert expiration before enabling and recheck ahead of it; if renewal is obstructed or proxying introduces a TLS error, revert to DNS only. Do not use Flexible mode as a workaround.

## Account-owner steps after approval, in this order

1. Associate only `history.baruchiro.com/share/*` with `history-map-share-overlay` under Workers & Pages > the overlay Worker > Settings > Domains & Routes > Add > Route. Choose zone `baruchiro.com`, **Fail open**. If the UI requires proxying before it will accept the record, perform the DNS edit first, verify the ordinary map works through Cloudflare, then add the route. Do not choose **Custom Domain**, which would replace the existing origin binding.
2. Under `baruchiro.com` > DNS > Records, edit only the existing CNAME `history` to toggle **DNS only** to **Proxied**. Keep the target `baruchiro.github.io`, record name, and other records as they are. Allow resolver caches to catch up.
3. Verify HTTPS, home/map, CSS, JavaScript, catalog assets, an old hash link, an old `workers.dev` share, two distinct `/share/` cards and exact open states. Test paste previews without sending. Use fresh different view links if the client cached old generic cards and give cold screenshot tests at least 11 seconds apart. Verify a future/unsupported state still serves the static navigation page. Only then switch the share button, unless a generic-first release was approved.

## Rollback

Remove the Worker route to restore the GitHub Pages generic card and exact opening at the same URL. If unrelated home/assets/HTTPS are affected or renewal fails, flip only the `history` CNAME back to DNS only (same target) and confirm direct GitHub responses. If you added a hostname-scoped rule for this rollout, remove only that rule. Do not delete the static route or old pilot. Once caches clear, all three existing link forms still open the map.

## Local verification

From the repository root:

```sh
node --test tests/share-link.test.cjs
cd workers/share-preview-pilot
npm ci --no-audit --no-fund
node --test test/*.test.cjs test/*.test.mjs
WRANGLER_SEND_METRICS=false npx wrangler deploy --dry-run --config wrangler.share-overlay.toml
```

Sources: [Worker Routes](https://developers.cloudflare.com/workers/configuration/routing/routes/), [free limits and fail-open](https://developers.cloudflare.com/workers/platform/limits/), [proxy impact](https://developers.cloudflare.com/dns/proxy-status/), [Universal SSL coverage](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/), [strict origin TLS](https://developers.cloudflare.com/ssl/origin-configuration/ssl-modes/full-strict/), [cache rules](https://developers.cloudflare.com/cache/how-to/cache-rules/settings/), [GitHub Pages HTTPS](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https), [reported certificate-renewal risk](https://github.com/github/pages-health-check/issues/153).
