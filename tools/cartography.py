"""North-up RGB course preview. Styles are simplified for older ISOM maps."""
from math import cos, sin, hypot, pi, atan2, radians
from PIL import Image, ImageDraw, ImageFont

INK, EARTH, BLUE, GREEN = '#181e1c', '#b56837', '#0097dc', '#00954d'
COURSE = '#bb0076'
FILLS = {211:'#f9dc89', 212:'#c7c7c7', 301:BLUE, 302:BLUE,
         401:'#ffca41', 402:'#ffd467', 403:'#ffe998', 404:'#fff1bb',
         405:'#ffffff', 406:'#b6e698', 407:'#cdecb1', 408:'#71ce74',
         409:'#9bd589', 410:'#22aa51', 411:'#79ca6d', 412:'#dfdc6b',
         415:'#fff1a7', 526:INK, 527:'#b4b150', 528:'#c0bf70', 529:'#f4d0a6'}
# (colour, width, optional dash lengths) in units relative to long page edge.
LINES = {101:(EARTH,1.65), 102:(EARTH,3), 103:(EARTH,1.55,11,3.8),
         106:(EARTH,2.4), 109:(EARTH,3), 110:(EARTH,2,2,3),
         201:(INK,5), 203:(INK,2.9), 301:(INK,1.4), 305:(BLUE,3),
         306:(BLUE,2), 307:(BLUE,1.8,11,4), 308:(BLUE,2,4,4),
         309:(INK,1.5), 416:(INK,2.6,1.5,4.5),
         501:(INK,9), 502:(INK,8), 503:(INK,7), 504:(INK,6),
         505:(INK,3.5,17,4.5), 506:(INK,2.6,14,4),
         507:(INK,2,10,4), 508:(INK,2,6,6), 509:(INK,1.7,18,4),
         516:(INK,1.6), 517:(INK,2.4), 519:(INK,2), 520:(INK,2,16,5),
         522:(INK,1.8), 523:(INK,1.8,14,5), 524:(INK,2.5), 530:(INK,2,4,3)}


def dashed(draw, points, color, width, dash, gap):
    """Continue the same dash sequence across vertices, including flattened curves."""
    on, left = True, dash
    for (x,y), (u,v) in zip(points, points[1:]):
        length = hypot(u-x, v-y)
        t = 0
        while t < length:
            step = min(left, length-t)
            if on:
                start, end = t/length, (t+step)/length
                draw.line((x+(u-x)*start, y+(v-y)*start, x+(u-x)*end, y+(v-y)*end),
                          fill=color, width=width)
            t += step
            left -= step
            if left < 1e-7:
                on = not on
                left = dash if on else gap


def render(world, size=2048):
    """Render the full local x,z extent, with positive z at the top."""
    w, h = world['width'], world['height']
    if min(w,h,size) <= 0:
        raise ValueError('Map dimensions and output size must be positive')
    px = size/max(w,h)
    out = max(1,round(w*px)), max(1,round(h*px))
    W,H = 2*out[0], 2*out[1]
    img = Image.new('RGB',(W,H),'white')
    d = ImageDraw.Draw(img)
    # Small training maps have fewer features and need heavier symbols on screen.
    s = size/1024 * min(1.8, max(1, (1800/max(w,h))**0.43))

    def pen(n):
        return max(1,round(n*s))

    def xy(p):
        return (W-1)*p['x']/w, (H-1)*(1-p['z']/h)

    def path(points, color, width, *pattern):
        if pattern:
            dashed(d, points, color, pen(width), pattern[0]*s, pattern[1]*s)
        else:
            d.line(points, fill=color, width=pen(width), joint='curve')

    def fill(feature, points, code):
        color = FILLS.get(code)
        marsh = code in (309,310,311)
        if not (color or marsh):
            return
        if not feature.get('holes') and not marsh:
            d.polygon(points, fill=color)
            return
        xs, ys = zip(*points)
        x0, y0 = int(min(xs)), int(min(ys))
        mask = Image.new('L',(int(max(xs))-x0+1, int(max(ys))-y0+1))
        cutter = ImageDraw.Draw(mask)
        cutter.polygon([(x-x0,y-y0) for x,y in points], fill=255)
        for hole in feature.get('holes',[]):
            ring = [xy(p) for p in hole['points']]
            if len(ring) >= 3:
                cutter.polygon([(x-x0,y-y0) for x,y in ring],fill=0)
        if marsh:
            stride = pen(5)
            for y in range((-y0)%stride, mask.height, stride):
                cutter.line((0,y,mask.width,y), fill=0, width=pen(2.5 if code==309 else 3.25))
            color = BLUE
        img.paste(color,(x0,y0,x0+mask.width,y0+mask.height),mask)

    def point(code, x, y, angle):
        def offset(a,b):
            return x+s*(a*cos(angle)-b*sin(angle)), y-s*(a*sin(angle)+b*cos(angle))
        if code in (112,113,206,207):
            r = s*{112:3,113:3.5,206:3.2,207:4.7}[code]
            d.ellipse((x-r,y-r,x+r,y+r),fill=EARTH if code<200 else INK)
        elif code==104:
            path([offset(0,0),offset(0,-5)],EARTH,1.5)
        elif code in (115,116):
            path([offset(-4,3),offset(0,-3),offset(4,3)],EARTH,2)
        elif code in (208,209):
            d.polygon([offset(-6,-3),offset(6,-3),offset(0,6)],fill=INK)
        elif code==418:
            r = s*4
            d.ellipse((x-r,y-r,x+r,y+r),outline=GREEN,width=pen(2))
        elif code in (419,420):
            for sign in (-1,1):
                path([offset(-4,-4*sign),offset(4,4*sign)],GREEN,2)
        elif code==526:
            d.rectangle((x-4*s,y-4*s,x+4*s,y+4*s),fill=INK)

    def layer(f):
        code = f['symbol']//1000
        if f['kind']=='area':
            return 0 if code in range(401,406) else 1
        if f['kind']=='point':
            return 5
        return 2 if code<200 else 3 if code<500 else 4

    for f in sorted(world['features'],key=layer):
        if f.get('hidden') or not f['points']:
            continue
        code = f['symbol']//1000
        pts = [xy(p) for p in f['points']]
        if f['kind']=='area' and len(pts)>=3:
            fill(f,pts,code)
        elif f['kind']=='point':
            point(code,*pts[0],radians(f.get('angle',0)))
        elif f['kind']=='line' and code in LINES and len(pts)>=2:
            path(pts,*LINES[code])
            if 501<=code<=504:
                path(pts,'#ffe0b6' if code<504 else 'white',LINES[code][1]-3)

    if world.get('spawn') and world.get('controls'):
        route = [xy(world['spawn'])] + [xy(p) for p in world['controls']]
        r = 28*s
        try:
            font = ImageFont.truetype('DejaVuSans-Bold.ttf',pen(33))
        except OSError:
            font = ImageFont.load_default(size=pen(33))
        for (x,y),(u,v) in zip(route,route[1:]):
            length = hypot(u-x,v-y)
            if length > r*2:
                k = r/length
                path([(x+(u-x)*k,y+(v-y)*k),(u-(u-x)*k,v-(v-y)*k)],COURSE,3.8)
        x,y = route[0]
        a = atan2(route[1][1]-y,route[1][0]-x)
        path([(x+r*cos(a+i*2*pi/3), y+r*sin(a+i*2*pi/3)) for i in range(4)],COURSE,4.6)
        for i,(x,y) in enumerate(route[1:],1):
            finish = i==len(route)-1
            for radius in ([r,r*0.68] if finish else [r]):
                d.ellipse((x-radius,y-radius,x+radius,y+radius),outline=COURSE,width=pen(4.5))
            if not finish:
                # Select a free quadrant relative to both adjoining legs.
                def clearance(t):
                    a,b = x+1.85*r*cos(t), y+1.85*r*sin(t)
                    edge = min(a,W-a,b,H-b)
                    score = min(hypot(a-p,b-q) for p,q in route)
                    for p,q in (route[i-1],route[i+1]):
                        dist = max(1,hypot(p-x,q-y))
                        score -= 0.95*r*max(0,(cos(t)*(p-x)+sin(t)*(q-y))/dist)
                    return min(score,edge)
                t = max([j*pi/4 for j in range(8)],key=clearance)
                d.text((x+1.85*r*cos(t),y+1.85*r*sin(t)),str(i),font=font,anchor='mm',
                       fill=COURSE,stroke_width=pen(2),stroke_fill='white')
    return img.resize(out,Image.Resampling.LANCZOS)
