"""Build the demo's product imagery from blank garment renders.

The client's own photography has their print baked into the fabric, so the demo
starts from blank crewneck renders and derives everything the theme expects:
product frames for the deck, colour-washed body frames, and the coming-soon
cards. No alpha cut-outs: each render keeps its studio backdrop and the colour
treatment does the styling, which avoids halos entirely.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
SRC = Path.home() / "AppData/Local/hermes/cache/generated/images"

BLANKS = {
    "purple": SRC / "krea_krea-3_20261211_135805_cd7ad8b7.png",
    "red": SRC / "krea_krea-3_20261211_135806_6a9d4586.png",
    "black": SRC / "krea_krea-3_20261211_135805_da7b6d64.png",
}

WASH = {
    "purple": (86, 30, 128),
    "red": (120, 18, 24),
    "black": (10, 10, 14),
}

IMPACT = "C:/Windows/Fonts/impact.ttf"
CARD = (243, 239, 230)


def cover(im, size, focus=(0.5, 0.5)):
    """Crop to fill size, keeping the given focus point."""
    tw, th = size
    im = im.convert("RGB")
    scale = max(tw / im.width, th / im.height)
    im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))), Image.LANCZOS)
    left = int((im.width - tw) * focus[0])
    top = int((im.height - th) * focus[1])
    return im.crop((left, top, left + tw, top + th))


def wash(im, colour, strength=0.55):
    """Push the frame toward the colourway, like a gel light on the set."""
    tint = Image.new("RGB", im.size, colour)
    out = Image.blend(im, Image.blend(im, tint, 1.0), strength)
    # keep the garment readable: multiply the tint rather than flatten it
    from PIL import ImageChops

    mul = ImageChops.multiply(im, tint.point(lambda v: min(255, int(v * 1.55 + 60))))
    return Image.blend(im, mul, strength)


def vignette(im, amount=0.55):
    w, h = im.size
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    d.ellipse([-w * 0.25, -h * 0.25, w * 1.25, h * 1.25], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(w // 6))
    dark = Image.new("RGB", (w, h), (0, 0, 0))
    return Image.composite(im, Image.blend(im, dark, amount), mask)


def font(size):
    return ImageFont.truetype(IMPACT, size)


def rounded(im, radius):
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius, fill=255)
    out = im.convert("RGBA")
    out.putalpha(mask)
    return out


def main():
    for name, src in BLANKS.items():
        base = Image.open(src).convert("RGB")

        # 1. deck product frame
        prod = wash(cover(base, (720, 624)), WASH[name], 0.42)
        prod = vignette(prod, 0.42)
        prod.save(ASSETS / f"garment-{name}.webp", "WEBP", quality=90, method=6)

        # 2. two body frames: a wide styled shot and a tighter detail crop
        for suffix, size, focus in (("", (940, 996), (0.5, 0.5)), ("2", (940, 996), (0.5, 0.28))):
            frame = wash(cover(base, size, focus), WASH[name])
            frame = vignette(frame, 0.5)
            frame.save(ASSETS / f"body{suffix}-{name}.jpg", quality=92)

        # 3. coming-soon card: cream stock, framed photo, type as art
        card = Image.new("RGB", (940, 1670), CARD)
        photo = rounded(cover(base, (760, 900), (0.5, 0.45)), 10)
        card.paste(photo, (90, 330), photo)
        d = ImageDraw.Draw(card)
        d.text((470, 150), "COMING SOON", font=font(104), fill=(17, 17, 17), anchor="ma")
        d.text((470, 1310), "SWEATERS AVAILABLE SOON", font=font(46), fill=(17, 17, 17), anchor="mm")
        d.text((470, 1440), "PRESENTED BY STUDIO 01", font=font(58), fill=(17, 17, 17), anchor="mm")
        card.save(ASSETS / f"teaser-{name}.jpg", quality=92)

        print(f"{name}: garment / body / body2 / teaser rebuilt")


if __name__ == "__main__":
    main()
