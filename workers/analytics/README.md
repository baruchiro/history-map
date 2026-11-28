# History map worker (Cloudflare Worker + D1)

Standalone folder: it can move to its own repo or sit next to another Worker (for example a podcast relay) without touching the site. Address: `https://history-map-analytics.baruchiro.workers.dev`.

Deploy: GitHub Actions on merge to master (`.github/workflows/deploy-analytics-worker.yml`), secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` (the Account ID is not secret). No token in code. The job runs `npx wrangler d1 migrations apply history-map-analytics --remote` before `npx wrangler deploy`, so a new file in `migrations/` (today `0002_requests.sql`, same pattern as `0001_list_views.sql`) is applied on that deploy.

## List counts

- `POST /list-view` with `{"list":"<catalog key>"}` adds 1 to a counter for today (UTC).
- Stored in D1 table `list_views(day, list, count)`. Nothing else: no IP, user agent, cookie, identifier or time of day.
- Only keys in `allowed-lists.json` are accepted. It is generated from `docs/site/catalog.json` by `python3 scripts/sync_allowed_lists.py`; a test and the deploy job fail when it is out of date.
- Only requests from `https://history.baruchiro.com` (and the GitHub Pages address) are accepted.
- The site sends the key only on explicit list selection, once per list per page load, and never from browsers marked as excluded, with Do Not Track, or automation.
- Read the counts: `npx wrangler d1 execute history-map-analytics --remote --command "SELECT list, SUM(count) c FROM list_views GROUP BY list ORDER BY c DESC"`.

## Form requests

`POST /request` stores a row from `docs/request.html` (teachers) or `docs/institutions.html` (institutions). JSON body:

- `kind`: `teacher` or `institution`.
- Teacher fields: `topic` (required, max 200), optional `grade` (100), `range` (150), `source` (200), `contact` (150).
- Institution fields: `org` (required, max 150), `message` (required, max 800), optional `contact` (150).
- `website` is a honeypot. A non-empty value gets a success response and is not stored.

The row goes into D1 table `requests(id, created_at, kind, fields, status)`. `fields` is JSON. `status` defaults to `new`. These rows can contain an email or phone the visitor typed so a reply is possible. Treat query output as private contact data and do not commit it.

CORS allows `https://history.baruchiro.com`, plus `localhost`, `127.0.0.1` and `::1` for local development. The GitHub Pages origin is not accepted on this route. A page opened on localhost posts to `http://localhost:8787/request` (`npx wrangler dev` from this folder). The public site posts to `https://history-map-analytics.baruchiro.workers.dev/request`.

Rate limit: 8 accepted posts per UTC hour. The counter lives in `request_rates(ip_hash, hour, count)`. `ip_hash` is the hex SHA-256 of `history-map-request:` plus the client IP. The raw IP is not stored. Buckets older than 48 hours are deleted on a later post. The `CF-Connecting-IP` header is read only to compute that hash.

Read requests, newest first:

```sh
npx wrangler d1 execute history-map-analytics --remote --command "SELECT id, created_at, kind, status, fields FROM requests ORDER BY created_at DESC"
```

### Notifications

Both options are off unless configured. A missing secret or binding is skipped, and a notification failure still keeps the stored row. Nothing is hardcoded.

Webhook: an HTTPS URL in the Worker secret `NOTIFY_WEBHOOK`. The Worker POSTs JSON `{text, kind, id, created_at, fields}`.

```sh
npx wrangler secret put NOTIFY_WEBHOOK
```

Email: a Cloudflare [send_email](https://developers.cloudflare.com/email-routing/email-workers/send-email-workers/) binding named `SEND_EMAIL`, plus secrets `NOTIFY_EMAIL_FROM` and `NOTIFY_EMAIL_TO`. Both addresses are required; otherwise email is skipped. The from address has to be one Email Routing can send from. Add the binding in `wrangler.toml` only after that address is verified:

```toml
[[send_email]]
name = "SEND_EMAIL"
```

```sh
npx wrangler secret put NOTIFY_EMAIL_FROM
npx wrangler secret put NOTIFY_EMAIL_TO
```
