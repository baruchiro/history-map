#!/usr/bin/env python3
"""Sync the share preview assets with the public catalog."""
import hashlib
from pathlib import Path
import re


ROOT = Path(__file__).resolve().parents[1]
PREVIEW = ROOT / 'workers/share-preview-pilot'


def main():
    raw = (ROOT / 'docs/site/catalog.json').read_bytes()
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
