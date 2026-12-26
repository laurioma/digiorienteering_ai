"""Reproducibility and map-to-ground checks for the included course."""
import unittest
import numpy as np
from math import hypot
from build import example, populate
from cartography import render


class WorldTest(unittest.TestCase):
    def test_alignment(self):
        world = example()
        populate(world)
        image = render(world, 800)
        for i,p in enumerate(world["controls"]):
            x = round(800*p["x"]/world["width"])
            y = round(800*(1-p["z"]/world["height"]))
            # Check every circle, not just the map's outer bounds.
            pink = sum(1 for r,g,b in np.asarray(image.crop((x-25,y-25,x+26,y+26)),dtype=int).reshape(-1,3)
                       if r > g+50 and b > g+30)
            self.assertGreater(pink,120)
            if i<4:
                self.assertTrue(any(f['kind']=='point' and f['points'][0]==p for f in world['features']))
            else:
                self.assertGreaterEqual(sum(p in f["points"] for f in world["features"] if f["symbol"]//1000 in (505,506)),2)
            self.assertFalse(any(hypot(t['x']-p['x'], t['z']-p['z'])<2 for t in world["trees"]))

    def test_heights(self):
        w = example()
        h = w['elevation']
        self.assertEqual(len(h['values']),h['cols']*h['rows'])
        for f in w['features']:
            if f['symbol']//1000 not in (101,102):
                continue
            for p in f["points"]:
                x,z = p['x']/w['width']*(h['cols']-1),p['z']/w['height']*(h['rows']-1)
                i,j = min(int(x),h['cols']-2),min(int(z),h['rows']-2)
                k = j*h['cols']+i
                a,b = x-i,z-j
                v = h['values']
                y = v[k]*(1-max(a,b))+v[k+h['cols']+1]*min(a,b)+(v[k+1]*(a-b) if a>b else v[k+h['cols']]*(b-a))
                self.assertLess(abs(y-round(y/w['interval'])*w['interval']),.01)
