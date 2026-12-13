# History map share preview pilot

A separate Cloudflare Worker tests rich, state-specific WhatsApp previews for new public history-map links. It does not change the live map, its share button, its DNS, or the existing analytics Worker. It has no database or third-party analytics. Cloudflare can still process standard request data as the host; use only public map states.

## Deploy only on Workers Free

1. In the intended Cloudflare account, open **Workers Plans** from the [Browser Run pricing page](https://developers.cloudflare.com/browser-run/pricing/) and check that **Workers Free** is the current plan and a `workers.dev` subdomain already exists. Do not infer this from a site's domain plan, a free trial, or one usage readout. **Stop** if Workers Paid appears, if Cloudflare requests an upgrade/billing change, or if the subdomain hasn't been set up. Do not change anything in the dashboard for this pilot.
2. Unzip, open this directory in a terminal with Node.js 22, and run:

   ```sh
   npm ci
   WRANGLER_SEND_METRICS=false npm run check
   npx wrangler login
   npx wrangler whoami
   ```

   Confirm it is the same Free account and that you have the normal Worker deployment permission there. `wrangler deploy` updates a Worker if its name already exists: in the dashboard verify `history-map-share-pilot-dec13` doesn't already exist, or stop and choose a fresh name in `wrangler.toml`. If `whoami` lists multiple accounts, set `CLOUDFLARE_ACCOUNT_ID` to the ID of the verified account locally or stop if you aren't sure which one to select. Do not create a token or copy existing secrets into this package. The Browser Run binding uses the signed-in account's existing capability, with no separate runtime API token.
3. Run `WRANGLER_SEND_METRICS=false npm run deploy:workers-free` and send back the `workers.dev` URL together with confirmation that the account showed **Workers Free**. If the deployed endpoint doesn't finish as expected, send the error summary without copying any credential. There are no DNS routes in this package. No billing or plan action is part of this setup.

The Free account itself is the no-spend gate: Browser Run stops at its free limit. There is no account/billing credential in this pilot to enforce the plan at runtime. Keep the account on Free for the duration of the test, and delete the pilot Worker separately afterward if it won't be used.

## What to test

Generate a pilot URL from a known public map link, without re-sharing its old fragment:

```sh
node sample-link.cjs 'https://REPLACE-WITH-THE-DEPLOYED-WORKER.workers.dev' 'https://history.baruchiro.com/#...'
```

This does not publish or send the link. The same code accepts any known public view allowed by the pilot guard, not just the examples. Open two test links and confirm the exact year, lists, framing and selected event after opening the map. Check each card in WhatsApp by pasting into a test composer **without sending**. Trigger the two cold renders at least 11 seconds apart: Browser Run Free has a ten-second gate on Quick Actions, 10 minutes/day, and other account traffic shares these limits. When Browser Run cannot return a matching screenshot, the title and lists remain available and the picture is honest generic fallback. A failed screenshot is not cached by the Worker; the chat client may still cache it.

## Local checks and bounds

- `npm run check`: tests crawler HTML, canonical click-through, separate image keys, attribution allowlist, private/unknown input rejection, fallback and Wrangler bundle/binding validation. It does not deploy.
- `python test/render-check.py SCREENSHOT_DIRECTORY` optionally exercises Chromium against the bundled render target. Requires `google-chrome-stable` and Python `websocket-client`. External network resolution is disabled by the harness. Five views were tested locally: Emmaus, Tyre, Sputnik, March 1933, and an empty selection.
- The pilot does not include free-text search or private lists. It pins the known public catalog/renderer, rejects unsupported public state rather than guessing, and validates nonempty screenshots and the map state. Monthly views, selected borders, list order, year and viewport round-trip. A chosen historical territory must belong to the visible source period before an exact image is emitted. It doesn't send analytics. Titles show up to five list names in the art plus a count; the interactive site shows all.
- The complete Worker with its local Browser Run binding returned a real 1200×630 PNG from its HTTP image route. The managed Browser Run binding and WhatsApp have not been exercised remotely from Baruch's account yet. This first package is for a limited test, not a production share service. The package's optional isolate rate guard and local edge cache do not coordinate globally. Cloudflare's documented Free limits remain the backstop. Do not change the map's sharing code based solely on local evidence.

Sources: https://developers.cloudflare.com/browser-run/limits/ · https://developers.cloudflare.com/browser-run/quick-actions/screenshot-endpoint/ · https://developers.cloudflare.com/browser-run/reference/configuration/ · https://developers.cloudflare.com/workers/platform/limits/

Map/data derived from https://github.com/baruchiro/history-map at `d9805944b858c6154277e9198ef24eeb4bd9ab75`. Coastlines: Natural Earth (public domain). Borders: Cliopatria, Ed Chalstrey, James Bennett and Seshat Global History Databank, CC BY 4.0; projected and simplified as described in `assets/GEOGRAPHY.md`. The bundled Hebrew fonts' notices are in `assets/FONT-LICENSE.txt`.
