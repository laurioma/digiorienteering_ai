"""Check the OCAD export helpers with a small synthetic course."""
import unittest
from math import hypot

import numpy as np
from build import grid, point, populate
from cartography import render


class WorldTest(unittest.TestCase):
    def test_alignment(self):
        points = [point(x, 100) for x in (20, 60, 100, 140, 180)]
        world = dict(width=200, height=200, scale=5000, interval=2.5,
                     features=[dict(kind='line', symbol=505000, points=points, holes=[])])
        populate(world)
        image = render(world, 800)
        self.assertEqual(len(world['controls']), 4)
        for p in world['controls']:
            x, y = round(4*p['x']), round(800-4*p['z'])
            region = np.asarray(image.crop((x-65, y-65, x+66, y+66)), dtype=int)
            r, g, b = region[:, :, :3].transpose(2, 0, 1)
            self.assertGreater(np.count_nonzero((r > g+50) & (b > g+30)), 120)
            self.assertFalse(any(hypot(t['x']-p['x'], t['z']-p['z']) < 2 for t in world['trees']))

    def test_heights(self):
        world = {}
        grid(world, np.array([[1., 2., 3.], [4., 5., 6.]]))
        self.assertEqual(world['elevation'], dict(cols=3, rows=2, values=[1, 2, 3, 4, 5, 6]))
        with self.assertRaises(ValueError):
            grid(world, np.array([[1., np.nan], [3., 4.]]))
