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
from pyproj import Transformer
from shapely.geometry import LineString, box

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'Builds'
CACHE = BASE / 'fieldwork'
TO_GRID = Transformer.from_crs(4326, 3301, always_xy=True)
TO_GPS = Transformer.from_crs(3301, 4326, always_xy=True)
FILES = ['region401part'+str(i)+'.json' for i in range(4)] + [
    'region-101_kivi_p.json', 'region-405_piire_j.json', 'region-402_korgrajatis_p.json']


def pack(obj):
    return json.dumps(obj, separators=(',', ':'), allow_nan=False).encode()


def prepare():
    CACHE.mkdir(exist_ok=True)
    for i, name in enumerate(['63831.tif', 'estonia/63832_dtm_1m.tif']):
        with Image.open(BASE / name) as im:
            if (im.size != (5000, 5000) or im.tag_v2[33922][3:5] != (530000+5000*i, 6585000)
                    or im.tag_v2[33550][:2] != (1, 1)):
                raise ValueError('Unexpected DTM grid')
            np.save(CACHE / f'dtm{i}', np.asarray(im))
    db = sqlite3.connect(CACHE / 'prepare.db')
    db.executescript('''DROP TABLE IF EXISTS objects;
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
    db.commit()
    db.close()
    (CACHE/'prepare.db').replace(CACHE/'region.db')


def readonly(path):
    return sqlite3.connect(path.as_uri()+'?mode=ro', uri=True)


def extract(lat, lon, metres, *, regional=False):
    if metres not in ((2100,) if regional else (500,1000,2000)):
        raise ValueError('Invalid area size')
    dx,dy=111320*np.cos(np.deg2rad(lat)),111320
    r=metres/2
    west,south,east,north=lon-r/dx,lat-r/dy,lon+r/dx,lat+r/dy
    if not (24.56<=west<east<=24.706 and 59.366<=south<north<=59.400):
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
    db.close()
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
