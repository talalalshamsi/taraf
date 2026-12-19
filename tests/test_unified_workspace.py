"""Run: python3 tests/test_unified_workspace.py"""
from html.parser import HTMLParser
from pathlib import Path

class Workspace(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links, self.tags, self.attrs, self.anchors = {}, [], [], []
    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        self.tags.append(tag)
        self.attrs.append(attributes)
        if tag == "a":
            self.anchors.append(attributes)
            if attributes.get("id") and attributes.get("href"):
                self.links[attributes["id"]] = attributes["href"]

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
assert len(page.anchors) == 3
assert all(a.get("id") and a.get("href") for a in page.anchors)
assert len({a["id"] for a in page.anchors}) == len(page.anchors)
assert all(f"env(safe-area-inset-{side},0px)" in source for side in ("top", "right", "bottom", "left"))
assert "font-weight:750" not in source and "font-weight:720" not in source
print("13 static structural/security and mobile-readiness assertions passed.")
