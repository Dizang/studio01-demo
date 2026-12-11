# Studio 01 — storefront demo

A generic apparel storefront demo derived from an existing client theme, with every
trace of that client's brand, artwork and copy removed. The source project was only
read and copied — nothing in it was modified to produce this.

## What is in here

- `sections/`, `snippets/`, `layout/`, `templates/`, `config/`, `locales/`, `assets/`
  — the theme itself, de-branded. It installs into any Shopify store as a normal
  theme (upload the zip, or `shopify theme push`).
- `tools/render_static.py` — a small stand-in Liquid engine that renders the home
  template to plain HTML, so the design can be shown as a static page without a
  Shopify store behind it.
- `tools/make_placeholders.py` — builds the demo's product imagery from blank
  crewneck renders: product frames, colour-washed body frames, coming-soon cards.
- `dist/` — the rendered static demo (`index.html` plus the theme's `assets/`).

## Rebuilding

    python tools/make_placeholders.py     # only when the source renders change
    python tools/render_static.py         # writes dist/

The renderer needs `python-liquid` (`pip install python-liquid`). It understands
only the tags and filters this theme uses — `{% schema %}`, `{% form %}`, `{% style %}`
and the section groups are handled, but it is not a Shopify emulator, and anything
that needs a real store (collections, cart, customer) renders as its empty state.

## Demo-only substitutions

- Brand: **Studio 01** (`STUDIO01` in the wordmark). Every former brand string is gone.
- Product: one heavyweight crewneck in three colourways. The client's all-over print
  artwork appears nowhere — the garments are blanks.
- Photography: blank garment renders, colour-washed per colourway. Swap in real
  product photography before any showing that needs to look final.
- Copy: rewritten to match what the demo actually shows (no print, no territory claim).
- The deck runs in placeholder mode: three teaser cards, because there is no store.

## Not real

No commerce. The map says "coming soon", the notify form posts nowhere, the cart is
not wired, and there are no prices, SKUs or policies behind the links.

## Theme architecture (from the Skeleton base)

    assets      static assets (CSS, JS, images, fonts)
    blocks      reusable, nestable UI components
    config      theme settings
    layout      top-level page wrappers
    locales     translations
    sections    modular full-width page components
    snippets    reusable Liquid fragments
    templates   JSON templates that compose sections
