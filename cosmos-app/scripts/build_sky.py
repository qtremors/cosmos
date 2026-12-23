"""Build public/sky from the d3-celestial data package (BSD-3-Clause).

    npm pack d3-celestial@0.7.35 && tar -xzf d3-celestial-0.7.35.tgz
    python3 scripts/build_sky.py package/data

stars.bin       brightest stars first, 8 bytes each: int16 x, y, z in the renderer's axes,
                uint8 (magnitude + 2) * 25, uint8 (B-V + 0.5) * 100
milky-way.png   brightness in galactic coordinates; longitude 0 at the centre and increasing left
"""
import json
import math
import pathlib
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

STARS = 24000
OBLIQUITY = math.radians(23.4392911)
source = pathlib.Path(sys.argv[1])
output = pathlib.Path(__file__).parent.parent / 'public' / 'sky'
output.mkdir(exist_ok=True)


def equatorial(ra, dec):
    a, d = math.radians(ra), math.radians(dec)
    return np.array([math.cos(d) * math.cos(a), math.cos(d) * math.sin(a), math.sin(d)])


def features(name):
    return json.loads((source / name).read_text())['features']


stars = sorted(features('stars.8.json'), key=lambda star: star['properties']['mag'])[:STARS]
with (output / 'stars.bin').open('wb') as file:
    for star in stars:
        x, y, z = equatorial(*star['geometry']['coordinates'])
        # J2000 equatorial to ecliptic, then X = ecliptic X, Y = ecliptic north, Z = -ecliptic Y.
        ecliptic_y = y * math.cos(OBLIQUITY) + z * math.sin(OBLIQUITY)
        ecliptic_z = z * math.cos(OBLIQUITY) - y * math.sin(OBLIQUITY)
        colour = float(star['properties'].get('bv') or 0.6)
        file.write(struct.pack('<hhhBB', *(round(v * 32767) for v in (x, ecliptic_z, -ecliptic_y)),
                               min(255, max(0, round((star['properties']['mag'] + 2) * 25))),
                               min(255, max(0, round((colour + 0.5) * 100)))))

# J2000 galactic pole and centre.
pole, centre = equatorial(192.85948, 27.12825), equatorial(266.40500, -28.93617)
side = np.cross(pole, centre)
WIDTH, HEIGHT = 4096, 2048
light = np.zeros((HEIGHT, WIDTH), np.float32)
for level, weight in zip(features('mw.json'), (0.12, 0.2, 0.24, 0.22, 0.22)):
    covered = np.zeros((HEIGHT, WIDTH), bool)
    polygons = level['geometry']['coordinates']
    for ring in (ring for polygon in polygons for ring in polygon):
        points, previous = [], None
        for ra, dec in ring:
            v = equatorial(ra, dec)
            longitude = math.degrees(math.atan2(v @ side, v @ centre))
            latitude = math.degrees(math.asin(max(-1, min(1, v @ pole))))
            if previous is not None:
                longitude += 360 * round((previous - longitude) / 360)
            previous = longitude
            points.append(((0.5 - longitude / 360) * WIDTH, (0.5 - latitude / 180) * HEIGHT))
        if abs(points[0][0] - points[-1][0]) > WIDTH / 2:
            # An outline that circles the whole sky encloses everything up to the pole.
            points += [(points[-1][0], -1), (points[0][0], -1)]
        filled = np.zeros((HEIGHT, WIDTH), bool)
        for shift in range(-2, 3):
            layer = Image.new('1', (WIDTH, HEIGHT))
            ImageDraw.Draw(layer).polygon([(px + shift * WIDTH, py) for px, py in points], fill=1)
            filled |= np.array(layer)
        covered ^= filled
    # Outlines are steps between brightness levels; soften the faint ones most.
    layer = np.tile(covered.astype(np.float32) * 255, (1, 3)).astype(np.uint8)
    blur = {0.12: 60, 0.2: 26, 0.24: 14, 0.22: 9}[weight]
    light += weight * np.asarray(Image.fromarray(layer).filter(ImageFilter.GaussianBlur(blur)), np.float32)[:, WIDTH:2 * WIDTH]
image = Image.fromarray(np.clip(light, 0, 255).astype(np.uint8)).resize((1024, 512), Image.LANCZOS)
image.save(output / 'milky-way.png', optimize=True)
