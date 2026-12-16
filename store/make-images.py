"""Builds Jellyfire's Appstore images from assets/image/icon.svg.

Usage, from the repo root: python3 store/make-images.py .
Needs rsvg-convert, ImageMagick (magick) and the Lato font."""
import pathlib, re, subprocess, sys

root = pathlib.Path(sys.argv[1])
icon = (root / 'assets/image/icon.svg').read_text()
inner = icon[icon.index('>', icon.index('<svg')) + 1 : icon.rindex('</svg>')]
defs = inner[inner.index('<defs>') : inner.index('</defs>') + len('</defs>')]
art = inner[inner.index('</defs>') + len('</defs>') :]
art = re.sub(r'<title>.*?</title>', '', art)
# Drop the rounded tile and its glow: the wide images draw their own background.
art = re.sub(r'\s*<!-- Tile -->\s*<rect[^>]*/>\s*<ellipse[^>]*/>', '', art, count=1)

src = root / 'store/images/src'
out = root / 'store/images'
FONT = "Lato, 'Noto Sans', 'DejaVu Sans', sans-serif"

def background(w, h, glow_cx, glow_cy, glow_r):
    return f'''<defs>
    <radialGradient id="wideBg" cx="50%" cy="40%" r="75%">
      <stop offset="0" stop-color="#3a1a4a"/><stop offset="1" stop-color="#120a1c"/>
    </radialGradient>
    <radialGradient id="wideGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#ff8a1f" stop-opacity="0.45"/><stop offset="1" stop-color="#ff8a1f" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="{w}" height="{h}" fill="url(#wideBg)"/>
  <circle cx="{glow_cx}" cy="{glow_cy}" r="{glow_r}" fill="url(#wideGlow)"/>'''

def wide(name, w, h, art_size, art_x, text_x, title_size, tagline=None):
    art_y = (h - art_size) / 2
    scale = art_size / 512
    tag = ''
    if tagline:
        tag = f'<text x="{text_x}" y="{h/2 + title_size*0.75}" font-family="{FONT}" font-size="{title_size*0.32:.0f}" fill="#d9c9e6">{tagline}</text>'
    title_y = h / 2 + (title_size * 0.12 if tagline else title_size * 0.35)
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">
  <title>Jellyfire</title>
  {background(w, h, art_x + art_size/2, h/2, art_size*0.75)}
  {defs}
  <g transform="translate({art_x} {art_y}) scale({scale})">{art}</g>
  <text x="{text_x}" y="{title_y}" font-family="{FONT}" font-weight="900" font-size="{title_size}" fill="#ffffff">Jellyfire</text>
  {tag}
</svg>'''
    (src / f'{name}.svg').write_text(svg)
    png = out / f'{name}.png'
    subprocess.run(['rsvg-convert', '-w', str(w), '-h', str(h), '-b', '#120a1c', str(src / f'{name}.svg'), '-o', str(png)], check=True)
    # No transparency allowed: flatten to 24-bit RGB.
    subprocess.run(['magick', str(png), '-background', '#120a1c', '-alpha', 'remove', '-alpha', 'off', f'PNG24:{png}'], check=True)

# Fire TV app icon: required, 1280 x 720, no transparency.
wide('fire-tv-icon-1280x720', 1280, 720, 560, 70, 640, 150)
# Promotional image: optional, 1024 x 500.
wide('promo-1024x500', 1024, 500, 400, 50, 470, 110, 'Your Jellyfin library, on your TV')

# Fire TV background: required, 1920 x 1080, no transparency, no text.
bg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <title>Jellyfire background</title>
  {background(1920, 1080, 1500, 760, 900)}
  {defs}
  <g opacity="0.22" transform="translate(1120 330) scale(1.45)">{art}</g>
</svg>'''
(src / 'fire-tv-background-1920x1080.svg').write_text(bg)
png = out / 'fire-tv-background-1920x1080.png'
subprocess.run(['rsvg-convert', '-w', '1920', '-h', '1080', str(src / 'fire-tv-background-1920x1080.svg'), '-o', str(png)], check=True)
subprocess.run(['magick', str(png), '-background', '#120a1c', '-alpha', 'remove', '-alpha', 'off', f'PNG24:{png}'], check=True)

# Small and large icons (transparency allowed): the app icon itself.
for size in (512, 114):
    subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size), str(root / 'assets/image/icon.svg'), '-o', str(out / f'icon-{size}x{size}.png')], check=True)
print('done')
