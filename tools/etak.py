"""Read the cached ETAK layers in EPSG:3301 metres."""
from functools import cache
import json

import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
from shapely import STRtree, transform
from shapely.geometry import shape

from fetch_estonia import BASE, DETAIL_FILES

TO_GRID = Transformer.from_crs(4326, 3301, always_xy=True)
TO_GPS = Transformer.from_crs(3301, 4326, always_xy=True)
# Ground shaped by building work is hidden this many metres beyond the object itself.
# Embankments grow with the road, so its margin is ROAD plus half its width.
BUILDING, ROAD, RAIL, PAVED, DITCH, TRACK = 4, 1, 9, 2, 3, 2.5
AREAS = {'Mets':'forest', 'Põõsastik':'rough', 'Muu lage':'open', 'Rohumaa':'open', 'Põld':'open',
         'Aianduslik maa':'open', 'Liivane ala':'sand', 'Karjäär':'sand', 'Jäätmaa':'rough',
         'Haljasala':'green', 'Kalmistu':'green', 'Eraõu':'yard', 'Tootmisõu':'yard',
         'Parkla':'parking', 'Sport':'sport', 'Spordikompleks':'sport'}
SPARSE = 10000         # m2; an open area with one scattered-tree symbol per hectare is rough
STREAM_WIDTH = {'1-2 m':1.5, '2-4 m':3, '4-6 m':5, '6-8 m':7}


def to_grid(geometry):
    return transform(geometry, lambda p: np.column_stack(TO_GRID.transform(p[:,0], p[:,1])))


def parts(geometry, kind):
    for part in getattr(geometry, 'geoms', [geometry]):
        if hasattr(part, 'geoms'):
            yield from parts(part, kind)
        elif part.geom_type==kind and not part.is_empty:
            yield part


@cache
def features(code):
    """Unique features of one layer as (properties, geometry); tiles repeat those on their borders."""
    found = {}
    for name in DETAIL_FILES:
        if '-'+code in name:
            for f in json.loads((BASE/(name+'.json')).read_bytes())['features']:
                if f['geometry']:
                    found.setdefault(f['properties']['etak_id'], (f['properties'], to_grid(shape(f['geometry']))))
    return list(found.values())


def raster(size, west, north, geometries):
    im = Image.new('1', size[::-1])
    draw = ImageDraw.Draw(im)
    for geometry in geometries:
        for part in parts(geometry, 'Polygon'):
            for ring,value in [(part.exterior,1)]+[(hole,0) for hole in part.interiors]:
                draw.polygon([(x-west,north-y) for x,y in ring.coords], fill=value)
    return np.asarray(im)


def built(size, west, north, houses):
    """Masks of a 1 m grid: ground not to search for landforms, and worn paths."""
    def margin(geometries, metres):
        return raster(size, west, north, [g.buffer(metres, quad_segs=2) for g in geometries])
    def layer(code, *kinds):
        return [g for p,g in features(code) if not kinds or p['tyyp_tekst'] in kinds]
    roads = features('501_tee_j')
    # Yards do not overlap, so their holes can be cut safely in one image.
    blocked = raster(size, west, north, layer('302_ou_a')).copy()
    for item in [margin(layer('301_muu_kolvik_ka','Karjäär','Kalmistu')+layer('304_lage_a','Liivane ala'), 0),
                 margin(layer('501_tee_a')+layer('202_seisuveekogu_a')+layer('203_vooluveekogu_a'), PAVED),
                 margin(layer('203_vooluveekogu_j'), DITCH), margin(houses, BUILDING),
                 margin(layer('502_roobastee_j'), RAIL),
                 raster(size, west, north, [g.buffer(ROAD+(p['laius'] or 0), quad_segs=2)
                                            for p,g in roads if p['tyyp_tekst']!='Rada'])]:
        blocked |= item
    return blocked, margin([g for p,g in roads if p['tyyp_tekst']=='Rada'], TRACK)


def slope_height(line, height):
    """Mapped slope line with its lower side on the right, and the median drop beside it."""
    sides = []
    for side in (1,-1):
        drops = []
        for d in np.arange(.5, line.length-1, 4):
            a,b = line.interpolate(d), line.interpolate(d+1)
            size = a.distance(b)
            nx,ny = side*(b.y-a.y)/size, side*(a.x-b.x)/size
            drops.append(height(a.x-2*nx, a.y-2*ny)-min(height(a.x+k*nx, a.y+k*ny) for k in range(0,13,2)))
        sides.append(float(np.median(drops)) if drops else 0)
    value = max(sides)
    return line if sides[0]>=sides[1] else line.reverse(), round(value,1) if value>=.5 else None


def wall_height(line, height):
    """Median height of a mapped wall above the higher of its two sides."""
    rises = []
    for d in np.arange(.5, line.length-1, 4):
        a,b = line.interpolate(d), line.interpolate(d+1)
        size = a.distance(b)
        nx,ny = (b.y-a.y)/size, (a.x-b.x)/size
        across = [height(a.x+k*nx, a.y+k*ny) for k in range(-10,11)]
        rises.append(max(across[7:14])-max(min(across[:10]),min(across[11:])))
    value = float(np.median(rises)) if rises else 0
    return round(value,1) if value>=.5 else None


def mapped(height):
    """Yield (part, kind, geometry, value) for every mapped area and line."""
    trees = STRtree([g for p,g in features('305_puittaimestik_p') if p['tyyp_tekst']=='Harvik'])
    # The overview layer comes first, so detailed areas are drawn over it.
    for code in ['301_muu_kolvik_ka','302_ou_a','301_muu_kolvik_a','303_haritav_maa_a','304_lage_a',
                 '305_puittaimestik_a','501_tee_a','202_seisuveekogu_a','203_vooluveekogu_a']:
        for props,g in features(code):
            kind = 'water' if code[0]=='2' else AREAS.get(props['tyyp_tekst'])
            if kind=='open' and len(trees.query(g,'contains'))*SPARSE>=g.area:
                kind = 'rough'
            if kind:
                yield 'areas',kind,g,None
    for props,g in features('501_tee_j'):
        path = props['tyyp_tekst']=='Rada'
        yield 'lines','path' if path else 'road',g,None if path else props['laius'] or None
    for props,g in features('203_vooluveekogu_j'):
        # Imaginary axes only join streams through lakes.
        if props['telje_tyyp_tekst']!='Mõtteline telg':
            kind = ('culvert' if props['telje_tyyp_tekst']=='Maa-alune telg'
                    else 'ditch' if props['tyyp_tekst']=='Kraav' else 'stream')
            yield 'lines',kind,g,STREAM_WIDTH.get(props['laius_tekst'])
    for code,kind in [('502_roobastee_j','rail'),('206_truup_j','culvert'),('305_puittaimestik_j','tree_row'),
                      ('503_siht_j','clearing')]:
        for _,g in features(code):
            yield 'lines',kind,g,None
    for _,g in features('102_nolv_j'):
        for line in parts(g,'LineString'):
            yield 'lines','slope',*slope_height(line,height)
    for props,g in features('103_pinnavorm_j'):
        for line in parts(g,'LineString'):
            # Defence trenches are dry, so they are small gullies rather than ditches.
            wall = props['tyyp_tekst']=='Vall'
            yield 'lines','bank' if wall else 'gully',line,wall_height(line,height) if wall else None
