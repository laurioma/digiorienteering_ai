"""Check the survey tools on synthetic terrain. Needs requirements-estonia.txt; skipped without it."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np

try:
    from shapely.geometry import LineString, MultiPolygon, Point, box
    import canopy
    import estonia
    import etak
    import landforms
except ImportError as error:
    raise unittest.SkipTest(f'Survey tools need requirements-estonia.txt ({error.name})')

READY = (estonia.CACHE/'region.db').exists()


class GridTest(unittest.TestCase):
    @unittest.skipUnless(READY, 'No prepared survey cache')
    def test_two_kilometres_use_two_metre_heights(self):
        cm = np.array(estonia.extract(59.38,24.63,2000)['cm'])
        self.assertEqual(cm.size, 1001**2)
        half = np.array(estonia.extract(59.38,24.63,1000)['cm']).reshape(501,501)
        # Both grids share every second node of the smaller square.
        self.assertLessEqual(np.abs(cm.reshape(1001,1001)[250:751,250:751]-half).max(), 1)


class LandformTest(unittest.TestCase):
    def setUp(self):
        self.y, self.x = np.mgrid[.5:200, .5:200]
        # A gentle slope, so nothing depends on perfectly flat ground.
        self.z = 30+.01*self.x
        self.free = np.zeros(self.z.shape, bool)

    def mound(self, x, y, height, radius=6):
        return height*np.exp(-((self.x-x)**2+(self.y-y)**2)/(2*(radius/2)**2))

    def find(self, z, blocked=None):
        return landforms.detect(z, self.free if blocked is None else blocked, self.free)

    def test_bump_and_pit(self):
        z = self.z+self.mound(60,50,2)-self.mound(140,150,2)+self.mound(140,50,.5)
        found = {kind:(ring,value) for kind,ring,value in self.find(z)}
        self.assertEqual(set(found), {'knoll','depression'})
        for kind,x,y in [('knoll',60,-50),('depression',140,-150)]:
            ring,value = found[kind]
            self.assertTrue(ring.contains(Point(x,y)))
            self.assertLess(ring.centroid.distance(Point(x,y)), 1)
            self.assertAlmostEqual(value, 1.8, delta=.3)

    def test_road_embankment_is_ignored(self):
        z = self.z+1.6*np.clip((7-np.abs(self.y-100))/3, 0, 1)
        self.assertEqual({f[0] for f in self.find(z)}, {'bank'})
        self.assertEqual(self.find(z, np.abs(self.y-100)<7), [])

    def test_bank_has_its_lower_side_on_the_right(self):
        for sign in (1,-1):
            # Five metres of steep ground running north-south, three metres high.
            z = self.z+sign*np.clip((self.x-100)*.6, -1.5, 1.5)
            found = [f for f in self.find(z) if f[0]=='steep' and f[1].length>90]
            self.assertEqual(len(found), 1)
            _,line,value = found[0]
            self.assertAlmostEqual(value, 3, delta=.5)
            a,b = line.coords[0],line.coords[-1]
            # Walking south keeps the west on the right.
            self.assertGreater(sign*(a[1]-b[1]), 90)
            self.assertAlmostEqual(line.centroid.x, 100+2.5*sign, delta=2)

    def test_wide_hillside_is_not_a_bank(self):
        self.assertEqual(self.find(self.z+np.clip((self.x-100)*.6, -15, 15)), [])

    def test_gully_but_not_a_worn_path(self):
        z = self.z+.1*self.y-2*np.exp(-((self.x-100)/2.5)**2)*(np.abs(self.y-100)<50)
        found = [f for f in self.find(z) if f[0]=='gully']
        self.assertEqual(len(found), 1)
        self.assertGreater(found[0][1].length, 80)
        self.assertLess(max(abs(x-100) for x,_ in found[0][1].coords), 3)
        tracks = np.abs(self.x-100)<3
        self.assertNotIn('gully', [f[0] for f in landforms.detect(z, self.free, tracks)])

    def test_clip(self):
        outer = [(-50,10),(50,10),(50,90),(-50,90),(-50,10)]
        crossing,inside,outside = ([(a,b),(a+20,b),(a+20,b+20),(a,b+20),(a,b)] for a,b in [(-10,20),(20,60),(-40,60)])
        pieces = list(estonia.clip(True,[outer,crossing,inside,outside],100))
        self.assertEqual(len(pieces), 1)
        self.assertEqual(len(pieces[0]), 2)
        shape = estonia.Polygon(pieces[0][0],pieces[0][1:])
        self.assertAlmostEqual(shape.area, 50*80-10*20-20*20)
        self.assertTrue(all(ring[0]==ring[-1] for ring in pieces[0]))
        self.assertGreaterEqual(shape.bounds[0], 0)
        self.assertEqual(list(estonia.clip(True,[[(-9,0),(.01,0),(.01,9),(-9,0)]],100)), [])
        # Direction carries the lower side, so clipping must keep it.
        for line in ([(-20,50),(50,60),(120,50)], [(120,50),(50,60),(-20,50)]):
            points = list(estonia.clip(False,[line],100))[0][0]
            self.assertEqual(points[0][0]<points[-1][0], line[0][0]<line[-1][0])


class LayerTest(unittest.TestCase):
    def test_nested_parts(self):
        group = estonia.unary_union([box(0,0,1,1),box(2,0,3,1)])
        self.assertIsInstance(group, MultiPolygon)
        self.assertEqual(len(list(etak.parts(group,'Polygon'))), 2)
        self.assertEqual(list(etak.parts(group,'LineString')), [])

    def test_slope_and_wall_heights(self):
        line = LineString([(0,0),(0,40)])
        bank = lambda x,y: 2. if x<-1 else 0.
        for item in (line,line.reverse()):
            turned,drop = etak.slope_height(item,bank)
            self.assertEqual((turned.coords[-1],drop), ((0,40),2))
        # The ground on the left is 1 m higher, so the wall rises 1.5 m above it.
        wall = lambda x,y: 2.5 if abs(x)<2 else 1. if x<0 else 0.
        self.assertEqual(etak.wall_height(line,wall), 1.5)
        self.assertIsNone(etak.wall_height(line,lambda x,y: 5.))


class CanopyTest(unittest.TestCase):
    def test_cells(self):
        with TemporaryDirectory(dir=Path(__file__).parent) as name:
            self.assertIsNone(canopy.sample(name,8,None))
            grid = np.zeros((10,10), np.uint8)
            grid[8,1], grid[7,2] = 5, 9
            np.save(Path(name)/'canopy.npy', grid)
            # The square's south-west corner is the corner of row 8, column 1.
            corner = canopy.WEST+4, canopy.NORTH-36
            result = canopy.sample(name,6,lambda x,y: (corner[0]+x,corner[1]+y))
            self.assertEqual(result, dict(cell=4, cols=2, rows=2, values=[5,0,0,9]))
