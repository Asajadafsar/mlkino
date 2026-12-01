"""Provision the SMS environment once, keeping secrets out of arguments and output."""
import ast
import getpass
import json
import os
from pathlib import Path
import re
import secrets
import shlex
import stat
import subprocess
import sys
import tempfile
import warnings
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener
from deploy import release_bytes

PATH = "/api_v1/patterns/send"
DEFAULT_SENDER = "+98100043449"
HOST = "https://transmitor.signalads.com"
ASSIGNMENT = re.compile(r"^\s*([A-Z][A-Z_0-9]*)\s*=\s*(.*)$")
PRIMARY_CREDENTIALS = ("MELIPAYAMAK_USERNAME", "MELIPAYAMAK_API_KEY")
SIGNAL_KEY = "SIGNALADS_API_KEY"
CREDENTIAL = re.compile(r"[A-Za-z0-9_.+@/-]{1,4096}")
PARAMETERS = re.compile(r"[A-Za-z_][A-Za-z0-9_]*(?:,[A-Za-z_][A-Za-z0-9_]*)*")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def parse(text, names):
    result = {}
    for line in text.splitlines():
        match = ASSIGNMENT.match(line)
        if match and match[1] in names:
            try:
                # systemd treats inline '#' as literal within a value.
                value = shlex.split(match[2], comments=False)
            except ValueError:
                raise ValueError(f"Invalid assignment for {match[1]}") from None
            if len(value) > 1:
                raise ValueError(f"Invalid assignment for {match[1]}")
            result[match[1]] = value[0] if value else ""
    return result


def pattern_variables(key):
    opener = build_opener(NoRedirect())
    page = 1
    while page <= 100:
        request = Request(HOST + "/api_v1/patterns?" + urlencode({"page": page}),
                          headers={"Authorization": f"Bearer {key}", "Accept": "application/json"})
        try:
            with opener.open(request, timeout=10) as response:
                result = json.load(response)
        except (URLError, TimeoutError, ValueError):
            raise ValueError("Could not verify SignalAds pattern 2706 with the API") from None
        if not isinstance(result, dict) or result.get("success") is not True or not isinstance(result.get("data"), list):
            raise ValueError("Unexpected SignalAds pattern-list response")
        pattern = next((item for item in result["data"] if isinstance(item, dict) and item.get("id") == 2706), None)
        if pattern:
            names = pattern.get("variables")
            if pattern.get("status") != "approved" or not isinstance(names, list) or not names:
                raise ValueError("SignalAds pattern 2706 must be approved and have OTP parameters")
            if not all(isinstance(name, str) and re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", name) for name in names):
                raise ValueError("SignalAds pattern 2706 has unsupported parameter names")
            return ",".join(names)
        meta = result.get("meta")
        if not isinstance(meta, dict) or type(meta.get("total_pages")) is not int or page >= meta["total_pages"]:
            break
        page += 1
    raise ValueError("SignalAds pattern 2706 was not found in the account")


def hidden(prompt):
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            return getpass.getpass(prompt).strip()
        except getpass.GetPassWarning:
            raise ValueError("Secure terminal input is unavailable; use injected environment variables") from None


def probe_pattern(key, sender, parameters, recipient):
    if not re.fullmatch(r"09[0-9]{9}", recipient):
        raise ValueError("Supply an explicitly authorized test mobile in 09xxxxxxxxx format")
    code = f"{secrets.randbelow(100000):05d}"
    request = Request(HOST + PATH, method="POST", data=json.dumps({
        "from": sender, "pattern_id": 2706, "number": "98" + recipient[1:],
        "parameters": {name: code for name in parameters.split(",")},
    }).encode(), headers={"Authorization": f"Bearer {key}", "Accept": "application/json",
                         "Content-Type": "application/json"})
    try:
        with build_opener(NoRedirect()).open(request, timeout=15) as response:
            result = json.load(response)
    except HTTPError as error:
        raise ValueError(f"SignalAds rejected the test request (HTTP {error.code})") from None
    except (URLError, TimeoutError, ValueError):
        raise ValueError("SignalAds did not confirm the test send") from None
    message_id = result.get("id") if isinstance(result, dict) else None
    if type(message_id) is not int or message_id <= 0 or result.get("success") is not True:
        raise ValueError("SignalAds did not return a valid acceptance ID")
    print(f"SignalAds accepted test send; ID {message_id}. Check delivery separately.")


def running_sms_credentials():
    try:
        pid = subprocess.run(
            ["/usr/bin/systemctl", "show", "--property=MainPID", "--value", "mlkino-backend.service"],
            check=True, capture_output=True, timeout=5,
        ).stdout.strip()
        if not re.fullmatch(rb"[1-9][0-9]*", pid):
            return {}
        with (Path("/proc") / pid.decode() / "environ").open("rb") as running:
            data = running.read(1_000_001)
        if len(data) > 1_000_000:
            return {}
    except (OSError, subprocess.SubprocessError):
        return {}
    credentials = {}
    for item in data.split(b"\0"):
        name, separator, value = item.partition(b"=")
        if separator and name in (b"MELIPAYAMAK_USERNAME", b"MELIPAYAMAK_API_KEY", b"SIGNALADS_API_KEY"):
            credentials[name.decode()] = value.decode(errors="replace").strip()
    return credentials


def legacy_primary_credentials(active_release):
    """Read only the literal defaults used by the retained application release."""
    try:
        source = release_bytes(active_release / "accounts/services/sms.py", limit=1_000_000)
        tree = ast.parse(source)
    except (OSError, SyntaxError, ValueError, subprocess.SubprocessError):
        return {}
    credentials = {}
    for node in tree.body:
        match node:
            case ast.Assign(
                targets=[ast.Name(id=name)],
                value=ast.Call(func=ast.Attribute(attr="strip", value=ast.Call(
                    func=ast.Attribute(value=ast.Name(id="os"), attr="getenv"),
                    args=[ast.Constant(value=variable), ast.Constant(value=literal)],
                    keywords=[],
                )), args=[], keywords=[]),
            ) if name in PRIMARY_CREDENTIALS and variable == name and isinstance(literal, str):
                credentials[name] = literal.strip()
    return credentials


def provision_fallback(before, desired, key, recipient):
    previous_key = before.get(SIGNAL_KEY, "")
    sender = desired["SIGNALADS_SENDER"]
    # A legacy rollback clears the endpoint and keeps the accepted configuration.
    verified = (
        CREDENTIAL.fullmatch(previous_key)
        and before.get("SIGNALADS_OTP_PATH") in (PATH, "")
        and before.get("SIGNALADS_OTP_PATTERN_ID") == "2706"
        and before.get("SIGNALADS_VERIFIED_SENDER") == sender
        and PARAMETERS.fullmatch(before.get("SIGNALADS_OTP_PARAMETERS", ""))
    )
    if key and not CREDENTIAL.fullmatch(key):
        raise ValueError(f"Invalid {SIGNAL_KEY}")

    if key and recipient and (not verified or key != previous_key or desired["SMS_FAILOVER_ENABLED"] == "false"):
        try:
            parameters = pattern_variables(key)
            probe_pattern(key, sender, parameters, recipient)
        except ValueError as error:
            print(f"SignalAds verification failed: {error}", file=sys.stderr)
        else:
            desired.update({SIGNAL_KEY: key, "SMS_FAILOVER_ENABLED": "true",
                            "SIGNALADS_OTP_PARAMETERS": parameters, "SIGNALADS_VERIFIED_SENDER": sender})
            return

    if verified:
        if key != previous_key:
            print("Keeping the previously verified SignalAds key.", file=sys.stderr)
        return

    desired.update({"SMS_FAILOVER_ENABLED": "false", "SIGNALADS_OTP_PARAMETERS": "",
                    "SIGNALADS_VERIFIED_SENDER": ""})
    if key:
        desired[SIGNAL_KEY] = key
    print("SignalAds is pending verification; deployment will use MeliPayamak.", file=sys.stderr)


def provision(path, backup_dir, active_release=None):
    if path.is_symlink() or backup_dir.is_symlink():
        raise ValueError("Refusing a symlinked SMS environment or backup directory")
    old = path.read_text()
    fixed = {"SIGNALADS_OTP_PATH": PATH, "SIGNALADS_OTP_PATTERN_ID": "2706"}
    defaults = {"SMS_FAILOVER_ENABLED": "true", "SMS_PRIMARY_COOLDOWN_SECONDS": "60",
                "SIGNALADS_SENDER": DEFAULT_SENDER}
    names = {*fixed, *defaults, *PRIMARY_CREDENTIALS, SIGNAL_KEY, "SIGNALADS_OTP_PARAMETERS", "SIGNALADS_VERIFIED_SENDER"}
    before = parse(old, names)
    desired = {**defaults, **{k: v for k, v in before.items() if v}, **fixed}
    primary = {name: desired.get(name) or os.environ.get(name) for name in PRIMARY_CREDENTIALS}
    signal_key = os.environ.get(SIGNAL_KEY, "").strip() or desired.get(SIGNAL_KEY, "")
    if active_release and (not all(primary.values()) or not signal_key):
        running = running_sms_credentials()
        primary = {name: value or running.get(name) for name, value in primary.items()}
        signal_key = signal_key or running.get(SIGNAL_KEY, "")
        if not all(primary.values()):
            legacy = legacy_primary_credentials(active_release)
            primary = {name: value or legacy.get(name) for name, value in primary.items()}
    for name, value in primary.items():
        desired[name] = value or hidden(f"{name}: ")
        if not CREDENTIAL.fullmatch(desired[name]):
            raise ValueError(f"Missing or invalid {name}")
    if not re.fullmatch(r"\+?[0-9]{3,20}", desired["SIGNALADS_SENDER"]):
        raise ValueError("Invalid SIGNALADS_SENDER")
    if desired["SMS_FAILOVER_ENABLED"] not in ("true", "false"):
        raise ValueError("Invalid SMS_FAILOVER_ENABLED")
    if not re.fullmatch(r"[0-9]{1,4}", desired["SMS_PRIMARY_COOLDOWN_SECONDS"]) or not 5 <= int(desired["SMS_PRIMARY_COOLDOWN_SECONDS"]) <= 3600:
        raise ValueError("Invalid SMS_PRIMARY_COOLDOWN_SECONDS")
    provision_fallback(before, desired, signal_key, os.environ.get("SIGNALADS_TEST_RECIPIENT", ""))

    changes = {name: value for name, value in desired.items() if before.get(name) != value}
    details = path.stat()
    if not changes and stat.S_IMODE(details.st_mode) == 0o600 and details.st_uid == 0 and details.st_gid == 0:
        print("SMS configuration already provisioned.")
        return
    backup_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(backup_dir, 0o700)
    with tempfile.NamedTemporaryFile(dir=backup_dir, prefix="mlkino.env.", delete=False, mode="w") as backup:
        backup.write(old)
        backup.flush()
        os.fsync(backup.fileno())
    replacement = []
    for line in old.splitlines(keepends=True):
        match = ASSIGNMENT.match(line)
        if not match or match[1] not in changes:
            replacement.append(line)
    if changes:
        replacement.append("\n" + "".join(f"{key}={value}\n" for key, value in changes.items()))
    fd, temp = tempfile.mkstemp(dir=path.parent, prefix=".mlkino.env.")
    try:
        with os.fdopen(fd, "w") as target:
            target.writelines(replacement)
            target.flush()
            os.fsync(target.fileno())
        os.chown(temp, 0, 0)
        os.replace(temp, path)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)
    print("SMS configuration provisioned. Previous environment backed up securely.")


def probe_configuration(path):
    existing = parse(path.read_text(), {"SIGNALADS_API_KEY", "SIGNALADS_SENDER"})
    key = os.environ.get("SIGNALADS_API_KEY", "").strip() or existing.get("SIGNALADS_API_KEY") or hidden("SIGNALADS_API_KEY: ")
    sender = existing.get("SIGNALADS_SENDER") or DEFAULT_SENDER
    if not re.fullmatch(r"[A-Za-z0-9_.+@/-]{1,4096}", key) or not re.fullmatch(r"\+?[0-9]{3,20}", sender):
        raise ValueError("Invalid SignalAds key or sender")
    return key, sender


def probe_only(path):
    key, sender = probe_configuration(path)
    recipient = os.environ.get("SIGNALADS_TEST_RECIPIENT") or hidden("Authorize one SignalAds test SMS to mobile (09xxxxxxxxx): ")
    probe_pattern(key, sender, pattern_variables(key), recipient)


def check_delivery(path, message_id):
    if not re.fullmatch(r"[1-9][0-9]{0,22}", message_id):
        raise ValueError("Invalid SignalAds acceptance ID")
    key, _ = probe_configuration(path)
    request = Request(HOST + "/api_v1/sms/status/" + message_id,
                      headers={"Authorization": f"Bearer {key}", "Accept": "application/json"})
    try:
        with build_opener(NoRedirect()).open(request, timeout=10) as response:
            result = json.load(response)
    except HTTPError as error:
        if error.code == 404:
            print("SignalAds delivery report is not yet available or not accessible.")
            return 2
        raise ValueError(f"SignalAds delivery lookup failed (HTTP {error.code})") from None
    except (URLError, TimeoutError, ValueError):
        raise ValueError("Could not read the SignalAds delivery report") from None
    rows = result.get("receptors") if isinstance(result, dict) else None
    if not isinstance(rows, list) or not rows or not all(isinstance(row, dict) for row in rows):
        raise ValueError("Unexpected SignalAds delivery response")
    if all(type(row.get("status")) is int and row["status"] == 4 for row in rows):
        print("SignalAds confirms delivery to the phone.")
        return 0
    print("SignalAds has not confirmed delivery to the phone.")
    return 2


if __name__ == "__main__":
    if os.geteuid() != 0:
        sys.exit("SMS provisioning requires root.")
    environment = Path("/etc/mlkino/mlkino.env")
    try:
        if sys.argv[1:] == ["--probe-only"]:
            probe_only(environment)
        elif len(sys.argv) == 3 and sys.argv[1] == "--delivery":
            sys.exit(check_delivery(environment, sys.argv[2]))
        elif not sys.argv[1:] or (len(sys.argv) == 3 and sys.argv[1] == "--active-release"):
            active_release = Path(sys.argv[2]) if len(sys.argv) == 3 else None
            provision(environment, Path("/var/backups/mlkino/sms"), active_release)
        else:
            sys.exit("Expected no arguments, --active-release PATH, --probe-only, or --delivery ID.")
    except (ValueError, OSError, EOFError) as error:
        sys.exit(str(error) if isinstance(error, ValueError) else "Could not read SMS configuration.")
