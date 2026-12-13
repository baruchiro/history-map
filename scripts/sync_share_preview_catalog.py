#!/usr/bin/env python3
"""Sync the share preview assets with the public catalog."""
import argparse
import hashlib
import re
from pathlib import Path

from check_contributions import check, encoded


ROOT = Path(__file__).resolve().parents[1]
PREVIEW = ROOT / 'workers/share-preview-pilot'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verify-source', action='store_true',
                        help='require the public catalog to match the reviewed list sources')
    parser.add_argument('--source', type=Path, default=ROOT,
                        help='checkout containing the reviewed public catalog and list inputs')
    args = parser.parse_args()
    public = args.source / 'docs/site/catalog.json'
    if public.is_symlink() or not public.is_file():
        raise SystemExit('Expected a regular reviewed public catalog')
    raw = public.read_bytes()
    if args.verify_source and raw != encoded(check(args.source / 'lists')).encode('utf-8'):
        raise SystemExit('Public catalog is stale; rebuild docs/site/catalog.json from the reviewed lists')
    index = PREVIEW / 'src/index.mjs'
    version = hashlib.sha256(raw).hexdigest()[:8] + '-p1'
    updated, count = re.subn(r"^const VERSION='[^']*';$", f"const VERSION='{version}';",
                             index.read_text(encoding='utf-8'), flags=re.MULTILINE)
    if count != 1:
        raise SystemExit('Expected exactly one preview cache version in src/index.mjs')
    (PREVIEW / 'assets/site/catalog.json').write_bytes(raw)
    index.write_text(updated, encoding='utf-8')


if __name__ == '__main__':
    main()
