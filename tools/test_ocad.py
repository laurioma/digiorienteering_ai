"""Small synthetic OCAD 9 records. No third-party maps required."""
from pathlib import Path
import struct
import tempfile
import unittest

if __package__:
    from .ocad import read_map
else:
    from ocad import read_map


def _fixture():
    symbols = 48
    strings = symbols + 4 + 256*4
    objects = strings + 4 + 256*16
    data = bytearray(objects + 4 + 256*40)
    struct.pack_into("<HHH", data, 0, 0x0cad, 0, 9)
    struct.pack_into("<II", data, 8, symbols, objects)
    struct.pack_into("<I", data, 32, strings)
    scale = b"\tm10000.0\tr0\0"
    struct.pack_into("<IIi", data, strings+4, len(data), len(scale), 1039)
    data.extend(scale)
    struct.pack_into("<I", data, symbols+4, len(data))
    data.extend(struct.pack("<Ii3xB", 12, 101001, 2))

    def obj(index, symbol, kind, coords, status=1):
        size = 40 + len(coords)*8
        entry = objects + 4 + 40*index
        struct.pack_into("<IIiBxB", data, entry+16, len(data), size, symbol, kind, status)
        data.extend(struct.pack("<iBxhI28x", symbol, kind, -780, len(coords)))
        for x, z, fx, fz in coords:
            data.extend(struct.pack("<ii", x*256 + fx, z*256 + fz))

    obj(0, 104000, 1, [(-10, -20, 0, 0)])
    obj(1, 101001, 2, [(0, 0, 0, 0), (0, 100, 1, 0), (100, 100, 2, 0), (100, 0, 0, 1)])
    obj(2, 403000, 3, [(0, 0, 0, 0), (100, 0, 0, 0), (0, 100, 0, 0),
                       (10, 10, 0, 2), (10, 20, 0, 0), (20, 10, 0, 0)])
    obj(3, 104000, 1, [(200, 200, 0, 0)], status=0)
    obj(4, 901000, 4, [(300, 300, 0, 0)])
    return data


class TestOCAD(unittest.TestCase):
    def parse(self, binary):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "Test.ocd"
            path.write_bytes(binary)
            return read_map(path)

    def test_geometry(self):
        world = self.parse(_fixture())
        self.assertEqual(world["name"], "Test")
        self.assertEqual(world["scale"], 10000)
        self.assertEqual((world["width"], world["height"]), (11, 12))
        point, line, area = world["features"]
        self.assertEqual(point["points"], [{"x": 0, "z": 0}])
        self.assertEqual(point["angle"], -78)
        self.assertTrue(line["hidden"])
        self.assertEqual(line["symbol"], 101001)
        self.assertIn({"x": 6, "z": 9.5}, line["points"])
        self.assertFalse(area["hidden"])
        self.assertEqual(len(area["points"]), 3)
        self.assertEqual(area["holes"][0]["points"][0], {"x": 2, "z": 3})

    def test_invalid_inputs(self):
        binary = _fixture()
        with self.assertRaisesRegex(ValueError, "OCAD file"):
            self.parse(b"garbage")
        with self.assertRaisesRegex(ValueError, "object record"):
            self.parse(binary[:-100])
        binary[4] = 11
        with self.assertRaisesRegex(ValueError, "version 11"):
            self.parse(binary)
        binary[4] = 9
        struct.pack_into("<I", binary, 48, 48)
        with self.assertRaisesRegex(ValueError, "index block"):
            self.parse(binary)


if __name__ == "__main__":
    unittest.main()
