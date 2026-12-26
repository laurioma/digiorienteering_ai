"""Generate shared Unity resources and a portable browser field test."""
import argparse
import base64
import io
import json
from pathlib import Path
import random

import contourpy
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]


def point(x, z):
    return {"x": round(float(x), 2), "z": round(float(z), 2)}


def grid(world, data):
    rows, cols = data.shape
    if not np.isfinite(data).all():
        raise ValueError("Fill missing ground heights before importing")
    world["elevation"] = dict(cols=cols, rows=rows, values=data.round(3).ravel().tolist())


def example():
    w = dict(name="Pine Ridge", interval=2.5, scale=5000, width=320, height=320, features=[])
    axis = np.linspace(0, 320, 129)
    x, z = np.meshgrid(axis, axis)
    y = (3 + 0.012*z + 1.1*np.sin(x/35+z/49) +
         13*np.exp(-((x-86)**2+(z-190)**2)/2450) +
         8*np.exp(-((x-247)**2+(z-90)**2)/2700) -
         5*np.exp(-((x-196)**2+(z-211)**2)/1100))
    grid(w, y)
    def feature(code, coords, kind='line'):
        w["features"].append(dict(symbol=code*1000, kind=kind,
                                  points=[point(*p) for p in coords], holes=[]))
    contours = contourpy.contour_generator(x=axis, y=axis, z=y)
    for h in np.arange(0, 20, 2.5):
        for line in contours.lines(h):
            feature(102 if h % 12.5 == 0 else 101, line)
    feature(505, [(157,0),(155,32),(155,71),(140,100),(136,125),(144,171),(141,195),(155,237),(150,270),(126,320)])
    feature(505, [(0,66),(45,73),(110,65),(155,71),(180,79),(213,127),(240,153),(283,160),(320,142)])
    feature(506, [(45,73),(55,104),(80,119),(136,125),(190,121),(213,127)])
    feature(505, [(0,214),(33,240),(76,237),(120,245),(155,237),(215,255),(254,231),(264,185),(240,153)])
    feature(506, [(80,119),(112,164),(118,200),(76,237)])
    feature(506, [(144,171),(175,183),(213,174),(240,153)])
    feature(401, [(189,139),(199,182),(229,202),(261,183),(258,147),(223,135)], 'area')
    feature(401, [(22,56),(33,93),(49,105),(70,84),(66,65)], 'area')
    feature(406, [(166,90),(190,108),(219,101),(214,50),(173,48)], 'area')
    feature(406, [(9,145),(32,187),(59,176),(65,150),(49,123)], 'area')
    for p in [(146,72),(84,145),(90,147),(67,196),(104,202),(75,229),(153,246),(218,180),(265,118),(289,253),(159,125),(164,121),(132,55),(55,79),(207,213)]:
        feature(206, [p], 'point')
    w.update(spawn=point(155,32), controls=[point(146,72),point(84,145),point(75,229),point(218,180),point(213,127)])
    return w


def populate(w):
    width, height = w['width'], w['height']
    if min(width,height)<=0:
        raise ValueError("Map needs nonzero width and height")
    trails, rocks = [], []
    k = min(3, 4095/max(width,height))
    mask = Image.new("L", (int(width*k)+1,int(height*k)+1), 100)
    draw = ImageDraw.Draw(mask)
    for f in w['features']:
        sym = f['symbol']//1000
        xy = [(p['x']*k,p['z']*k) for p in f['points']]
        if f['kind']=='line' and 504<=sym<=509:
            trails.append((xy,f['points']))
        elif f['kind']=='point' and 204<=sym<=207:
            rocks.append(f['points'][0])
        elif f['kind']=='area' and len(xy)>=3:
            density = 0 if sym in (401,402,403,404,301,302,526) else 220 if sym in (406,408,410) else 100
            draw.polygon(xy,density)
            for hole in f.get('holes',[]):
                path = [(p['x']*k,p['z']*k) for p in hole['points']]
                if len(path)>=3:
                    draw.polygon(path,100)
    for xy,_ in trails:
        if len(xy)>=2:
            draw.line(xy,0,max(1,round(5*k)))
    if 'spawn' not in w:
        # Simple test course. Users can replace these points in the JSON.
        path = max((pts for _,pts in trails), key=len, default=[])
        candidates = rocks + path
        center = point(width/2,height/2)
        def distance(a,b):
            return ((a['x']-b['x'])**2+(a['z']-b['z'])**2)**0.5
        here = min(path or candidates or [center],key=lambda p:distance(p,center))
        w.update(spawn=here,controls=[])
        for _ in range(5):
            options = [p for p in candidates if all(distance(p,q)>max(20,0.05*max(width,height)) for q in [w['spawn']]+w['controls'])]
            if not options:
                break
            here = min(options,key=lambda p:abs(distance(here,p)-max(115,0.065*max(width,height))))
            w['controls'].append(here)
        if not w['controls']:
            raise ValueError("Need distinct trail or rock landmarks to generate a course")
    for p in [w['spawn']]+w['controls']+rocks:
        x,z = p['x']*k,p['z']*k
        r = 2.5*k
        draw.ellipse([x-r,z-r,x+r,z+r],0)
    rng = random.Random(42)
    trees = []
    for _ in range(min(60000,int(width*height/22))):
        x,z = rng.random()*width,rng.random()*height
        if rng.randrange(220)<mask.getpixel((int(x*k),int(z*k))):
            trees.append(point(x,z))
    w['trees']=trees


def build():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ocd",nargs="?",type=Path)
    parser.add_argument("--out",type=Path,default=ROOT/"Assets/Resources")
    parser.add_argument("--html",type=Path)
    parser.add_argument("--heights",type=Path,help="Prealigned .npy elevation grid in metres, row 0 south")
    args = parser.parse_args()
    from cartography import render
    if args.ocd:
        from ocad import read_map
        w = read_map(args.ocd)
        w["features"] = [f for f in w["features"] if not f.get("hidden")]
        if args.heights:
            data = np.load(args.heights,allow_pickle=False)
            if data.ndim!=2 or min(data.shape)<2 or max(data.shape)>512:
                parser.error("Use a regular 2D array, 2 to 512 samples on each side")
            grid(w, data.astype(float))
        else:
            print("No aligned heights supplied. Imported terrain will be flat.")
    else:
        w = example()
    populate(w)
    data = json.dumps(w,allow_nan=False,separators=(',',':'))
    buf = io.BytesIO()
    render(w).save(buf,format="PNG")
    args.out.mkdir(exist_ok=True,parents=True)
    (args.out/'World.json').write_text(data,encoding='utf8')
    (args.out/'Map.png').write_bytes(buf.getvalue())
    if args.html:
        web = ROOT/'web'
        page = (web/'index.html').read_text(encoding="utf8")
        page = page.replace('__BUNDLE__',(web/'preview.bundle.js').read_text(encoding='utf8'))
        page = page.replace('__PNG__',base64.b64encode(buf.getvalue()).decode())
        args.html.write_text(page.replace('__WORLD__',data.replace('<',r'\u003c')),encoding="utf8")
    print(w['name'],len(w['features']),'features,',len(w['trees']),'trees,',len(w['controls']),'controls')


if __name__=="__main__":
    build()
