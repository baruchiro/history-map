"""Guards for the unlisted institutions page, embed mode and the list license."""
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / 'docs'


class TextStart(HTMLParser):
    def __init__(self):
        super().__init__()
        self.skip = 0
        self.bad = []

    def handle_starttag(self, tag, attrs):
        if tag in {'script', 'style'}:
            self.skip += 1

    def handle_endtag(self, tag):
        if tag in {'script', 'style'} and self.skip:
            self.skip -= 1

    def handle_data(self, data):
        if self.skip:
            return
        text = ' '.join(data.split())
        if not text or not re.search(r'[\u0590-\u05FF]', text):
            return
        if re.match(r'[A-Za-z]', text):
            self.bad.append(text[:80])


class PublicPageTests(unittest.TestCase):
    def test_institutions_page_is_unlisted_hebrew(self):
        page = (DOCS / 'institutions.html').read_text(encoding='utf-8')
        self.assertIn('lang="he"', page)
        self.assertIn('dir="rtl"', page)
        self.assertIn('name="robots" content="noindex"', page)
        self.assertIn('mailto:baruchiro@gmail.com', page)
        self.assertIn('embed-demo.html', page)
        self.assertIn('בתיאום', page)
        for word in ['משרד החינוך', 'מענק', 'Ministry', 'grant', 'הטמעה הציבורית', 'קוד להעתקה', 'בלי תשלום']:
            self.assertNotIn(word, page)
        self.assertIn('<h2>מחירים</h2>', page)
        self.assertIn('₪', page)
        # The public price list permits free corrections, not free institutional services.
        self.assertNotIn('חינם', page.replace('תיקון חינם של כל טעות', ''))
        parser = TextStart()
        parser.feed(page)
        self.assertEqual(parser.bad, [])

    def test_embed_demo_and_no_frame_blocking(self):
        demo = (DOCS / 'embed-demo.html').read_text(encoding='utf-8')
        self.assertIn('name="robots" content="noindex"', demo)
        self.assertIn('dir="rtl"', demo)
        self.assertIn('institutions.html', demo)
        self.assertIn('בתיאום', demo)
        self.assertNotIn('<textarea', demo)
        self.assertNotIn('העתקת הקוד', demo)
        self.assertNotIn('?ref=', demo)
        for word in ['משרד החינוך', 'מענק', 'חינם', 'מחיר', 'Ministry', 'קוד להעתקה']:
            self.assertNotIn(word, demo)
        parser = TextStart()
        parser.feed(demo)
        self.assertEqual(parser.bad, [])
        index = (DOCS / 'index.html').read_text(encoding='utf-8')
        self.assertIn('id="embedCredit"', index)
        self.assertIn('history.baruchiro.com', index)
        self.assertIn('get("embed")==="1"', index)
        self.assertIn('id="embedBlocked"', index)
        self.assertIn('הטמעת המפה זמינה למוסדות בתיאום מראש', index)
        self.assertIn('target="_top"', index)
        self.assertIn('https://history.baruchiro.com/institutions.html', index)
        app = (DOCS / 'app.js').read_text(encoding='utf-8')
        self.assertIn('site/embed-allowlist.json', app)
        self.assertIn('HistoryEmbedGate', app)
        allow = (DOCS / 'site' / 'embed-allowlist.json').read_text(encoding='utf-8')
        self.assertEqual(__import__('json').loads(allow)['origins'], ['https://history.baruchiro.com'])
        for blocked in ['X-Frame-Options', 'frame-ancestors', 'top.location', 'parent.location']:
            self.assertNotIn(blocked, index)
            self.assertNotIn(blocked, app)
        for name in ['teachers.html', 'collections.html']:
            self.assertNotIn('institutions.html', (DOCS / name).read_text(encoding='utf-8'))

    def test_event_image_is_https_only_and_not_cc_by(self):
        app = (DOCS / 'app.js').read_text(encoding='utf-8')
        self.assertIn('function imageBlock', app)
        self.assertIn("u.protocol!=='https:'", app)
        self.assertIn('CC BY 4.0', app[app.index('function imageBlock'):app.index('function candidates')])
        notice = (ROOT / 'lists' / 'LICENSE.txt').read_text(encoding='utf-8')
        self.assertIn('Images', notice)

    def test_list_license_and_code_license_stay_separate(self):
        notice = (ROOT / 'lists' / 'LICENSE.txt').read_text(encoding='utf-8')
        self.assertIn('CC BY 4.0', notice)
        self.assertIn('creativecommons.org/licenses/by/4.0', notice)
        self.assertIn('AGPL-3.0-only', notice)
        readme = (ROOT / 'README.md').read_text(encoding='utf-8')
        self.assertIn('lists/LICENSE.txt', readme)
        self.assertIn('AGPL-3.0-only', readme)
        code = (ROOT / 'LICENSE').read_text(encoding='utf-8')
        self.assertIn('GNU AFFERO GENERAL PUBLIC LICENSE', code)


if __name__ == '__main__':
    unittest.main()
