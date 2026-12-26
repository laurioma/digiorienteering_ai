"""Read active OCAD 9 map geometry into local metres, +x right and +z up.

Coordinates use the map's own axes and scale. No grid rotation, projection,
terrain heights, symbol artwork, text, or framing objects are applied.
"""
from pathlib import Path
import struct


def _entries(data, head, size):
    """OCAD has linked blocks of 256 fixed-size index entries."""
    pos, = struct.unpack_from("<I", data, head)
    seen = set()
    while pos:
        end = pos + 4 + 256 * size
        if pos in seen or end > len(data):
            raise ValueError("Invalid OCAD index block")
        seen.add(pos)
        yield from range(pos + 4, end, size)
        pos, = struct.unpack_from("<I", data, pos)


def _scale(data):
    for i in _entries(data, 32, 16):
        pos, size, kind = struct.unpack_from("<IIi", data, i)
        if kind != 1039:  # scale and coordinate settings
            continue
        if pos + size > len(data):
            raise ValueError("Invalid OCAD scale record")
        for item in data[pos:pos + size].partition(b'\0')[0].split(b'\t'):
            if item.startswith(b'm'):
                scale = float(item[1:])
                if 0 < scale <= 1e9:
                    return scale
    raise ValueError("OCAD map scale is missing or invalid")


def _hidden_symbols(data):
    hidden = set()
    for i in _entries(data, 8, 4):
        pos, = struct.unpack_from("<I", data, i)
        if not pos:
            continue
        if pos + 12 > len(data):
            raise ValueError("Invalid OCAD symbol record")
        if data[pos + 11] == 2:
            hidden.add(struct.unpack_from("<i", data, pos + 4)[0])
    return hidden


def _mid(a, b):
    return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)


def _flatten(points, a, b, c, d, depth=0):
    # Subdivide until the control polygon nearly follows the straight chord.
    # This also handles loops and cusps where the chord can have zero length.
    if depth >= 12 or all(
        abs(3*b[i] - 2*a[i] - d[i]) <= 0.6 and
        abs(3*c[i] - a[i] - 2*d[i]) <= 0.6 for i in (0, 1)
    ):
        points.append(d)
        return
    ab, bc, cd = _mid(a, b), _mid(b, c), _mid(c, d)
    left, right = _mid(ab, bc), _mid(bc, cd)
    centre = _mid(left, right)
    _flatten(points, a, ab, left, centre, depth+1)
    _flatten(points, centre, right, cd, d, depth+1)


def _geometry(coords, unit, kind):
    rings = [[]]
    controls = []
    for x, y in coords:
        # The low byte contains flags, the high 24 bits signed 0.01 mm units.
        p = ((x >> 8) * unit, (y >> 8) * unit)
        if kind == 'point':
            return [[p]]  # extra coordinates may describe symbol cutouts
        if kind == 'area' and y & 2:
            if controls:
                raise ValueError("Incomplete OCAD curve before hole")
            rings.append([])
        points = rings[-1]
        flag = x & 3
        if flag:
            if not points or flag != len(controls) + 1 or flag > 2:
                raise ValueError("Invalid OCAD curve")
            controls.append(p)
        elif controls:
            if len(controls) != 2:
                raise ValueError("Incomplete OCAD curve")
            _flatten(points, points[-1], controls[0], controls[1], p)
            controls.clear()
        else:
            points.append(p)
    if controls:
        raise ValueError("Incomplete OCAD curve")
    return rings


def read_map(path):
    """Return JSON-compatible geometry relative to the southwest bounds."""
    path = Path(path)
    data = path.read_bytes()
    if len(data) < 48 or data[:2] != b'\xad\x0c':
        raise ValueError("Expected an OCAD file")
    version, = struct.unpack_from("<H", data, 4)
    if version != 9:
        raise ValueError(f"Expected OCAD 9, got version {version}")
    scale = _scale(data)
    hidden = _hidden_symbols(data)
    kinds = {1: 'point', 2: 'line', 3: 'area'}
    objects = []
    for i in _entries(data, 12, 40):
        pos, size, symbol, typ, _, status = struct.unpack_from("<IIiBBB", data, i + 16)
        if status != 1 or typ not in kinds or symbol <= 0:
            continue
        if size < 40 or pos + size > len(data):
            raise ValueError("Invalid OCAD object record")
        angle, count = struct.unpack_from("<hI", data, pos + 6)
        if 40 + 8 * count > size:
            raise ValueError("Truncated OCAD object geometry")
        coords = struct.iter_unpack("<ii", data[pos + 40:pos + 40 + 8*count])
        rings = _geometry(coords, scale / 100000, kinds[typ])
        if len(rings[0]) >= typ:
            objects.append((symbol, kinds[typ], angle / 10, rings))
    if not objects:
        raise ValueError("No supported map objects found")

    def extent(axis):
        values = [pt[axis] for _, _, _, rings in objects for ring in rings for pt in ring]
        return min(values), round(max(values) - min(values), 3)

    x0, width = extent(0)
    z0, height = extent(1)

    def convert(points):
        return [dict(x=round(x-x0, 3), z=round(z-z0, 3)) for x, z in points]

    features = [
        dict(symbol=symbol, kind=kind, angle=angle, hidden=symbol in hidden, points=convert(rings[0]),
             holes=[dict(points=convert(ring)) for ring in rings[1:] if len(ring) >= 3])
        for symbol, kind, angle, rings in objects
    ]
    return dict(name=path.stem, scale=scale, width=width, height=height, features=features)


if __name__ == "__main__":
    import argparse
    import json
    import sys

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("map", help="OCAD 9 map file")
    args = parser.parse_args()
    try:
        json.dump(read_map(args.map), sys.stdout, separators=(",", ":"))
    except (OSError, ValueError) as error:
        parser.error(str(error))
