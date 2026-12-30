"""Iran-wide administrative catalog and first-party map services."""
import functools
import hashlib
import json
import math
import os
import time
from tempfile import NamedTemporaryFile
from pathlib import Path
import requests
from django.conf import settings
from django.core.cache import cache
from django.http import HttpResponse
from rest_framework.permissions import IsAuthenticated
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView
from .settings_api import envelope
from .property_api import normalize

DATA=Path(__file__).parent/'data/iran'
@functools.lru_cache(maxsize=32)
def catalog(name):
    path=DATA/(name+'.json')
    fallback = {} if name == 'city-neighborhood-lookup' else []
    try:
        data = json.loads(path.read_text())
    except (OSError, ValueError):
        return fallback
    return data if isinstance(data, type(fallback)) else fallback

def choose(rows,value):
    return next((r for r in rows if normalize(r.get('name'))==normalize(value) or str(r.get('id'))==str(value)),None)

def zone_label(row):
    suffix=row['name'].rsplit(' ',1)[-1]
    return 'منطقه '+suffix.translate(str.maketrans('0123456789','۰۱۲۳۴۵۶۷۸۹')) if suffix.isdigit() else row['name']

def local_neighborhoods(city):
    from .geography_admin import override
    saved=override(city['id'])
    if saved is not None:return saved['neighborhoods']
    qom=[r for r in catalog('qom-neighborhoods') if r['city_id']==city['id']]
    return qom or [r for r in catalog('neighborhoods') if r.get('city_id')==city['id']]

def municipal_zones(city):
    from .geography_admin import override
    saved=override(city['id'])
    if saved is not None:return [{'id':'admin-zone-'+str(i),'name':name,'city_id':city['id']} for i,name in enumerate(saved['districts'])]
    local=local_neighborhoods(city)
    if any(str(r['id']).startswith('qom-user-') for r in local):return [{'id':'qom-zone-'+str(i),'name':name,'city_id':city['id']} for i,name in enumerate(dict.fromkeys(r['district'] for r in local))]
    return [{**r,'name':zone_label(r)} for r in catalog('urban-zones') if r['city_id']==city['id']]

def city_neighborhoods(city):
    rows=local_neighborhoods(city)
    from .geography_admin import override
    if override(city['id']) is not None or any(str(r['id']).startswith('qom-user-') for r in rows):return rows,True
    # The public national catalog supplements local, verified municipal mappings.
    mapping=catalog('city-neighborhood-lookup').get(str(city['id']))
    if not mapping:return rows, False
    cache_key = f'iran-public-places:{city["id"]}'
    cached = cache.get(cache_key)
    if cached is not None:
        public, available = cached
    else:
        available = True
        try:
            response = requests.get(
                f"https://api.divar.ir/v8/places/cities/{int(mapping['id'])}/districts",
                headers={'User-Agent': 'Melkino/1.0 (+https://mlkino.com)'}, timeout=(2, 3),
            )
            response.raise_for_status()
            payload = response.json()
            public = payload.get('districts') if isinstance(payload, dict) else None
            if not isinstance(public, list):
                raise ValueError('Invalid neighborhoods response')
            public = public[:3000]
            cache.set(cache_key, (public, True), timeout=7 * 86400)
        except (requests.RequestException, ValueError, KeyError, TypeError):
            public, available = [], False
            # Don't make every concurrent form request wait for an unavailable source.
            cache.set(cache_key, ([], False), timeout=60)
    seen={normalize(r['name']).replace(' ','') for r in rows}
    for item in public:
        if not isinstance(item, dict):
            continue
        name=item.get('name');key=normalize(name).replace(' ','')
        if not isinstance(name,str) or len(name)>150 or key in seen:continue
        seen.add(key);location=item.get('default_location')
        if not isinstance(location, dict):
            location = {}
        rows.append({'id':'public-'+str(item.get('id')),'name':name,'city_id':city['id'],'district':'','latitude':location.get('latitude'),'longitude':location.get('longitude'),'source':'Divar public places API'})
    return rows,available

class GeoThrottle(UserRateThrottle):
    scope='geocoding'
    rate='30/min'
class TileThrottle(UserRateThrottle):
    scope='map-tiles'
    rate='600/min'

@functools.lru_cache(maxsize=3000)
def county_name(province,city):
    p=choose(catalog('provinces'),province)
    c=choose([r for r in catalog('cities-filtered') if p and r['province_id']==p['id']],city)
    county=choose(catalog('counties'),c['county_id']) if c else None
    return county['name'] if county else ''


class IranLocationsView(APIView):
    permission_classes=[IsAuthenticated]
    def get(self,request):
        q=request.query_params;level=q.get('level','province')
        provinces = catalog('provinces')
        province_value = q.get('province', '')
        county_value = q.get('county', '')
        province = choose(provinces, province_value) if province_value else None
        counties = [row for row in catalog('counties') if province and row['province_id'] == province['id']]
        county = choose(counties, county_value) if county_value else None
        cities = []
        if not (county_value and not county):
            if province:
                cities = [row for row in catalog('cities-filtered')
                          if row['province_id'] == province['id'] and (not county or row['county_id'] == county['id'])]
            elif not province_value and q.get('all') in ('true', '1') and level == 'city':
                cities = catalog('cities-filtered')
        city=choose(cities,q.get('city',''))
        if level=='province': rows=provinces
        elif level=='county': rows=counties
        elif level=='city': rows=[{**c,**{k:v for k,v in catalog('city-neighborhood-lookup').get(str(c['id']),{}).items() if k in ('latitude','longitude')}} for c in cities]
        elif level=='district': rows=municipal_zones(city) if city else []
        elif level=='section': rows=[r for r in catalog('districts') if county and r['county_id']==county['id']]
        elif level=='rural': rows=[r for r in catalog('rurals') if county and r['county_id']==county['id']]
        elif level=='neighborhood':
            selected=q.getlist('district') or q.get('districts','').split('|')
            selected={normalize(x) for x in selected if x}
            selected.discard(normalize('همه مناطق'))
            all_rows,available=city_neighborhoods(city) if city else ([],True)
            rows=[r for r in all_rows if not selected or normalize(r.get('district')) in selected]
            return envelope({'results':sorted(rows,key=lambda r:normalize(r['name'])),'count':len(rows),'unassigned_count':sum(not r.get('district') for r in all_rows),'source_available':available,'source':'تقسیمات کشوری / کاتالوگ عمومی محله‌ها','complete_neighborhoods':False})
        else:return envelope(message='سطح جغرافیایی نامعتبر است.',code=400)
        return envelope({'results':sorted(rows,key=lambda r:normalize(r['name'])),'count':len(rows),'source':'تقسیمات کشوری ۱۴۰۴ / OpenStreetMap','complete_neighborhoods':False})

class GeocodeView(APIView):
    permission_classes=[IsAuthenticated]
    throttle_classes=[GeoThrottle]
    def post(self,request):
        parts=[str(request.data.get(k) or '').strip() for k in ('province','city','address')]
        if not parts[-1] or any(len(p)>1000 for p in parts):return envelope(message='نشانی را کامل و معتبر وارد کنید.',code=400)
        query='، '.join(dict.fromkeys(p for p in parts if p));key='mlkino:geocode:'+hashlib.sha256(query.encode()).hexdigest()
        result=cache.get(key)
        if result:return envelope(result)
        try:
            response=requests.get(getattr(settings,'MLKINO_GEOCODER_URL','https://photon.komoot.io/api/'),params={'q':query,'limit':3,'bbox':'44,25,63.5,40'},headers={'User-Agent':'Melkino/1.0 (+https://panel.mlkino.com)'},timeout=12)
            response.raise_for_status();features=response.json().get('features',[])
            valid=[f for f in features if 44<=f['geometry']['coordinates'][0]<=63.5 and 25<=f['geometry']['coordinates'][1]<=40]
            if not valid:return envelope(message='نشانی دقیق روی نقشه پیدا نشد؛ نقطهٔ موردنظر را با لمس نقشه مشخص کنید.',code=404)
            feature=valid[0];lon,lat=feature['geometry']['coordinates'];properties=feature.get('properties',{})
            exact=bool(properties.get('housenumber'))
            result={'latitude':lat,'longitude':lon,'accuracy':'building' if exact else 'approximate','label':properties.get('name',query),'source':'OpenStreetMap / Photon','needs_confirmation':not exact}
            cache.set(key,result,86400*7);return envelope(result)
        except (requests.RequestException,ValueError,KeyError,TypeError):return envelope(message='مکان‌یابی خودکار در دسترس نیست؛ نقطهٔ موردنظر را با لمس نقشه انتخاب کنید.',code=503)

class MapTileView(APIView):
    permission_classes=[IsAuthenticated]
    throttle_classes=[TileThrottle]
    def get(self,request,z,x,y):
        if not 4<=z<=19 or not 0<=x<2**z or not 0<=y<2**z:return HttpResponse(status=404)
        west=x/2**z*360-180;east=(x+1)/2**z*360-180
        north=math.degrees(math.atan(math.sinh(math.pi*(1-2*y/2**z))))
        south=math.degrees(math.atan(math.sinh(math.pi*(1-2*(y+1)/2**z))))
        if east<40 or west>68 or north<22 or south>43:return HttpResponse(status=404)
        folder=Path(getattr(settings,'MLKINO_TILE_CACHE_DIR',Path(settings.MEDIA_ROOT).parent / 'map-tiles'))
        path=folder/str(z)/str(x)/(str(y)+'.png')
        cached = None
        try:
            if path.stat().st_size <= 1024 * 1024:
                cached = path.read_bytes()
                if not cached.startswith(b'\x89PNG'):
                    cached = None
                if cached and time.time() - path.stat().st_mtime < 7 * 86400:
                    return self.tile_response(cached)
        except OSError:
            pass

        url = getattr(settings, 'MLKINO_MAP_TILE_URL', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png')
        try:
            upstream = requests.get(url.format(z=z, x=x, y=y), headers={
                'User-Agent': 'MLKino/1.0 (+https://mlkino.com/)',
                'Referer': 'https://mlkino.com/',
            }, timeout=(3, 5))
            upstream.raise_for_status()
            content = upstream.content
            if not content.startswith(b'\x89PNG') or len(content) > 1024 * 1024:
                return self.tile_response(cached, stale=True) if cached else HttpResponse(status=502)
        except requests.RequestException:
            return self.tile_response(cached, stale=True) if cached else HttpResponse(status=503)

        temporary = None
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            with NamedTemporaryFile(dir=path.parent, delete=False) as handle:
                temporary = Path(handle.name)
                handle.write(content)
            os.replace(temporary, path)
        except OSError:
            if temporary:
                try:
                    temporary.unlink(missing_ok=True)
                except OSError:
                    pass
        return self.tile_response(content)

    def tile_response(self, content, *, stale=False):
        response = HttpResponse(content, content_type='image/png')
        response['Cache-Control'] = 'public, max-age=300' if stale else 'public, max-age=604800'
        return response
