"""Canopy heights from the national 4 m model (CHM, summer 2022). The file is optional."""
from pathlib import Path

import numpy as np
from PIL import Image

from fetch_estonia import BASE, CHM

CREDIT = 'CHM 2022'
WEST, NORTH, CELL = 529968, 6590032, 4


def prepare(cache):
    """Cache whole metres; gaps in the laser data (water, roofs) become 0."""
    path = cache/'canopy.npy'
    if not (BASE/CHM).exists():
        path.unlink(missing_ok=True)
        print('No canopy model; run tools/fetch_estonia.py to add it')
        return
    with Image.open(BASE/CHM) as im:
        if im.size!=(2516,2508) or im.tag_v2[33922][3:5]!=(WEST,NORTH) or im.tag_v2[33550][:2]!=(CELL,CELL):
            raise ValueError('Unexpected canopy grid')
        np.save(path, np.rint(np.clip(np.nan_to_num(np.asarray(im)),0,60)).astype(np.uint8))


def sample(cache, metres, to_grid):
    """Nearest value at each cell centre of a square, south row first; None without the model."""
    path = Path(cache)/'canopy.npy'
    if not path.exists():
        return None
    grid = np.load(path, mmap_mode='r')
    n = -(-metres//CELL)
    x,y = np.meshgrid(*[np.arange(n)*CELL+CELL/2]*2)
    east,north = to_grid(x,y)
    values = grid[((NORTH-north)/CELL).astype(int), ((east-WEST)/CELL).astype(int)]
    return dict(cell=CELL, cols=n, rows=n, values=values.ravel().tolist())
