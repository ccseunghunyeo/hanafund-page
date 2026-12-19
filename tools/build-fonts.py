#!/usr/bin/env python3
"""Build the site's own small font files (assets/fonts/*.woff2).

Each file holds only the characters that appear in index.html, js/main.js and css/style.css, so a
phone downloads a handful of small files instead of dozens of pieces from font CDNs.

Run it again whenever you add text with new Korean characters (a new product, a new section…):

    python3 -m venv .fontenv && .fontenv/bin/pip install fonttools brotli
    .fontenv/bin/python tools/build-fonts.py

Until you do, a character that is missing from these files still shows: the browser fetches it
from the CDN fonts that index.html keeps as a fallback, just a little later than the rest.
"""
import io, pathlib, re, sys, urllib.request
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "fonts"
CACHE = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / ".fontcache"
GF = "https://raw.githubusercontent.com/google/fonts/main/ofl/"
SOURCES = {
    "PretendardVariable.woff2": "https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/woff2/PretendardVariable.woff2",
    "BlackHanSans-Regular.ttf": GF + "blackhansans/BlackHanSans-Regular.ttf",
    "NanumGothicCoding-Regular.ttf": GF + "nanumgothiccoding/NanumGothicCoding-Regular.ttf",
    "NanumGothicCoding-Bold.ttf": GF + "nanumgothiccoding/NanumGothicCoding-Bold.ttf",
    # Latin fonts: Google's own "latin" files, used whole
    "inter-latin.woff2": "https://fonts.gstatic.com/s/inter/v21/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7W0Q5nw.woff2",
    "anton-sc-latin.woff2": "https://fonts.gstatic.com/s/antonsc/v1/4UaBrEBBsgltGn71syLhx6jj4JN0.woff2",
    "geist-mono-latin.woff2": "https://fonts.gstatic.com/s/geistmono/v6/or3nQ6H-1_WfwkMZI_qYFrcdmhHkjko.woff2",
    # pixel fonts of the hero countdown, both under the SIL Open Font License 1.1:
    # Press Start 2P is the font of the poster's own lettering; Neo둥근모 is a Korean pixel font
    "PressStart2P-Regular.ttf": GF + "pressstart2p/PressStart2P-Regular.ttf",
    "neodgm.ttf": "https://github.com/neodgm/neodgm/releases/download/v1.601/neodgm.ttf",
}

def source(name):
    CACHE.mkdir(parents=True, exist_ok=True)
    p = CACHE / name
    if not p.exists() or p.stat().st_size < 5000:
        print("  downloading", name)
        req = urllib.request.Request(SOURCES[name], headers={"User-Agent": "Mozilla/5.0"})
        p.write_bytes(urllib.request.urlopen(req).read())
    return p

# every character used on the site, plus basic Latin, digits and common punctuation
text = "".join((ROOT / f).read_text(encoding="utf-8") for f in ("index.html", "js/main.js", "css/style.css"))
chars = set(text) | {chr(c) for c in range(0x20, 0x7F)} | set("·•…–—×°↗↑↓←→+−©®™‘’“”₩※○●□■△▲▽▼◇◆☆★♥♡~")
chars = {c for c in chars if c.isprintable()}
hangul = sorted(c for c in chars if "가" <= c <= "힣")
print(f"{len(chars)} characters, {len(hangul)} of them Hangul")

# the hero countdown's own characters: its two pixel fonts hold these and nothing else
html = (ROOT / "index.html").read_text(encoding="utf-8")
countdown = re.search(r'<div class="hero__countdown".*?</div>\s*<script>', html, re.S).group(0)
countdown = set(re.sub(r"<[^>]+>", "", countdown)) | set("0123456789.:-/ ")
countdown = {c for c in countdown if c.isprintable()}

def build(src, dest, keep_latin=True, wght=None, only=None, rename=None):
    """only: keep just these characters. rename: the family name to give the file; both pixel
    fonts reserve their names, so a cut-down copy has to carry another one, and it keeps its
    copyright and licence notes."""
    font = TTFont(source(src))
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = [0, 1, 2, 4, 6, 13, 14] if rename else [1, 2, 4, 6]
    opts.notdef_outline = True
    opts.hinting = False
    opts.desubroutinize = True
    s = subset.Subsetter(opts)
    wanted = only or (chars if keep_latin else {c for c in chars if ord(c) > 0x2000 or c in " .,!?"})
    s.populate(unicodes=[ord(c) for c in wanted])
    s.subset(font)
    if rename:
        for rec in font["name"].names:
            if rec.nameID in (1, 4): rec.string = rename
            elif rec.nameID == 6: rec.string = rename.replace(" ", "")
    if wght and "fvar" in font:                       # keep only the weights in use
        buf = io.BytesIO(); font.flavor = None; font.save(buf); buf.seek(0)
        font = instancer.instantiateVariableFont(TTFont(buf), {"wght": wght})
    OUT.mkdir(parents=True, exist_ok=True)
    font.flavor = "woff2"
    font.save(OUT / dest)
    print(f"  {dest:34} {(OUT / dest).stat().st_size / 1024:6.1f} KB")

build("PretendardVariable.woff2", "pretendard-site.woff2", wght=(400, 800))
build("BlackHanSans-Regular.ttf", "black-han-sans-site.woff2")
build("NanumGothicCoding-Regular.ttf", "nanum-gothic-coding-400-site.woff2")
build("NanumGothicCoding-Bold.ttf", "nanum-gothic-coding-700-site.woff2")
build("PressStart2P-Regular.ttf", "pixel-digits-site.woff2", only={c for c in countdown if ord(c) < 0x80}, rename="Pixel Digits Site")
build("neodgm.ttf", "pixel-hangul-site.woff2", only=countdown, rename="Pixel Hangul Site")   # the date's digits too
for name in ("inter-latin.woff2", "anton-sc-latin.woff2", "geist-mono-latin.woff2"):
    (OUT / name).write_bytes(source(name).read_bytes())
    print(f"  {name:34} {(OUT / name).stat().st_size / 1024:6.1f} KB  (as is)")
total = sum(p.stat().st_size for p in OUT.glob("*.woff2"))
print(f"total {total / 1024:.0f} KB in {len(list(OUT.glob('*.woff2')))} files")
