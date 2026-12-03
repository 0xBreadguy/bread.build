"""Apply explicit production indexing policy to a generated deployment."""

from pathlib import Path
import argparse
import re

PRODUCTION_URL = 'https://bread.build/'
PAGES = {'index.html': '', 'explore/index.html': 'explore/', 'browse/index.html': 'browse/'}


def apply_indexing(destination, *, indexable=False, site_url=PRODUCTION_URL):
    if indexable and site_url != PRODUCTION_URL:
        raise ValueError('Indexing is only enabled for https://bread.build/')
    robots = 'index,follow' if indexable else 'noindex,nofollow'
    for name, route in PAGES.items():
        path = Path(destination) / name
        html = path.read_text()
        html, count = re.subn(r'<meta name="robots" content="[^"]*">',
                              f'<meta name="robots" content="{robots}">', html)
        if count != 1:
            raise ValueError(f'Expected one robots meta tag in {name}')
        html = re.sub(r'<link rel="canonical" href="[^"]*">\n?', '', html)
        html = html.replace('</head>', f'<link rel="canonical" href="{PRODUCTION_URL}{route}">\n</head>', 1)
        if name == 'explore/index.html':
            html = re.sub(r'<title>.*?</title>', '<title>Work &amp; ideas — Bread.Build</title>', html, count=1)
        path.write_text(html)
    path = Path(destination) / '_headers'
    headers = re.sub(r'^  X-Robots-Tag:.*\n', '', path.read_text(), flags=re.MULTILINE)
    if not indexable:
        headers = headers.replace('/*\n', '/*\n  X-Robots-Tag: noindex, nofollow\n', 1)
    path.write_text(headers)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('--site-url', default=PRODUCTION_URL)
    parser.add_argument('--indexable', action='store_true')
    args = parser.parse_args()
    apply_indexing(args.directory, indexable=args.indexable, site_url=args.site_url)
