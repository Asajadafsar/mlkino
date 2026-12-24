"""Resolve client addresses only through explicitly trusted reverse proxies."""
import ipaddress
import os
from django.conf import settings

def get_client_ip(request):
    def parse(value):
        try:return ipaddress.ip_address(str(value).strip())
        except (ValueError,TypeError):return None
    peer=request.META.get('REMOTE_ADDR')
    remote=parse(peer)
    missing=getattr(settings,'MLKINO_TRUST_PROXY_HEADERS_WITHOUT_REMOTE',os.environ.get('MLKINO_TRUST_PROXY_HEADERS_WITHOUT_REMOTE')=='1')
    if remote is None:
        if str(peer or '').strip():return None
        real=parse(request.META.get('HTTP_X_REAL_IP')) if missing else None
        return str(real) if real else None
    configured=getattr(settings,'MLKINO_TRUSTED_PROXIES',os.environ.get('MLKINO_TRUSTED_PROXIES',''))
    if isinstance(configured,str):configured=configured.split(',')
    networks=[]
    for item in configured:
        try:networks.append(ipaddress.ip_network(item.strip(),strict=False))
        except ValueError:pass
    trusted=lambda ip:any(ip in network for network in networks)
    if not trusted(remote):return str(remote)
    # Nginx appends its peer. Stop at the first untrusted hop from the right;
    # anything farther left was supplied by that client and is not authoritative.
    address=remote
    for value in reversed(request.META.get('HTTP_X_FORWARDED_FOR','').split(',')):
        ip=parse(value)
        if ip is None:return str(remote)
        address=ip
        if not trusted(ip):break
    return str(address)
