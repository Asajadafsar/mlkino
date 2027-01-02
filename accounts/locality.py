from functools import lru_cache

from rest_framework import serializers


@lru_cache(maxsize=3000)
def _catalog_city(province, city):
    from panel.geography_api import catalog, choose

    parent = choose(catalog('provinces'), province)
    if not parent:
        return None, None
    return parent, choose(
        (row for row in catalog('cities-filtered') if row['province_id'] == parent['id']),
        city,
    )


def locality_districts(province, city):
    from panel.geography_api import municipal_zones

    _, row = _catalog_city(province, city)
    return municipal_zones(row) if row else []


def registration_locality(address, data):
    """Validate the selected area against the verified postal city."""
    if not {'district', 'neighborhood'}.intersection(data):
        # Clients predating locality selection still send a verified address.
        return '', ''
    from panel.geography_api import choose, local_neighborhoods, municipal_zones
    from panel.property_api import normalize

    _, city = _catalog_city(address['province'], address['city'])
    district, neighborhood = data.get('district', ''), data.get('neighborhood', '')
    if not neighborhood:
        raise serializers.ValidationError({'neighborhood': 'محله را انتخاب یا وارد کنید.'})
    zones = municipal_zones(city) if city else []
    if zones:
        selected = choose(zones, district) if district else None
        if not selected:
            raise serializers.ValidationError({'district': 'منطقه‌ای از شهر تأییدشدهٔ کد پستی انتخاب کنید.'})
        district = selected['name']
    if city and district:
        known = [row for row in local_neighborhoods(city) if normalize(row['name']) == normalize(neighborhood)]
        if known and all(row.get('district') and normalize(row['district']) != normalize(district) for row in known):
            raise serializers.ValidationError({'neighborhood': 'محله با منطقهٔ انتخاب‌شده مطابقت ندارد.'})
    return district, neighborhood


def user_location_defaults(user):
    from panel.geography_api import catalog, choose

    if not user.province or not user.city:
        return {}
    parent, city = _catalog_city(user.province, user.city)
    county = choose(catalog('counties'), city['county_id']) if city else None
    return {
        'province': parent['name'] if parent else user.province,
        'county': county['name'] if county else '',
        'city': city['name'] if city else user.city,
        'district': user.district or '',
        'neighborhood': user.neighborhood or '',
    }
