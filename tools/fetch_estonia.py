"""Download missing public source files for tools/estonia.py. Run from the repository root."""
import json
from pathlib import Path
import shutil
import urllib.parse
import urllib.request
import zipfile

BASE = Path(__file__).resolve().parents[1] / 'Builds'
PORTAL = 'https://geoportaal.maaruum.ee/index.php?'
WFS = 'https://gsavalik.envir.ee/geoserver/etak/wfs?'
EDGES = [24.56,24.61,24.65,24.68,24.706]
# Layers for landforms, land cover and lines. Busy ones are split so no request nears 5000 features.
DETAIL = ['102_nolv_j','103_pinnavorm_j','202_seisuveekogu_a','203_vooluveekogu_a','203_vooluveekogu_j',
          '206_truup_j','301_muu_kolvik_a','301_muu_kolvik_ka','302_ou_a','303_haritav_maa_a','304_lage_a',
          '305_puittaimestik_a','305_puittaimestik_j','305_puittaimestik_p',
          '501_tee_a','502_roobastee_j','503_siht_j']
TILED = ['501_tee_j']
DETAIL_FILES = [f'estonia/etak-{code}' for code in DETAIL]+[
    f'estonia/etak-{code}-{i}' for code in TILED for i in range(len(EDGES)-1)]
CHM = 'estonia/6383_chm_suvi_2022.tif'


def fetch(url, name):
    path = BASE / name
    if path.exists():
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + '.part')
    print('Downloading', name, flush=True)
    request = urllib.request.Request(url, headers={'User-Agent':'FieldworkOrienteering/0.1'})
    with urllib.request.urlopen(request, timeout=180) as response, temp.open('wb') as out:
        shutil.copyfileobj(response, out)
    if path.suffix == '.zip' and not zipfile.is_zipfile(temp):
        raise ValueError('Expected a ZIP archive for ' + name)
    if path.suffix == '.json':
        data = json.loads(temp.read_bytes())
        count = len(data['features'])
        if count >= 5000 or data.get('numberMatched', count) != count:
            raise ValueError('WFS result may be truncated for ' + name)
    if path.suffix == '.tif':
        with temp.open('rb') as src:
            if src.read(2) not in [b'II',b'MM']:
                raise ValueError('Expected a GeoTIFF for ' + name)
    temp.replace(path)
    return path


def archive(name, target=None):
    if target and (BASE / target).exists():
        return
    params = dict(lang_id=1,plugin_act='otsing',andmetyyp=name.split('-')[0],dl=1,f=name,page_id=833)
    path = fetch(PORTAL + urllib.parse.urlencode(params), name)
    if target:
        with zipfile.ZipFile(path) as z, z.open(name.replace('-gpkg.zip','.gpkg')) as src:
            temp = BASE / (target+'.part')
            with temp.open('wb') as out:
                shutil.copyfileobj(src,out)
            temp.replace(BASE / target)


def layer(name, layer_id, west=24.56, east=24.706):
    params=dict(service='WFS',version='1.0.0',request='GetFeature',typeName='etak:e_'+layer_id,
                outputFormat='application/json',srsName='EPSG:4326',bbox=f'{west},59.366,{east},59.400,EPSG:4326')
    fetch(WFS+urllib.parse.urlencode(params),name+'.json')


if __name__ == '__main__':
    archive('vegetatsioon-Harku_vald-0198-gpkg.zip','trees.gpkg')
    archive('vegetatsioon-Tallinn-0784-gpkg.zip','tallinn.gpkg')
    for city in ['Harku_vald','Tallinn']:
        archive('hooned_lod2-'+city+'-citygml.zip')
    for sheet,name in [(63831,'63831.tif'),(63832,'estonia/63832_dtm_1m.tif')]:
        params=dict(lang_id=1,plugin_act='otsing',kaardiruut=sheet,andmetyyp='dem_1m_geotiff',
                    dl=1,f=f'{sheet}_dtm_1m.tif',page_id=614)
        fetch(PORTAL+urllib.parse.urlencode(params),name)
    # Summer 2022 canopy heights, 4 m cells. Sheet 6383 (1:20 000) covers both DTM sheets.
    params=dict(lang_id=1,plugin_act='otsing',kaardiruut=6383,andmetyyp='chm_geotiff',
                dl=1,f=Path(CHM).name,page_id=614)
    fetch(PORTAL+urllib.parse.urlencode(params),CHM)
    tiles = list(enumerate(zip(EDGES,EDGES[1:])))
    for i,(a,b) in tiles:
        layer(f'region401part{i}','401_hoone_ka',a,b)
    for code in ['101_kivi_p','405_piire_j','402_korgrajatis_p']:
        layer('region-'+code,code)
    for code in DETAIL:
        layer('estonia/etak-'+code,code)
    for code in TILED:
        for i,(a,b) in tiles:
            layer(f'estonia/etak-{code}-{i}',code,a,b)
