"""Run: python3 tests/test_unified_workspace.py"""
from html.parser import HTMLParser
from pathlib import Path

class Workspace(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links, self.tags, self.attrs = {}, [], []
    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        self.tags.append(tag)
        self.attrs.append(attributes)
        if tag == "a":
            self.links[attributes.get("id", "customer")] = attributes["href"]

source = (Path(__file__).resolve().parents[1] / "workspace.html").read_text(encoding="utf-8")
page = Workspace()
page.feed(source)
assert page.links == {
    "customer": "https://talalalshamsi.github.io/taraf/",
    "orders": "https://talalalshamsi.github.io/taraf/orders.html",
    "production": "https://jazzy-marshmallow-f9bc1b.netlify.app/",
}
assert not {"script", "iframe", "form", "object", "embed"}.intersection(page.tags)
assert page.tags.count("article") == 2
assert page.tags.count("h1") == 1
assert any(a.get("lang") == "ar" and a.get("dir") == "rtl" for a in page.attrs)
assert any(a.get("name") == "viewport" for a in page.attrs)
assert "@media(max-width:580px)" in source
assert all(not any(key.startswith("on") for key in a) for a in page.attrs)
print("8 static structural/security assertions passed.")
