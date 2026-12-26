"""Find small landforms in a 1 m height grid whose first row is the northern edge.

Results are in metres from the grid's north-west corner, x east and y north (so y is negative).
Limits follow what an orienteering mapper draws (ISOM asks for about 1 m of relief), measured on
smoothed heights, which are slightly lower than the real feature. When in doubt nothing is reported.
"""
from heapq import heappop, heappush
from math import ceil, cos, hypot, pi, sin

import numpy as np
from shapely import STRtree, clip_by_rect
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

SIGMA = .9             # m; hides single-return noise but keeps a 3 m wide mound
RELIEF = .75           # m; about 1 m on the ground after smoothing
MIN_AREA = 15          # m2; smaller rings are stumps, root plates and laser noise
MAX_AREA = 2000        # m2; larger hills are already clear from the contours
RING = .2              # the ring is drawn this share of the relief above the saddle or spill level
FLANK = .09            # relief / mean radius; gentler swells are not visible in the terrain
ALONE = .85            # a mound on a plain has no saddle; it needs this share of its relief in half the area
ROUND = 3.5            # length / width; longer hollows and humps are ditches, dunes and road edges
BLOCKED = .2           # share of a landform allowed under roads, buildings or yards
STEEP = .55            # about 29 degrees; loose sand cannot stay much steeper than 34
FOOT = .3              # a bank ends where the slope falls below this
LEVEL = .28            # slope allowed just above and below a bank, otherwise it is a hillside
BANK_WIDTH = 14        # m; a wider steep face is a hillside, drawn with contours
BANK_HEIGHT = 1.       # m
BANK_LENGTH = 12       # m
# A gully is a long narrow hollow; the same test on inverted heights finds earth walls.
SIDES = 4, 7           # m from the middle line to the ground that must differ on both sides
CREASE = .7            # m; where such a line may continue
CREASE_HEIGHT = 1.     # m; median over the whole line
CREASE_LENGTH = 30     # m; shorter ones are pits and knolls
CREASE_WIDTH = 9       # m; mean width
BESIDE = 12            # m; a hollow along the foot of a wall belongs to the wall
DAM = 15               # m; a hollow this close to built ground is a roadside hollow
STRIP = 500            # rows handled at once, which bounds the memory used


def smooth(z, sigma=SIGMA):
    r = ceil(3*sigma)
    k = np.exp(-.5*(np.arange(-r, r+1)/sigma)**2)
    k = (k/k.sum()).astype(np.float32)
    out = np.empty(z.shape, np.float32)
    for top in range(0, len(z), STRIP):
        rows = np.clip(np.arange(top-r, min(top+STRIP, len(z))+r), 0, len(z)-1)
        part = np.asarray(z[rows], np.float32)
        n = len(part)-2*r
        part = sum(w*part[i:i+n] for i, w in enumerate(k))
        part = np.pad(part, ((0, 0), (r, r)), 'edge')
        out[top:top+n] = sum(w*part[:, i:i+z.shape[1]] for i, w in enumerate(k))
    return out


def outline(cells, spurs=False):
    """Smooth outline around a set of (row, column) cells, with or without its thin arms."""
    rows = {}
    for r, c in cells:
        rows.setdefault(r, []).append(c)
    boxes = []
    for r, cols in rows.items():
        cols.sort()
        start = last = cols[0]
        for c in cols[1:]+[None]:
            if c != last+1 if c is not None else True:
                boxes.append(box(start, -r-1, last+1, -r))
                start = c
            last = c
    shape = unary_union(boxes).buffer(1.5)
    shape = shape.buffer(-1.4) if spurs else shape.buffer(-2.5).buffer(1)
    shape = max(getattr(shape, 'geoms', [shape]), key=lambda p: p.area)
    return Polygon(shape.exterior).simplify(.25) if shape.area else shape


def summits(z):
    """Strict-or-first local maxima, at least two cells from the edge."""
    for top in range(2, len(z)-2, STRIP):
        end = min(top+STRIP, len(z)-2)
        mid = z[top:end, 2:-2]
        ok = np.ones(mid.shape, bool)
        for dr in (-1, 0, 1):
            for dc in (-1, 0, 1):
                if dr or dc:
                    near = z[top+dr:end+dr, 2+dc:z.shape[1]-2+dc]
                    ok &= mid > near if (dr, dc) > (0, 0) else mid >= near
        for r, c in zip(*np.nonzero(ok)):
            yield int(r)+top, int(c)+2


def flood(z, r0, c0):
    """Cells around a summit above its saddle, each with the lowest level needed to reach it.

    Without a saddle in reach the result is a mound on level ground, or None for a larger hill.
    """
    reach = 70
    top, left = max(0, r0-reach), max(0, c0-reach)
    win = z[top:r0+reach+1, left:c0+reach+1].tolist()
    height, width = len(win), len(win[0])
    r, c = r0-top, c0-left
    peak = low = win[r][c]
    heap, seen, cells = [(-peak, r, c)], {(r, c)}, []
    while heap:
        h, r, c = heappop(heap)
        if -h > peak:
            return cells, low
        low = min(low, -h)
        if len(cells) == 2*MAX_AREA:
            return (cells, low) if peak-cells[MAX_AREA][0] >= ALONE*(peak-low) else None
        cells.append((low, r+top, c+left))
        if not (0 < r < height-1 and 0 < c < width-1):
            # Usually a run up a long slope; the relief is at least what was found so far.
            return cells, low
        for p in ((r-1, c), (r+1, c), (r, c-1), (r, c+1), (r-1, c-1), (r-1, c+1), (r+1, c-1), (r+1, c+1)):
            if p not in seen:
                seen.add(p)
                heappush(heap, (-win[p[0]][p[1]], *p))
    return None


def rounds(z, blocked, kind):
    found = []
    for r, c in summits(z):
        if blocked[r, c]:
            continue
        # Cheap test first: some ground within 12 m must be lower by the full relief.
        near = z[max(0, r-12):r+13:3, max(0, c-12):c+13:3]
        if z[r, c]-near.min() < RELIEF:
            continue
        result = flood(z, r, c)
        if result and z[r, c]-result[1] >= RELIEF:
            relief = float(z[r, c]-result[1])
            level = result[1]+RING*relief
            found.append((relief, [p[1:] for p in result[0] if p[0] >= level]))
    used, out = set(), []
    for relief, cells in sorted(found, key=lambda f: (-len(f[1]), f[1][0])):
        if not MIN_AREA <= len(cells) <= MAX_AREA or cells[0] in used:
            continue
        if sum(blocked[p] for p in cells) > BLOCKED*len(cells):
            continue
        ring = outline(cells)
        if ring.area < MIN_AREA*.8 or relief < FLANK*(ring.area/pi)**.5:
            continue
        a, b, c = list(ring.minimum_rotated_rectangle.exterior.coords)[:3]
        sides = sorted((hypot(a[0]-b[0], a[1]-b[1]), hypot(b[0]-c[0], b[1]-c[1])))
        if sides[1] > ROUND*sides[0] or ring.area < .45*sides[0]*sides[1]:
            continue
        used.update(cells)
        out.append((kind, ring, relief))
    return out


def groups(mask, least):
    """Connected cells of a mask, as lists. Diagonal cells touch."""
    left = set(zip(*(a.tolist() for a in np.nonzero(mask))))
    for start in sorted(left):
        if start not in left:
            continue
        left.remove(start)
        cells = [start]
        for r, c in cells:
            for p in ((r-1, c-1), (r-1, c), (r-1, c+1), (r, c-1), (r, c+1), (r+1, c-1), (r+1, c), (r+1, c+1)):
                if p in left:
                    left.remove(p)
                    cells.append(p)
        if len(cells) >= least:
            yield cells


def sampler(z):
    rows, cols = z.shape

    def height(x, y):
        c, r = min(max(x-.5, 0), cols-1.001), min(max(-y-.5, 0), rows-1.001)
        i, j = int(c), int(r)
        a, b = c-i, r-j
        return float((1-b)*((1-a)*z[j, i]+a*z[j, i+1])+b*((1-a)*z[j+1, i]+a*z[j+1, i+1]))
    return height


def bank_height(height, x, y, nx, ny):
    """Drop below a top edge whose uphill direction is nx, ny; 0 when this is not a bank."""
    top = height(x, y)
    if (height(x+5*nx, y+5*ny)-top)/5 > LEVEL:
        return 0
    last, foot = top, 0
    for step in range(1, BANK_WIDTH+1):
        h = height(x-step*nx, y-step*ny)
        if last-h < FOOT and step > 2:
            foot = step-1
            break
        last = h
    if not foot or (last-height(x-(foot+5)*nx, y-(foot+5)*ny))/5 > LEVEL:
        return 0
    # Laser smoothing rounds both edges, so measure from just outside them.
    return height(x+2*nx, y+2*ny)-height(x-(foot+2)*nx, y-(foot+2)*ny)


def banks(z, blocked):
    mask = np.zeros(z.shape, bool)
    for top in range(1, len(z)-1, STRIP):
        end = min(top+STRIP, len(z)-1)
        gy = (z[top+1:end+1, 1:-1]-z[top-1:end-1, 1:-1])/2
        gx = (z[top:end, 2:]-z[top:end, :-2])/2
        mask[top:end, 1:-1] = np.hypot(gx, gy) >= STEEP
    mask &= ~blocked
    height, out = sampler(z), []
    for cells in groups(mask, 12):
        ring = outline(cells, spurs=True).exterior
        if ring.length < BANK_LENGTH:
            continue
        # Shapely's outer rings may run either way; walk them counter-clockwise.
        coords = list(ring.coords)
        ring = LineString(coords if ring.is_ccw else coords[::-1])
        n = ceil(ring.length)
        step = ring.length/n
        pts = [ring.interpolate(i*step) for i in range(n)]
        drops = []
        for i, p in enumerate(pts):
            a, b = pts[i-3], pts[(i+3) % n]
            tx, ty = b.x-a.x, b.y-a.y
            size = hypot(tx, ty) or 1
            nx, ny = ty/size, -tx/size
            gx = height(p.x+1, p.y)-height(p.x-1, p.y)
            gy = height(p.x, p.y+1)-height(p.x, p.y-1)
            g = hypot(gx, gy) or 1
            ok = (nx*gx+ny*gy)/g > .5
            # A bank that starts under a road or yard is its embankment.
            ok = ok and not blocked[min(max(int(-p.y-3*gy/g), 0), len(z)-1), min(max(int(p.x+3*gx/g), 0), z.shape[1]-1)]
            drops.append(bank_height(height, p.x, p.y, gx/g, gy/g) if ok else 0)
        good = [d >= .7*BANK_HEIGHT for d in drops]
        if not any(good):
            continue
        # Start behind a gap so a run is never split where the ring begins, then bridge short gaps.
        start = next((i for i in range(n) if not any(good[(i+k) % n] for k in range(4))), 0)
        run, gap = [], 0
        for k in range(n+5):
            i = (start+k) % n
            if k < n and good[i]:
                run.append(i)
                gap = 0
                continue
            gap += 1
            if gap > 4 and run:
                used = np.array([drops[i] for i in run])
                line = LineString([(pts[i].x, pts[i].y) for i in run]) if len(run) > 1 else LineString()
                if line.length >= BANK_LENGTH and np.median(used) >= BANK_HEIGHT:
                    # The steep side is left of a counter-clockwise ring, so turn the line round.
                    out.append(('steep', LineString(list(line.simplify(.5).coords)[::-1]), float(np.median(used))))
                run = []
    return out


def route(cells, depth):
    """Longest bottom line through a hollow: the cheapest path between its two most distant ends."""
    cells = set(cells)

    def search(start):
        heap, cost, back = [(0, start)], {start: 0}, {}
        while heap:
            d, p = heappop(heap)
            if d > cost[p]:
                continue
            for dr in (-1, 0, 1):
                for dc in (-1, 0, 1):
                    q = p[0]+dr, p[1]+dc
                    if q in cells and q != p:
                        e = d+hypot(dr, dc)/depth[q]**2
                        if e < cost.get(q, 1e9):
                            cost[q], back[q] = e, p
                            heappush(heap, (e, q))
        return cost, back
    cost, _ = search(min(cells))
    cost, back = search(max(cost, key=lambda p: (cost[p], p)))
    p = max(cost, key=lambda p: (cost[p], p))
    line = [p]
    while p in back:
        p = back[p]
        line.append(p)
    return line


def creases(z, blocked, kind):
    pad = max(SIDES)
    mask, found = np.zeros(z.shape, bool), {}
    for top in range(pad, len(z)-pad, STRIP):
        end = min(top+STRIP, len(z)-pad)
        mid = z[top:end, pad:-pad]
        best = np.zeros(mid.shape, np.float32)
        for reach in SIDES:
            for angle in range(8):
                dr, dc = round(reach*sin(angle*pi/8)), round(reach*cos(angle*pi/8))
                a = z[top+dr:end+dr, pad+dc:z.shape[1]-pad+dc]
                b = z[top-dr:end-dr, pad-dc:z.shape[1]-pad-dc]
                np.maximum(best, np.minimum(a, b)-mid, out=best)
        ok = (best >= CREASE) & ~blocked[top:end, pad:-pad]
        mask[top:end, pad:-pad] = ok
        for r, c in zip(*np.nonzero(ok)):
            found[int(r)+top, int(c)+pad] = float(best[r, c])
    out = []
    for cells in groups(mask, CREASE_LENGTH):
        for _ in range(4):
            line = route(cells, found)
            if len(line) < CREASE_LENGTH*.7:
                break
            flat = LineString([(c+.5, -r-.5) for r, c in line]).simplify(1)
            value = float(np.median([found[p] for p in line]))
            if flat.length >= CREASE_LENGTH and len(cells)/flat.length <= CREASE_WIDTH and value >= CREASE_HEIGHT:
                out.append((kind, flat, value))
            taken = flat.buffer(6)
            keep = {p for p in cells if not taken.contains(Point(p[1]+.5, -p[0]-.5))}
            rest = np.zeros((0, 2), int)
            if len(keep) >= CREASE_LENGTH:
                rows, cols = zip(*keep)
                r0, c0 = min(rows), min(cols)
                part = np.zeros((max(rows)-r0+1, max(cols)-c0+1), bool)
                part[np.array(rows)-r0, np.array(cols)-c0] = True
                rest = max(groups(part, CREASE_LENGTH), key=len, default=[])
                cells = [(r+r0, c+c0) for r, c in rest]
            if not len(rest):
                break
    return out


def along(line, shape, distance):
    """Share of a line that runs within a distance of another geometry."""
    a, b, c, d = line.bounds
    near = clip_by_rect(shape, a-distance, b-distance, c+distance, d+distance)
    return line.intersection(near.buffer(distance)).length/line.length


def beside_built(line, blocked):
    near = []
    for d in np.arange(0, line.length, 3):
        p = line.interpolate(d)
        r, c = int(-p.y), int(p.x)
        near.append(blocked[max(0, r-DAM):r+DAM+1, max(0, c-DAM):c+DAM+1].any())
    return np.mean(near)


def detect(z, blocked, tracks, walls=()):
    """Return (kind, shapely geometry, metres).

    `blocked` hides built ground, `tracks` only gullies (worn paths are not gullies), and
    `walls` are mapped earth walls, near which nothing else is reported twice.
    """
    z = smooth(z)
    blocked = blocked.copy()
    blocked[:8] = blocked[-8:] = blocked[:, :8] = blocked[:, -8:] = True
    walls = unary_union([*walls])
    ridges = [f for f in creases(-z, blocked, 'bank') if along(f[1], walls, 8) < .4]
    walls = unary_union([walls, *(f[1] for f in ridges)])
    hollows = [f for f in creases(z, blocked | tracks, 'gully') if along(f[1], walls, BESIDE) < .4
               and beside_built(f[1], blocked) < .4]
    lines = unary_union([walls.buffer(5), *(f[1].buffer(6) for f in hollows)])
    found = [f for f in rounds(z, blocked, 'knoll')+rounds(-z, blocked, 'depression')
             if f[1].intersection(lines).area < .5*f[1].area]
    # A ring already says that its edge is steep, so repeat only the banks of large ones.
    small = [f[1].buffer(3) for f in found if f[1].area < 400]
    tree, lines = STRtree(small), lines.buffer(3)
    steep = [f for f in banks(z, blocked) if f[1].intersection(
        unary_union([lines.intersection(f[1].buffer(1)), *(small[i] for i in tree.query(f[1]))])).length < .5*f[1].length]
    return found+ridges+hollows+steep
