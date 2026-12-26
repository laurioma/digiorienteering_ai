"""Prepare and query a local Harku–Tallinn cache. All geometry is in metres."""
import gzip
import json
from pathlib import Path
import sqlite3
import struct
import sys
import xml.etree.ElementTree as ET
import zipfile

import numpy as np
from PIL import Image
from shapely import STRtree, transform
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

import canopy
from etak import TO_GPS, TO_GRID, built, features, mapped, parts, to_grid
from landforms import along, detect, sampler

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'Builds'
CACHE = BASE / 'fieldwork'
FILES = ['region401part'+str(i)+'.json' for i in range(4)] + [
    'region-101_kivi_p.json', 'region-405_piire_j.json', 'region-402_korgrajatis_p.json']
BOUNDS = 24.56, 59.366, 24.706, 59.400
NEAR = 8               # m; a bank this close to a house, ditch or mapped slope belongs to it
YARD = 12              # m; a knoll or hollow this close to a house is landscaping
SLIVER = 2             # m2 or half as many metres; smaller clipped pieces are dropped


def pack(obj):
    return json.dumps(obj, separators=(',', ':'), allow_nan=False).encode()


def terrain():
    """Heights of the study area with a margin, and the grid position of its north-west corner."""
    sheets = [np.load(CACHE/f'dtm{i}.npy', mmap_mode='r') for i in range(2)]
    corners = to_grid(box(*BOUNDS)).bounds
    west,east = max(530000,int(corners[0])-60), min(540000,int(corners[2])+60)
    north,south = min(6585000,int(corners[3])+60), max(6580000,int(corners[1])-60)
    rows = slice(6585000-north, 6585000-south)
    return np.hstack([sheets[0][rows,west-530000:], sheets[1][rows,:east-535000]]), west, north


def survey(db):
    """Store mapped lines and areas, and the landforms found in the height model, in GPS degrees."""
    db.executescript('''CREATE TABLE shapes(id INTEGER PRIMARY KEY, west REAL, south REAL, east REAL,
        north REAL, part TEXT, kind TEXT, value REAL, rings TEXT);''')
    def add(part, kind, geometry, value=None):
        for item in parts(geometry, 'LineString' if part=='lines' else 'Polygon'):
            curves = [item] if part=='lines' else [item.exterior, *item.interiors]
            rings = [np.column_stack(TO_GPS.transform(*np.array(c.coords)[:,:2].T)).round(8).tolist() for c in curves]
            xs,ys = zip(*rings[0])
            db.execute('INSERT INTO shapes VALUES(null,?,?,?,?,?,?,?,?)',
                       (min(xs),min(ys),max(xs),max(ys),part,kind,value,pack(rings)))
    z,west,north = terrain()
    houses = [to_grid(Polygon(json.loads(row[0]))) for row in db.execute('SELECT points FROM objects WHERE code=401')]
    local = sampler(z)
    for item in mapped(lambda x,y: local(x-west,y-north)):
        add(*item)
    blocked,tracks = built(z.shape,west,north,houses)
    ditches = [g for p,g in features('203_vooluveekogu_j') if p['tyyp_tekst']=='Kraav']
    walls = [transform(g, lambda p: p-[west,north]) for _,g in features('103_pinnavorm_j')]
    slopes = [g for _,g in features('102_nolv_j')]
    slopes,ditches,homes = unary_union(slopes+ditches),unary_union(ditches),STRtree(houses)
    for kind,geometry,value in detect(z,blocked,tracks,walls):
        g = transform(geometry, lambda p: p+[west,north])
        close = [houses[i] for i in homes.query(g,'dwithin',YARD)]
        if (kind in ('knoll','depression') and close
                or kind=='steep' and along(g,unary_union([slopes,*close]),NEAR)>.4
                or kind=='bank' and along(g,ditches,NEAR)>.4):
            continue
        add('lines' if g.geom_type=='LineString' else 'landforms',kind,g,round(value,1))
    print('Shapes:', db.execute('SELECT part,kind,count(*) FROM shapes GROUP BY 1,2').fetchall())


def prepare():
    CACHE.mkdir(exist_ok=True)
    canopy.prepare(CACHE)
    for i, name in enumerate(['63831.tif', 'estonia/63832_dtm_1m.tif']):
        with Image.open(BASE / name) as im:
            if (im.size != (5000, 5000) or im.tag_v2[33922][3:5] != (530000+5000*i, 6585000)
                    or im.tag_v2[33550][:2] != (1, 1)):
                raise ValueError('Unexpected DTM grid')
            np.save(CACHE / f'dtm{i}', np.asarray(im))
    db = sqlite3.connect(CACHE / 'prepare.db')
    db.executescript('''DROP TABLE IF EXISTS objects; DROP TABLE IF EXISTS shapes;
        CREATE TABLE objects(id INTEGER PRIMARY KEY, west REAL, south REAL, east REAL, north REAL,
        code INTEGER, kind TEXT, height REAL, points TEXT, surfaces TEXT);''')
    for name in FILES:
        items = json.loads((BASE / name).read_bytes())['features']
        if len(items) >= 5000:
            raise ValueError('Incomplete WFS extract')
        for f in items:
            props, geo = f['properties'], f['geometry']
            pts = geo['coordinates']
            if geo['type']=='Polygon':
                pts = pts[0]
            elif geo['type']=='Point':
                pts = [pts]
            elif geo['type']!='LineString':
                continue
            xs,ys = zip(*(p[:2] for p in pts))
            db.execute('INSERT OR IGNORE INTO objects VALUES(?,?,?,?,?,?,?,?,?,null)',
                       (props['etak_id'], min(xs), min(ys), max(xs), max(ys), props['kood'],
                        props['tyyp_tekst'], props.get('korgus_m') or props.get('korgus'), pack(pts)))
    ids = {row[0] for row in db.execute('SELECT id FROM objects WHERE code=401')}
    for municipality in ['Harku_vald', 'Tallinn']:
        with zipfile.ZipFile(BASE / f'hooned_lod2-{municipality}-citygml.zip') as archive:
            with archive.open(archive.namelist()[0]) as src:
                for _, obj in ET.iterparse(src):
                    if not obj.tag.endswith('}cityObjectMember'):
                        continue
                    key = obj.findtext('.//{*}externalObject/{*}name')
                    if key and key.isdigit() and int(key) in ids:
                        faces=[]
                        for poly in obj.findall('.//{*}Polygon'):
                            rings=[]
                            for ring in poly.findall('.//{*}posList'):
                                # CityGML EPSG:3301 uses northing, easting, EH2000.
                                xyz = np.fromstring(ring.text, sep=' ').reshape(-1,3)
                                rings.append(xyz[:, [1,0,2]].tolist())
                            if rings:
                                faces.append(rings)
                        if faces:
                            db.execute('UPDATE objects SET surfaces=? WHERE id=?',(pack(faces),int(key)))
                    obj.clear()
    print('Buildings, detailed models:', db.execute('SELECT count(*),count(surfaces) FROM objects WHERE code=401').fetchone())
    survey(db)
    db.commit()
    db.close()
    (CACHE/'prepare.db').replace(CACHE/'region.db')


def clip(closed, rings, metres):
    """Parts of a polygon or line inside the square, as lists of rings."""
    item = Polygon(rings[0],rings[1:]) if closed else LineString(rings[0])
    if not item.is_valid and closed:
        item = item.buffer(0)
    for piece in parts(item.intersection(box(0,0,metres,metres)),'Polygon' if closed else 'LineString'):
        if (piece.area if closed else 2*piece.length)<SLIVER:
            continue
        curves = [piece.exterior,*(h for h in piece.interiors if Polygon(h).area>=SLIVER)] if closed else [piece]
        yield [np.round(c.coords,2).tolist() for c in curves]


def readonly(path):
    return sqlite3.connect(path.as_uri()+'?mode=ro', uri=True)


def extract(lat, lon, metres, *, regional=False):
    if metres not in ((2100,) if regional else (500,1000,2000)):
        raise ValueError('Invalid area size')
    dx,dy=111320*np.cos(np.deg2rad(lat)),111320
    r=metres/2
    west,south,east,north=lon-r/dx,lat-r/dy,lon+r/dx,lat+r/dy
    if not (BOUNDS[0]<=west<east<=BOUNDS[2] and BOUNDS[1]<=south<north<=BOUNDS[3]):
        return None
    # Match the studio's north-up projection exactly, including grid convergence.
    n=1051 if regional else 1001 if metres==2000 else 501
    u,v=np.meshgrid(np.linspace(west,east,n), np.linspace(south,north,n))
    e,b=TO_GRID.transform(u,v)
    xmin,xmax,ymin,ymax=e.min(),e.max(),b.min(),b.max()
    if xmin<530001 or xmax>539999 or ymin<6580001 or ymax>6584999:
        return None
    i,j=e-530000.5,6584999.5-b
    x,y=i.astype(int),j.astype(int)
    i-=x
    j-=y
    tiles=[np.load(CACHE/f'dtm{k}.npy',mmap_mode='r') for k in range(2)]
    def read(col,row):
        return np.where(col<5000,tiles[0][row,col%5000],tiles[1][row,col%5000])
    h=(1-j)*((1-i)*read(x,y)+i*read(x+1,y))+j*((1-i)*read(x,y+1)+i*read(x+1,y+1))
    if not np.isfinite(h).all() or h.min() < -20 or h.max()>200:
        raise ValueError('Invalid elevations')
    result=dict(area=[lat,lon,metres],cm=np.rint(h*100).astype(int).ravel().tolist(),
                trees=[],buildings=[],fences=[],marks=[])
    def local(a,b):
        return [round((a-west)*dx,2),round((b-south)*dy,2)]
    def grid(a,b):
        return local(*TO_GPS.transform(a,b))
    for filename in ['trees.gpkg','tallinn.gpkg']:
        db=readonly(BASE/filename)
        rows=db.execute('''SELECT Shape,puutyyp,korgus,puukroon,als_aasta FROM yksikpuud_keskpunkt
          WHERE objectid IN (SELECT id FROM rtree_yksikpuud_keskpunkt_Shape
          WHERE maxx>=? AND minx<=? AND maxy>=? AND miny<=?)''',(xmin,xmax,ymin,ymax))
        for blob,kind,height,width,year in rows:
            if blob[3]!=1 or len(blob)!=29:
                raise ValueError('Expected little-endian 2D GeoPackage point')
            a,b=grid(*struct.unpack_from('<dd',blob,13))
            if 0<=a<metres and 0<=b<metres and height and width:
                result['trees'].append([a,b,height,width,int(kind=='Okaspuu'),year])
        db.close()
    db=readonly(CACHE/'region.db')
    bounds=box(0,0,metres,metres)
    rows=db.execute('''SELECT id,code,kind,height,points,surfaces FROM objects
       WHERE east>=? AND west<=? AND north>=? AND south<=?''',(west,east,south,north))
    for key,code,kind,height,pts,faces in rows:
        points=[local(*p[:2]) for p in json.loads(pts)]
        if code==401:
            surfaces=[[[grid(a,b)+[z] for a,b,z in ring] for ring in face]
                      for face in json.loads(faces or '[]')]
            result['buildings'].append([key,kind,height,points,surfaces])
        elif code==405:
            lines=LineString(points).intersection(bounds)
            for part in getattr(lines,'geoms',[lines]):
                if part.geom_type=='LineString' and part.length>.1:
                    result['fences'].append([kind,list(part.coords)])
        else:
            result['marks'].append([kind,height,points[0]])
    result.update(landforms=[],lines=[],areas=[])
    if db.execute("SELECT 1 FROM sqlite_master WHERE name='shapes'").fetchone():
        rows=db.execute('''SELECT part,kind,value,rings FROM shapes
           WHERE east>=? AND west<=? AND north>=? AND south<=? ORDER BY id''',(west,east,south,north))
        for part,kind,value,rings in rows:
            rings=[((np.array(r)-[west,south])*[dx,dy]) for r in json.loads(rings)]
            for piece in clip(part!='lines',rings,metres):
                result[part].append([kind,piece] if part=='areas' else [kind,piece[0],value])
    db.close()
    result['canopy']=canopy.sample(CACHE,metres,lambda x,y: TO_GRID.transform(west+x/dx,south+y/dy))
    if result['canopy']:
        result['credits']=canopy.CREDIT
    return result


if __name__=='__main__':
    if sys.argv[1]=='prepare':
        prepare()
    elif sys.argv[1]=='keskus':
        data=extract(59.39038,24.67894,2100,regional=True)
        if not data:
            raise ValueError('Nõmme coverage unavailable')
        (ROOT/'web/nomme-keskus.gz').write_bytes(gzip.compress(pack(data),mtime=0))
    elif sys.argv[1]=='sample':
        data=extract(59.392584,24.690785,500)
        (ROOT/'web/nomme.gz').write_bytes(gzip.compress(pack(data),mtime=0))
    else:
        sys.stdout.buffer.write(gzip.compress(pack(extract(float(sys.argv[1]),float(sys.argv[2]),int(sys.argv[3]))),compresslevel=3,mtime=0))
