"""Render the Studio 01 demo theme (Shopify Liquid) into a static site.

Shopify can't run Liquid outside a store, so this is a deliberately small
stand-in engine: it understands the tags and filters this theme actually uses,
feeds each section the settings from its JSON template, and writes plain HTML
plus the theme's own assets. Output goes to dist/.
"""
import json
import re
import shutil
import sys
from pathlib import Path

import liquid
from liquid import Environment, TemplateSource
from liquid.exceptions import LiquidError
from liquid.loaders import FileSystemLoader
from liquid.loaders import FileSystemLoader as _FSL

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"

SCHEMA_RE = re.compile(r"{%-?\s*schema\s*-?%}.*?{%-?\s*endschema\s*-?%}", re.S)


# ---------------------------------------------------------------- helpers
def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def read_json(path):
    """Shopify writes a /* ... */ banner above settings JSON; strip it first."""
    text = re.sub(r"^\s*/\*.*?\*/", "", read(path), flags=re.S)
    text = re.sub(r",(\s*[}\]])", r"\1", text)  # Shopify allows trailing commas
    return json.loads(text)


FORM_RE = re.compile(r"{%-?\s*form\s+([^%]*?)-?%}")


def strip_schema(text):
    text = SCHEMA_RE.sub("", text)

    def form_tag(m):
        args = m.group(1)
        ident = re.search(r"id:\s*'([^']+)'", args)
        cls = re.search(r"class:\s*'([^']+)'", args)
        attrs = ' method="post" action="#"'
        if ident:
            attrs += f' id="{ident.group(1)}"'
        if cls:
            attrs += f' class="{cls.group(1)}"'
        return f"<form{attrs}>"

    text = FORM_RE.sub(form_tag, text)
    text = re.sub(r"{%-?\s*endform\s*-?%}", "</form>", text)

    # {% style %} / {% javascript %} wrap plain CSS and JS in a Shopify-specific tag
    text = re.sub(r"{%-?\s*style\s*-?%}", "<style>", text)
    text = re.sub(r"{%-?\s*endstyle\s*-?%}", "</style>", text)
    text = re.sub(r"{%-?\s*javascript\s*-?%}", "<script>", text)
    text = re.sub(r"{%-?\s*endjavascript\s*-?%}", "</script>", text)

    # pagination and section-rendering tags have no static meaning here
    text = re.sub(r"{%-?\s*(end)?paginate[^%]*-?%}", "", text)
    text = re.sub(r"{%-?\s*(end)?section\s+'[^']*'\s*-?%}", "", text)
    return text


def asset_url(name, *a, **k):
    return f"assets/{str(name).strip()}"


def image_url(src, **kw):
    # static images already live in assets/ with known dimensions
    if isinstance(src, dict):
        return ""
    return f"assets/{str(src).strip()}"


def image_tag(src, **kw):
    if isinstance(src, dict):
        src = src.get("src", "")
    alt = kw.get("alt", "")
    if isinstance(alt, dict):
        alt = alt.get("value", "")
    cls = f' class="{kw["class"]}"' if kw.get("class") else ""
    loading = kw.get("loading", "lazy")
    return f'<img src="{src}" alt="{alt}"{cls} loading="{loading}">'


def stylesheet_tag(src, **kw):
    preload = " rel=\"preload\" as=\"style\" onload=\"this.onload=null;this.rel='stylesheet'\"" if kw.get("preload") else " rel=\"stylesheet\""
    return f'<link href="{src}"{preload}>'


def script_tag(src, **kw):
    return f'<script src="{src}" defer></script>'


def t(key, **kw):
    """Tiny translations stand-in: return the last dotted segment, title-cased."""
    text = str(key)
    if isinstance(kw, dict):
        for k, v in kw.items():
            text = text.replace(f"{{{{ {k} }}}}", str(v))
    return text.split(".")[-1].replace("_", " ").capitalize()


def money(cents):
    try:
        return f"${float(cents) / 100:,.2f}"
    except (TypeError, ValueError):
        return "$0.00"


def money_with_currency(cents):
    return money(cents) + " USD"


def link_to(text, url, **kw):
    return f'<a href="{url}">{text}</a>'


def inline_asset_content(name):
    try:
        return read(f"assets/{name}")
    except OSError:
        return ""


def font_face(family, *a, **k):
    return ""


class SnippetLoader(FileSystemLoader):
    """Load snippets from snippets/, stripping the {% schema %} block first."""

    def get_source(self, env, template_name, *args, **kwargs):
        src = super().get_source(env, template_name, *args, **kwargs)
        return TemplateSource(
            name=src.name,
            text=strip_schema(src.text),
            path=src.path,
            matter=src.matter,
            up_to_date=src.up_to_date,
        )


class StaticEngine:
    def __init__(self):
        env = Environment(
            loader=SnippetLoader(ROOT / "snippets", ext=".liquid"),
            strict_filters=False,
        )
        filters = {
            "asset_url": asset_url,
            "image_url": image_url,
            "image_tag": image_tag,
            "stylesheet_tag": stylesheet_tag,
            "script_tag": script_tag,
            "t": t,
            "money": money,
            "money_with_currency": money_with_currency,
            "link_to": link_to,
            "inline_asset_content": inline_asset_content,
            "font_face": font_face,
            "font_modify": lambda f, *a, **k: f,
            "strip_html": lambda s: re.sub(r"<[^>]+>", "", str(s)),
            "time_tag": lambda *a, **k: "",
            "default_pagination": lambda *a, **k: "",
            "payment_type_svg_tag": lambda *a, **k: "",
            "payment_button": lambda *a, **k: "",
            "structured_data": lambda *a, **k: "",
        }
        def wrap(fn):
            # python-liquid 2.x prepends a FilterContext to every filter call
            def inner(_ctx, *args, **kwargs):
                return fn(*args, **kwargs)

            return inner

        env.filters.update({name: wrap(fn) for name, fn in filters.items()})
        self.env = env

    def parse(self, text, name="template"):
        return self.env.parse(strip_schema(text))

    def render(self, text, ctx, name="template"):
        tpl = self.parse(text, name)
        return tpl.render(ctx)


def main():
    engine = StaticEngine()

    settings = read_json("config/settings_data.json").get("current", {})
    template = read_json("templates/index.json")

    # sections requested by the JSON template, in order
    ctx_base = {
        "settings": settings,
        "shop": {
            "name": "Studio 01",
            "currency": "USD",
            "money_format": "${{amount}}",
            "url": "/",
            "domain": "studio01.example",
            "permanent_domain": "studio01.example",
            "enabled_payment_types": [],
        },
        "routes": {
            "root_url": "/", "cart_url": "/cart", "search_url": "/search",
            "collections_url": "/collections",
        },
        "request": {"locale": {"iso_code": "en"}, "path": "/", "host": "studio01.example"},
        "template": {"name": "index", "suffix": None, "directory": None},
        "customer": None,
        "cart": {"item_count": 0, "total_price": 0, "items": [], "empty": True},
        "collections": [],
        "all_products": [],
        "page_title": "Studio 01",
        "page_description": "Studio 01 — demo storefront.",
        "content_for_header": "",
    }

    rendered = []
    for key, sec in template["sections"].items():
        if sec.get("type") in (None, "shopify://apps"):
            continue
        path = ROOT / "sections" / f"{sec['type']}.liquid"
        if not path.exists():
            print(f"  !! missing section file {sec['type']}", file=sys.stderr)
            continue
        settings_for_section = dict(sec.get("settings", {}))
        # the static page has no store, so the deck must fall back to its teaser cards
        if sec["type"] == "collection-deck":
            settings_for_section["placeholder_cards"] = True
        section_obj = {
            "id": key,
            "settings": settings_for_section,
            "blocks": list(sec.get("blocks", {}).values()),
            "index": len(rendered),
        }
        ctx = dict(ctx_base, section=section_obj, blocks=section_obj["blocks"])
        try:
            html = engine.render(read(f"sections/{sec['type']}.liquid"), ctx, sec["type"])
        except LiquidError as exc:
            print(f"  !! {sec['type']}: {exc}", file=sys.stderr)
            continue
        rendered.append(html)
        print(f"  ok {sec['type']}")

    content_for_layout = "\n".join(rendered)

    # header / footer groups
    def render_group(path):
        group = read_json(path)
        order = group.get("order") or list(group.get("sections", {}).keys())
        out = []
        for key in order:
            sec = group["sections"][key]
            ctx = dict(
                ctx_base,
                section={"id": key, "settings": sec.get("settings", {}), "blocks": [], "index": 0},
                blocks=[],
            )
            try:
                out.append(engine.render(read(f"sections/{sec['type']}.liquid"), ctx, sec["type"]))
            except LiquidError as exc:
                print(f"  !! group {sec['type']}: {exc}", file=sys.stderr)
        return "\n".join(out)

    layout_src = read("layout/theme.liquid")
    layout_src = re.sub(r"{%-?\s*sections\s+'header-group'\s*-?%}", render_group("sections/header-group.json"), layout_src)
    layout_src = re.sub(r"{%-?\s*sections\s+'footer-group'\s*-?%}", render_group("sections/footer-group.json"), layout_src)

    ctx = dict(ctx_base, content_for_layout=content_for_layout)
    # render snippets referenced by {% render %} through the same environment
    html = engine.render(layout_src, ctx, "theme")

    DIST.mkdir(exist_ok=True)
    (DIST / "index.html").write_text(html, encoding="utf-8")

    assets_out = DIST / "assets"
    if assets_out.exists():
        shutil.rmtree(assets_out)
    shutil.copytree(ROOT / "assets", assets_out)

    print(f"wrote {DIST / 'index.html'} ({len(html)} bytes)")


if __name__ == "__main__":
    main()
