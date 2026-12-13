#!/usr/bin/env python3
"""Upload or release the checked bundle to the existing share Worker only."""
import argparse
import hashlib
import json
import os
import re
import subprocess
import tempfile
import time
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener, urlopen

ROOT = Path(__file__).resolve().parent
WORKER = 'history-map-share-pilot-dec13'
SITE = 'https://history.baruchiro.com'
LEGACY = f'https://{WORKER}.baruchiro.workers.dev'
REPOSITORY = 'baruchiro/history-map'
UUID = r'[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}'
VIEWS = (
    ('y=1599&l=mussar-thought-books-first-print&b=1&a=336,60,114,64', '1599',
     'ספרי מוסר ומחשבה', None),
    ('y=-165&l=hellenistic-powers,judea-and-the-hasmoneans,maccabean-revolt-hanukkah'
     '&b=0&a=383,82,94,68&e=custom-fcc3124a731bbc7ea35f', '165 לפנה״ס',
     'יהודה ובית חשמונאי', 'd9805944-p1'),
)


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


class Tags(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.og = {}
        self.open_map = None
        self.open_script = None
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'meta' and attrs.get('property', '').startswith('og:'):
            self.og[attrs['property']] = attrs.get('content', '')
        if tag == 'a' and attrs.get('id') == 'open-map':
            self.open_map = attrs.get('href')
        if tag == 'script' and attrs.get('src', '').startswith('open.js?'):
            self.open_script = attrs['src']


def probe(fetch, expected=None):
    """Check two canonical cards, state, and legacy image paths without Browser Run calls."""
    for query, title, description, older_image in VIEWS:
        canonical_url = f'{SITE}/share/?v=1&{query}'
        canonical = Tags(fetch(canonical_url).decode())
        legacy = Tags(fetch(f'{LEGACY}/s?{query}').decode())
        c, old = canonical.og, legacy.og
        require(c.get('og:url') == canonical_url and canonical.open_script,
                'Canonical share route or click handler did not survive')
        require(title in c.get('og:title', '') and description in c.get('og:description', '')
                and c.get('og:title') == old.get('og:title')
                and c.get('og:description') == old.get('og:description'), 'Card metadata mismatch')
        image = c.get('og:image', '')
        require(image == old.get('og:image') and image.startswith(LEGACY + '/card.png?'),
                'Canonical and legacy cards must use the existing renderer')
        version = parse_qs(urlsplit(image).query).get('cv', [])
        require(len(version) == 1 and re.fullmatch(r'[0-9a-f]{8}-p1', version[0]),
                'Invalid image cache revision')
        if expected:
            require(version == [expected], 'Card did not pick up the candidate catalog')
        destination = urlsplit(legacy.open_map or '')
        state = parse_qs(destination.fragment)
        source = parse_qs(query)
        require(destination._replace(fragment='').geturl() == SITE + '/'
                and all(state.get(out) == source.get(key) for key, out in
                        [('y', 'y'), ('l', 'lists'), ('b', 'borders'), ('a', 'map'), ('e', 'event')]),
                'Legacy card no longer opens the exact map state')
        if older_image:
            fetch(image.replace('cv=' + version[0], 'cv=' + older_image, 1), image_head=True)
        fetch(image, image_head=True)


def public_fetch(url, image_head=False):
    # All callers supply a hardcoded origin or validate the exact renderer prefix.
    request = Request(url, method='HEAD' if image_head else 'GET', headers={'Cache-Control': 'no-cache', 'User-Agent': 'history-map-share-ci/1.0'})
    with urlopen(request, timeout=12) as response:
        require(response.url == url and response.status == 200, 'Unexpected public URL or status')
        if image_head:
            require(response.headers.get_content_type() == 'image/png'
                    and response.headers.get('Cache-Control') == 'public, max-age=86400',
                    'Renderer did not accept a known image URL')
        return response.read(16 * 1024 * 1024)


def retry(check, attempts, delay):
    for attempt in range(attempts):
        try:
            return check()
        except (OSError, ValueError, RuntimeError):
            if attempt + 1 == attempts:
                raise
            time.sleep(delay)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Cloudflare:
    def __init__(self, account, token):
        require(re.fullmatch('[0-9a-f]{32}', account) and token, 'Missing existing Cloudflare Actions secrets')
        self.url = f'https://api.cloudflare.com/client/v4/accounts/{account}/workers/scripts/{WORKER}/deployments'
        self.token = token

    def request(self, payload=None):
        # Do not retry a deployment POST: read state first on an ambiguous result.
        request = Request(self.url, data=json.dumps(payload).encode() if payload else None,
                          headers={'Authorization': f'Bearer {self.token}', 'Content-Type': 'application/json'})
        with build_opener(NoRedirect).open(request, timeout=20) as response:
            require(response.url == self.url, 'Unexpected Cloudflare deployment API URL')
            result = json.load(response)
        require(result.get('success') is True, 'Cloudflare deployment API rejected the request')
        return result['result']

    def current(self):
        deployments = self.request()['deployments']
        require(deployments, 'Existing deployment could not be established')
        deployment = deployments[0]
        versions = deployment['versions']
        require(len(versions) == 1 and versions[0]['percentage'] == 100
                and re.fullmatch(UUID, versions[0]['version_id'])
                and re.fullmatch(UUID, deployment['id']), 'Expected one known live version at 100%')
        return deployment['id'], versions[0]['version_id']

    def deploy(self, version, message):
        result = self.request({'strategy': 'percentage', 'versions': [{'version_id': version, 'percentage': 100}],
                               'annotations': {'workers/message': message}})
        deployment_id = result['id']
        require(re.fullmatch(UUID, deployment_id), 'Unexpected Cloudflare deployment ID')
        return deployment_id


def activate(cf, previous, candidate, verify, revision):
    """Verify activation; restore only our deployment, never a concurrent manual release."""
    require(cf.current() == previous, 'The live deployment changed before activation')
    print(f'Rollback version: {previous[1]}; candidate: {candidate}', flush=True)
    # On an ambiguous POST response, do not guess which deployment we own or
    # retry the POST. The log provides the exact versions for dashboard recovery.
    active = (cf.deploy(candidate, f'History map share catalog {revision}'), candidate)
    try:
        retry(lambda: require(cf.current() == active, 'Candidate is not the sole live deployment'), 3, 2)
        verify()
        require(cf.current() == active, 'Live deployment changed during verification')
    except Exception:
        current = retry(cf.current, 3, 2)
        if current == active:
            restored = (cf.deploy(previous[1], f'Rollback failed share catalog {revision}'), previous[1])
            retry(lambda: require(cf.current() == restored,
                                  f'Rollback not confirmed; restore {previous[1]} in Cloudflare'), 3, 2)
            print(f'Rollback confirmed by Cloudflare: {previous[1]}', flush=True)
        elif current != previous:
            print('Another deployment is live; it was not overwritten.', flush=True)
        raise


CATALOG_INPUTS = ('lists/', 'docs/site/catalog.json')


def ensure_latest(source, sha):
    # Git's public master read intentionally runs without the deploy credential.
    # A newer unrelated push is fine; a changed public catalog is not.
    env = {**os.environ}
    env.pop('CLOUDFLARE_API_TOKEN', None)
    env.pop('CLOUDFLARE_ACCOUNT_ID', None)
    subprocess.run(['git', 'fetch', '--no-tags', '--depth=1', 'origin', 'refs/heads/master'],
                   cwd=source, env=env, check=True)
    result = subprocess.run(['git', 'diff', '--quiet', sha, 'FETCH_HEAD', '--', *CATALOG_INPUTS],
                            cwd=source, env=env)
    require(result.returncode == 0, 'A newer master changed catalog inputs; no promotion')


def upload(sha):
    tag = f"catalog-{sha[:8]}-{os.environ['GITHUB_RUN_ID']}-{os.environ['GITHUB_RUN_ATTEMPT']}"
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / 'wrangler.jsonl'
        subprocess.run(['node_modules/.bin/wrangler', 'versions', 'upload', '--name', WORKER,
                        '--tag', tag, '--message', f'History map share catalog {sha[:12]}'], cwd=ROOT,
                       env={**os.environ, 'WRANGLER_OUTPUT_FILE_PATH': str(path)}, check=True)
        entries = [json.loads(line) for line in path.read_text().splitlines()]
    matches = [e.get('version_id', '') for e in entries
               if e.get('type') == 'version-upload' and e.get('worker_name') == WORKER]
    require(len(matches) == 1 and re.fullmatch(UUID, matches[0]), 'Could not identify exact Wrangler upload')
    print(f'Uploaded {tag}: {matches[0]}', flush=True)
    return matches[0]


def run(promote, source):
    sha = os.environ.get('GITHUB_SHA', '')
    require(os.environ.get('GITHUB_REPOSITORY') == REPOSITORY
            and os.environ.get('GITHUB_REF') == 'refs/heads/master'
            and re.fullmatch('[0-9a-f]{40}', sha), 'Release is limited to this repository and master')
    trusted_sha = os.environ.get('SHARE_PREVIEW_RELEASE_ON_WORKERS_FREE', '')
    require(re.fullmatch('[0-9a-f]{40}', trusted_sha), 'A trusted release revision is not enabled by the owner')
    own_sha = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    require(own_sha == trusted_sha, 'Release checkout must match the owner-pinned revision')
    raw = (ROOT / 'assets/site/catalog.json').read_bytes()
    expected = hashlib.sha256(raw).hexdigest()
    revision = expected[:8] + '-p1'
    config = (ROOT / 'wrangler.toml').read_text()
    require(re.findall(r'^name *= *"(.*)"$', config, re.M) == [WORKER]
            and re.findall(r'^workers_dev *= *(.*)$', config, re.M) == ['true']
            and re.findall(r'^preview_urls *= *(.*)$', config, re.M) == ['false']
            and not re.search(r'^\s*routes?\s*=', config, re.M), 'Unexpected Worker configuration')
    cf = Cloudflare(os.environ.get('CLOUDFLARE_ACCOUNT_ID', ''), os.environ.get('CLOUDFLARE_API_TOKEN', ''))
    source_sha = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=source, text=True).strip()
    require(source_sha == sha, 'Catalog checkout must match this workflow run')
    if promote:
        # A list must be visible on Pages before its Worker share card treats it as public.
        retry(lambda: require(hashlib.sha256(public_fetch(f'{SITE}/site/catalog.json?share-release={expected}')).hexdigest()
                              == expected, 'Pages is not serving the checked catalog'), 18, 10)
        retry(lambda: probe(public_fetch), 3, 4)
    ensure_latest(source, sha)
    previous = cf.current()
    candidate = upload(sha)
    require(cf.current() == previous, 'The live deployment changed during staging')
    if promote:
        ensure_latest(source, sha)
        activate(cf, previous, candidate, lambda: retry(lambda: probe(public_fetch, revision), 8, 6), revision)
        print(f'Live and verified: {candidate} ({revision})', flush=True)
    else:
        print(f'Staged only; no traffic changed. Live version: {previous[1]}', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--promote', action='store_true')
    parser.add_argument('--source', type=Path, required=True, help='catalog-only checkout')
    args = parser.parse_args()
    run(args.promote, args.source.resolve())
