"""Prepare the production TURN relay without exposing its shared secret."""
import grp
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import socket
import stat
import subprocess
import tempfile

from provision_sms import parse

ENV = Path('/etc/mlkino/mlkino.env')
CONFIG = Path('/etc/turnserver.conf')
BACKUPS = Path('/var/backups/mlkino/.ci')
SECRET = 'MLKINO_TURN_SECRET'
URLS = 'MLKINO_TURN_URLS'
HOST = 'mlkino.com'
MANAGED = '# Managed by MLKino manual deployment'
EXTERNAL_URI = re.compile(r'turns?:(?:[a-zA-Z0-9.-]+|\[[0-9A-Fa-f:]+\])(?::[0-9]{1,5})?(?:\?transport=(?:udp|tcp))?\Z')
CREDENTIAL = re.compile(r'[A-Za-z0-9._+/=-]{24,256}\Z')
LOCAL_URLS = f'turn:{HOST}:3478?transport=udp,turn:{HOST}:3478?transport=tcp'
DENIED_PEERS = (
    '0.0.0.0-0.255.255.255', '10.0.0.0-10.255.255.255', '100.64.0.0-100.127.255.255',
    '127.0.0.0-127.255.255.255', '169.254.0.0-169.254.255.255',
    '172.16.0.0-172.31.255.255', '192.168.0.0-192.168.255.255', '224.0.0.0-255.255.255.255',
)


def command(*args, **kwargs):
    return subprocess.run(args, check=True, timeout=300, **kwargs)


def root_file(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0:
        raise ValueError(f'Expected a root-owned regular file at {path}')


def write_private(path, text, *, mode=0o600, group=0):
    descriptor, temporary = tempfile.mkstemp(prefix='.' + path.name + '.', dir=path.parent)
    try:
        with os.fdopen(descriptor, 'w') as stream:
            os.fchmod(stream.fileno(), mode)
            os.fchown(stream.fileno(), 0, group)
            stream.write(text)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    except BaseException:
        Path(temporary).unlink(missing_ok=True)
        raise


def settings_for(text):
    rows = (line.strip().partition('=') for line in text.splitlines() if not line.lstrip().startswith('#'))
    return {key.strip(): value.strip() for key, _, value in rows if key.strip()}


def public_and_local():
    replies = socket.getaddrinfo(HOST, 3478, socket.AF_INET, socket.SOCK_DGRAM)
    public = {row[4][0] for row in replies if ipaddress.IPv4Address(row[4][0]).is_global}
    route = json.loads(command('/usr/sbin/ip', '-j', '-4', 'route', 'get', '1.1.1.1', capture_output=True, text=True).stdout)
    local = route[0].get('prefsrc') if route else None
    if not local or not public:
        raise ValueError('TURN needs an IPv4 route and a public address for mlkino.com')
    ipaddress.IPv4Address(local)
    if local in public:
        return local, local
    if len(public) != 1 or ipaddress.IPv4Address(local).is_global:
        raise ValueError('The public TURN address does not match this server')
    return public.pop(), local


def render_config(secret, public, local):
    values = [
        MANAGED, 'listening-port=3478', f'listening-ip={local}', f'relay-ip={local}',
        'min-port=49160', 'max-port=49260', 'fingerprint', 'use-auth-secret',
        f'static-auth-secret={secret}', f'realm={HOST}', 'no-tls', 'no-dtls',
        'no-cli', 'no-multicast-peers', 'no-tcp-relay', 'user-quota=8',
        'total-quota=200', 'max-bps=1000000', 'bps-capacity=25000000',
        'stale-nonce=600', 'log-file=syslog', 'simple-log',
    ]
    if public != local:
        values.append(f'external-ip={public}/{local}')
    values.extend(f'denied-peer-ip={address}' for address in DENIED_PEERS)
    return '\n'.join(values) + '\n'


def existing_secret(values, public, local):
    secret = values.get('static-auth-secret', '')
    listener = values.get('listening-ip', local)
    relay = values.get('relay-ip', local)
    if (not CREDENTIAL.fullmatch(secret) or 'use-auth-secret' not in values or 'no-auth' in values
            or values.get('listening-port', '3478') != '3478' or listener != local or relay != local):
        raise ValueError('Existing coturn configuration requires review before reuse')
    if public != local and values.get('external-ip') not in (public, f'{public}/{local}'):
        raise ValueError('Existing coturn configuration requires the matching public relay address')
    return secret



def legacy_configuration(values):
    return (
        values.get('realm') == values.get('server-name') == 'api.mlkino.com'
        and values.get('listening-ip') == values.get('relay-ip') == '212.80.20.75'
        and values.get('min-port') == '49160' and values.get('max-port') == '49260'
        and 'use-auth-secret' in values and 'no-cli' in values
    )


def package_default(content):
    result = subprocess.run(['/usr/bin/dpkg-query', '-W', '-f=${Conffiles}', 'coturn'],
                            check=False, capture_output=True, text=True)
    checksum = hashlib.md5(content.encode()).hexdigest()
    return any(line.split()[:2] == [str(CONFIG), checksum] for line in result.stdout.splitlines())


def provision():
    root_file(ENV)
    before = ENV.read_text()
    configured = parse(before, (SECRET, URLS))
    if configured.get(URLS) and configured[URLS] != LOCAL_URLS:
        urls = re.split(r'[\s,]+', configured[URLS].strip())
        if not configured.get(SECRET) or not all(EXTERNAL_URI.fullmatch(url) for url in urls):
            raise ValueError('External TURN requires valid TURN addresses and a shared secret')
        print('Existing external TURN configuration retained.')
        return

    public, local = public_and_local()
    installed = Path('/usr/bin/turnserver').is_file()
    content = ''
    if CONFIG.exists() or CONFIG.is_symlink():
        root_file(CONFIG)
        content = CONFIG.read_text()

    changed = False
    values = settings_for(content)
    if content and not (content.startswith(MANAGED) or legacy_configuration(values) or package_default(content)):
        secret = existing_secret(values, public, local)
        if configured.get(SECRET) and configured[SECRET] != secret:
            raise ValueError('Application and existing coturn credentials differ')
    else:
        secret = configured.get(SECRET) or values.get('static-auth-secret') or secrets.token_urlsafe(48)
        if not CREDENTIAL.fullmatch(secret):
            raise ValueError('TURN shared secret has an invalid format')
        desired = render_config(secret, public, local)
        if desired != content:
            if content:
                write_private(BACKUPS / f'turnserver.conf-before-{secrets.token_hex(8)}', content)
            group = grp.getgrnam('turnserver').gr_gid if installed else 0
            write_private(CONFIG, desired, mode=0o640 if installed else 0o600, group=group)
            changed = True

    if not installed:
        if content and not changed and not content.startswith(MANAGED):
            raise ValueError('Install coturn for the existing reviewed configuration')
        # Keep package post-install hooks from starting the service before its configuration is readable.
        command('/usr/bin/systemctl', 'mask', '--runtime', 'coturn.service')
        try:
            command('/usr/bin/apt-get', '-qq', 'update')
            command('/usr/bin/apt-get', '-qq', '-y', '-o', 'Dpkg::Options::=--force-confold', 'install', 'coturn',
                    env={**os.environ, 'DEBIAN_FRONTEND': 'noninteractive'})
        finally:
            command('/usr/bin/systemctl', 'unmask', '--runtime', 'coturn.service')
    if CONFIG.read_text().startswith(MANAGED):
        os.chown(CONFIG, 0, grp.getgrnam('turnserver').gr_gid)
        os.chmod(CONFIG, 0o640)

    command('/usr/bin/systemctl', 'enable', '--now', 'coturn.service', stdout=subprocess.DEVNULL)
    if changed:
        command('/usr/bin/systemctl', 'restart', 'coturn.service')
    command('/usr/bin/systemctl', 'is-active', '--quiet', 'coturn.service')
    for transport in ('-u', '-t'):
        listeners = command('/usr/bin/ss', '-H', '-l', '-n', transport, 'sport', '=', ':3478',
                            capture_output=True, text=True).stdout
        if not any(f'{local}:3478' in line or '0.0.0.0:3478' in line for line in listeners.splitlines()):
            raise ValueError('The UDP and TCP TURN listeners must both be active on port 3478')

    if configured != {SECRET: secret, URLS: LOCAL_URLS}:
        write_private(BACKUPS / f'environment-before-turn-{secrets.token_hex(8)}', before)
        assignments = re.compile(r'^\s*MLKINO_TURN_(?:SECRET|URLS)\s*=')
        retained = ''.join(line for line in before.splitlines(keepends=True) if not assignments.match(line))
        write_private(ENV, retained.rstrip('\n') + f'\n{SECRET}={secret}\n{URLS}={LOCAL_URLS}\n')
    print('Authenticated TURN is active locally on port 3478.')


if __name__ == '__main__':
    try:
        if os.geteuid() != 0:
            raise ValueError('Run TURN provisioning as root')
        provision()
    except (ValueError, KeyError, OSError, subprocess.SubprocessError) as error:
        if isinstance(error, ValueError):
            raise SystemExit(str(error)) from None
        raise SystemExit('TURN provisioning did not complete. Check coturn and the production network.') from None
