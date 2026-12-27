"""Build self-contained pages. dist/ is safe to deploy, private/ is not."""
import base64, json
from pathlib import Path

ROOT = Path(__file__).parent
DATA = ROOT / "data"


def compact(value):
    return json.dumps(value, separators=(",", ":"))


def font(name, file, weight):
    encoded = base64.b64encode((DATA / file).read_bytes()).decode()
    return (f'@font-face{{font-family:"{name}";font-weight:{weight};font-display:swap;'
            f'src:url(data:font/woff2;base64,{encoded}) format("woff2")}}')


def fill(text, parts):
    for marker, value in parts.items():
        assert text.count(marker) == 1, marker
        text = text.replace(marker, value)
    return text


stars = [[round(f["geometry"]["coordinates"][0], 3), round(f["geometry"]["coordinates"][1], 3),
          f["properties"]["mag"], round(float(f["properties"]["bv"] or 0.5), 1)]
         for f in json.loads((DATA / "stars.json").read_text())["features"]]
constellations = [[f["id"], [[[round(a, 2), round(b, 2)] for a, b in line] for line in f["geometry"]["coordinates"]]]
                  for f in json.loads((DATA / "lines.json").read_text())["features"]]
parts = {
    "/*FONTS*/": font("Young Serif", "youngserif.woff2", "400") + "\n" + font("Instrument Sans", "instrumentsans.woff2", "400 700"),
    "/*ASTRO*/": (DATA / "astronomy.js").read_text().replace("</script", "<\\/script"),
    "/*ENGINE*/": fill((ROOT / "src/engine.js").read_text(), {"/*STARS*/": compact(stars), "/*CONS*/": compact(constellations)}),
}
for source, target in {"landing.html": "dist/index.html", "studio.html": "private/studio.html"}.items():
    out = ROOT / target
    out.parent.mkdir(exist_ok=True)
    out.write_text(fill((ROOT / "src" / source).read_text(), parts))
    print(target, out.stat().st_size // 1024, "KB")
