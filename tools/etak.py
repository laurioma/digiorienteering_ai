"""Read the cached ETAK layers in EPSG:3301 metres."""
from functools import cache
import json

import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
from shapely import transform
from shapely.geometry import shape

from fetch_estonia import BASE, DETAIL_FILES

TO_GRID = Transformer.from_crs(4326, 3301, always_xy=True)
TO_GPS = Transformer.from_crs(3301, 4326, always_xy=True)
# Ground shaped by building work is hidden this many metres beyond the object itself.
# Embankments grow with the road, so its margin is ROAD plus half its width.
BUILDING, ROAD, RAIL, PAVED, DITCH, TRACK = 4, 1, 9, 2, 3, 2.5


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
