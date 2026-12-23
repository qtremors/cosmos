"""Shrink the 3D models and Alien X's star map. Needs numpy and Pillow with WebP.

    python scripts/optimize_assets.py            repack every file that is not packed yet
    python scripts/optimize_assets.py --check    only report sizes, and fail if a file still needs packing

Models keep every triangle. Positions and texture coordinates become 16-bit numbers (KHR_mesh_quantization),
indices use 16 bits where they fit, and PNG pictures become WebP (EXT_texture_webp). Three.js reads both
extensions without a separate decoder. Each new file is read back and compared before it replaces the old one.
"""
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

PUBLIC = Path(__file__).resolve().parent.parent / 'public'
MODELS = PUBLIC / 'models'
STARS_SOURCE, STARS = PUBLIC / 'textures/alienx.png', PUBLIC / 'textures/alienx.webp'
QUALITY = 88
QUANTIZED, WEBP = 'KHR_mesh_quantization', 'EXT_texture_webp'
FLOAT, UINT32, UINT16, INT16 = 5126, 5125, 5123, 5122
TYPES = {FLOAT: '<f4', UINT32: '<u4', UINT16: '<u2', INT16: '<i2', 5121: 'u1'}
SIZES = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}


def read(data: bytes) -> tuple[dict, bytes]:
    magic, version, total = struct.unpack_from('<4sII', data)
    if magic != b'glTF' or version != 2 or total != len(data):
        raise ValueError('not a glTF 2 binary')
    length = struct.unpack_from('<I', data, 12)[0]
    return json.loads(data[20:20 + length]), data[20 + length + 8:]


def write(document: dict, blob: bytes) -> bytes:
    text = json.dumps(document, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    blob += b'\0' * (-len(blob) % 4)
    chunks = struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(blob), b'BIN\0') + blob
    return struct.pack('<4sII', b'glTF', 2, 12 + len(chunks)) + chunks


def view_bytes(document: dict, blob: bytes, index: int) -> bytes:
    view = document['bufferViews'][index]
    start = view.get('byteOffset', 0)
    return blob[start:start + view['byteLength']]


def values(document: dict, blob: bytes, index: int) -> np.ndarray:
    accessor = document['accessors'][index]
    view = document['bufferViews'][accessor['bufferView']]
    kind = np.dtype(TYPES[accessor['componentType']])
    width, count = SIZES[accessor['type']], accessor['count']
    stride = view.get('byteStride', kind.itemsize * width)
    start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
    rows = np.ndarray((count, width), kind, blob, start, (stride, kind.itemsize)).copy()
    if accessor.get('normalized'):
        return rows / np.iinfo(kind).max
    return rows


class Packer:
    """Collects buffer views, each starting on a 4-byte boundary."""

    def __init__(self) -> None:
        self.blob, self.views, self.accessors = bytearray(), [], []

    def view(self, data: bytes, **extra) -> int:
        self.blob += b'\0' * (-len(self.blob) % 4)
        self.views.append({'buffer': 0, 'byteOffset': len(self.blob), 'byteLength': len(data), **extra})
        self.blob += data
        return len(self.views) - 1

    def accessor(self, view: int, kind: int, shape: str, count: int, **extra) -> int:
        self.accessors.append({'bufferView': view, 'componentType': kind, 'type': shape, 'count': count, **extra})
        return len(self.accessors) - 1


def picture(data: bytes) -> bytes:
    image = Image.open(io.BytesIO(data))
    # Fully opaque pictures do not need the fourth channel.
    if image.mode == 'RGBA' and image.getextrema()[3] == (255, 255):
        image = image.convert('RGB')
    out = io.BytesIO()
    image.save(out, 'WEBP', quality=QUALITY, method=6)
    return out.getvalue()


def pack(data: bytes) -> bytes:
    document, blob = read(data)
    packer = Packer()
    if len(document['meshes']) != 1 or len(document['meshes'][0]['primitives']) != 1:
        raise ValueError('expected one mesh with one surface')
    primitive = document['meshes'][0]['primitives'][0]
    if set(primitive['attributes']) != {'POSITION', 'TEXCOORD_0'}:
        raise ValueError(f"unexpected attributes {sorted(primitive['attributes'])}")

    position = values(document, blob, primitive['attributes']['POSITION']).astype('f8')
    low, high = position.min(0), position.max(0)
    # One scale for every axis keeps normals correct. The node carries it, so the shape stays the same size.
    centre, scale = (low + high) / 2, float((high - low).max() / 2)
    packed = np.zeros((len(position), 4), '<i2')
    packed[:, :3] = np.round((position - centre) / scale * 32767)
    view = packer.view(packed.tobytes(), byteStride=8, target=34962)
    # Bounds are given in the stored numbers, as the specification asks.
    at = packer.accessor(view, INT16, 'VEC3', len(position), normalized=True,
                         min=packed[:, :3].min(0).tolist(), max=packed[:, :3].max(0).tolist())

    where = values(document, blob, primitive['attributes']['TEXCOORD_0']).astype('f8')
    if where.min() < 0 or where.max() > 1:
        raise ValueError('texture coordinates repeat')
    where = np.round(where * 65535).astype('<u2')
    uv = packer.accessor(packer.view(where.tobytes(), byteStride=4, target=34962), UINT16, 'VEC2', len(where), normalized=True)

    index = values(document, blob, primitive['indices'])
    kind = UINT16 if index.max() < 65535 else UINT32
    indices = packer.accessor(packer.view(index.astype(TYPES[kind]).tobytes(), target=34963), kind, 'SCALAR', len(index))
    primitive.update(attributes={'POSITION': at, 'TEXCOORD_0': uv}, indices=indices)

    for image in document['images']:
        image['bufferView'] = packer.view(picture(view_bytes(document, blob, image['bufferView'])))
        image['mimeType'] = 'image/webp'
    for texture in document['textures']:
        texture.setdefault('extensions', {})[WEBP] = {'source': texture.pop('source')}

    node = next(node for node in document['nodes'] if node.get('mesh') == 0)
    if {'matrix', 'translation', 'rotation', 'scale'} & set(node):
        raise ValueError('the mesh is already transformed')
    node.update(translation=centre.tolist(), scale=[scale] * 3)
    document.update(bufferViews=packer.views, accessors=packer.accessors, buffers=[{'byteLength': len(packer.blob)}],
                    extensionsUsed=[QUANTIZED, WEBP], extensionsRequired=[QUANTIZED, WEBP])
    return write(document, bytes(packer.blob))


def placed(document: dict, blob: bytes) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    primitive = document['meshes'][0]['primitives'][0]
    node = next(node for node in document['nodes'] if node.get('mesh') == 0)
    position = values(document, blob, primitive['attributes']['POSITION']) * node.get('scale', [1] * 3) + node.get('translation', [0] * 3)
    return position, values(document, blob, primitive['attributes']['TEXCOORD_0']), values(document, blob, primitive['indices'])


def compare(old: bytes, new: bytes) -> str:
    """Refuse a file whose shape moved or whose picture changed noticeably."""
    before, after = read(old), read(new)
    (p0, uv0, i0), (p1, uv1, i1) = placed(*before), placed(*after)
    moved, slid = np.abs(p0 - p1).max() / np.ptp(p0, 0).max(), np.abs(uv0 - uv1).max()
    if not np.array_equal(i0, i1) or moved > 2e-5 or slid > 1e-5:
        raise ValueError(f'the shape changed ({moved:.1e}, {slid:.1e})')
    pictures = [np.asarray(Image.open(io.BytesIO(view_bytes(*file, file[0]['images'][0]['bufferView']))).convert('RGB'), 'f4') for file in (before, after)]
    if pictures[0].shape != pictures[1].shape:
        raise ValueError('the picture changed size')
    noise = 10 * np.log10(255 ** 2 / np.square(pictures[0] - pictures[1]).mean())
    if noise < 34:
        raise ValueError(f'the picture lost too much ({noise:.1f} dB)')
    return f'{noise:.1f} dB'


def main() -> int:
    check, waiting, before, after = '--check' in sys.argv, 0, 0, 0
    for path in sorted(MODELS.glob('*.glb')):
        data = path.read_bytes()
        before += len(data)
        if QUANTIZED in read(data)[0].get('extensionsUsed', []):
            after += len(data)
            continue
        waiting += 1
        if check:
            print(f'{path.name} is not packed')
            continue
        packed = pack(data)
        report = compare(data, packed)
        path.write_bytes(packed)
        after += len(packed)
        print(f'{path.name:22} {len(data) // 1024:5} kB -> {len(packed) // 1024:4} kB  {report}')
    if not STARS.exists() and not check:
        image = Image.open(STARS_SOURCE).convert('RGB').resize((1024, 1024), Image.LANCZOS)
        image.save(STARS, 'WEBP', quality=QUALITY, method=6)
        print(f'{STARS.name} {STARS_SOURCE.stat().st_size // 1024} kB -> {STARS.stat().st_size // 1024} kB')
    print(f'Models: {before / 1048576:.1f} MB' + ('' if check else f' -> {after / 1048576:.1f} MB'))
    return int(check and waiting > 0)


if __name__ == '__main__':
    sys.exit(main())
