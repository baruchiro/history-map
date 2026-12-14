#!/usr/bin/env python3
"""Update the offline renderer's sample catalog. Live shares read Pages directly."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    raw = (ROOT / 'docs/site/catalog.json').read_bytes()
    (ROOT / 'workers/share-preview-pilot/assets/site/catalog.json').write_bytes(raw)


if __name__ == '__main__':
    main()
