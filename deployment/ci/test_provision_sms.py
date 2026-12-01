import io
import json
from pathlib import Path
import stat
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from provision_sms import PATH, legacy_primary_credentials, pattern_variables, provision


class SmsProvisionTests(unittest.TestCase):
    def test_imports_only_literal_defaults_from_active_release_without_executing_code(self):
        source = b"""
import os
raise RuntimeError('must never execute')
MELIPAYAMAK_USERNAME = os.getenv('MELIPAYAMAK_USERNAME', 'fixture-user').strip()
MELIPAYAMAK_API_KEY = os.getenv('UNRELATED', 'should-not-be-imported').strip()
"""
        release = Path("/opt/mlkino/releases/example")
        with patch("provision_sms.release_bytes", return_value=source) as read:
            self.assertEqual(legacy_primary_credentials(release), {"MELIPAYAMAK_USERNAME": "fixture-user"})
            read.assert_called_once_with(release / "accounts/services/sms.py", limit=1_000_000)

    def test_first_deployment_recovers_primary_credentials_without_prompting(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            env = root / "mlkino.env"
            original = (
                "DATABASE_NAME=fixture\nSIGNALADS_API_KEY=fixture-signal\n"
                "SIGNALADS_OTP_PATTERN_ID=2706\nSIGNALADS_OTP_PATH=/api_v1/patterns/send\n"
                "SIGNALADS_OTP_PARAMETERS=otp\nSIGNALADS_VERIFIED_SENDER=+98100043449\n"
            )
            env.write_text(original)
            with patch.dict("os.environ", {}, clear=True), patch("provision_sms.os.chown"), patch(
                "provision_sms.running_sms_credentials", return_value={"MELIPAYAMAK_USERNAME": "live-user"}
            ), patch("provision_sms.legacy_primary_credentials", return_value={
                "MELIPAYAMAK_USERNAME": "older-user", "MELIPAYAMAK_API_KEY": "legacy-fixture",
            }), patch("provision_sms.hidden", side_effect=AssertionError("unexpected prompt")), patch(
                "provision_sms.probe_pattern", side_effect=AssertionError("unexpected SMS")
            ):
                provision(env, root / "backups", root / "active")
            content = env.read_text()
            self.assertIn(original, content)
            self.assertIn("MELIPAYAMAK_USERNAME=live-user\n", content)
            self.assertIn("MELIPAYAMAK_API_KEY=legacy-fixture\n", content)
            self.assertNotIn("older-user", content)

    def test_reads_approved_template_variables_from_documented_contract(self):
        body = {"success": True, "data": [{"id": 2706, "status": "approved", "variables": ["otp"]}]}
        with patch("provision_sms.build_opener") as opener:
            opener.return_value.open.return_value = io.BytesIO(json.dumps(body).encode())
            self.assertEqual(pattern_variables("fixture-secret"), "otp")
            request = opener.return_value.open.call_args.args[0]
            self.assertEqual(request.full_url, "https://transmitor.signalads.com/api_v1/patterns?page=1")
            self.assertEqual(request.get_header("Authorization"), "Bearer fixture-secret")

    def test_provision_preserves_other_variables_and_only_probes_once(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            env = root / "mlkino.env"
            backups = root / "backups"
            original = ("DATABASE_NAME=fixture\nMELIPAYAMAK_USERNAME=fixture-user\n"
                        "MELIPAYAMAK_API_KEY=fixture-meli\nSIGNALADS_API_KEY=fixture-signal\n")
            env.write_text(original)
            env.chmod(0o600)
            with patch.dict("os.environ", {"SIGNALADS_TEST_RECIPIENT": "09120000000"}, clear=True), patch("provision_sms.os.chown"), patch(
                "provision_sms.pattern_variables", return_value="otp"
            ) as verify, patch("provision_sms.hidden", return_value="09120000000") as hidden, patch(
                "provision_sms.probe_pattern"
            ) as probe:
                provision(env, backups)
                hidden.assert_not_called()
                verify.assert_called_once_with("fixture-signal")
                probe.assert_called_once_with("fixture-signal", "+98100043449", "otp", "09120000000")
                content = env.read_text()
                self.assertIn(original, content)
                self.assertIn("SIGNALADS_OTP_PATH=" + PATH, content)
                self.assertIn("SIGNALADS_VERIFIED_SENDER=+98100043449", content)
                saved, = backups.iterdir()
                self.assertEqual(saved.read_text(), original)
                self.assertEqual(stat.S_IMODE(saved.stat().st_mode), 0o600)
                with patch.object(Path, "stat", return_value=SimpleNamespace(
                    st_mode=stat.S_IFREG | 0o600, st_uid=0, st_gid=0,
                )):
                    provision(env, backups)
                self.assertEqual(env.read_text(), content)
                self.assertEqual(list(backups.iterdir()), [saved])
                hidden.assert_not_called()
                self.assertEqual(probe.call_count, 1)

    def test_first_probe_403_preserves_key_without_enabling_fallback(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            env = root / "mlkino.env"
            original = "MELIPAYAMAK_USERNAME=test\nMELIPAYAMAK_API_KEY=test\n"
            env.write_text(original)
            with patch.dict("os.environ", {"SIGNALADS_API_KEY": "fixture-pending",
                                           "SIGNALADS_TEST_RECIPIENT": "09120000000"}, clear=True), patch(
                "provision_sms.pattern_variables", return_value="otp"
            ), patch("provision_sms.probe_pattern", side_effect=ValueError("HTTP 403")), patch(
                "provision_sms.os.chown"
            ):
                provision(env, root / "backups")
            content = env.read_text()
            self.assertIn(original, content)
            self.assertIn("SIGNALADS_API_KEY=fixture-pending\n", content)
            self.assertIn("SMS_FAILOVER_ENABLED=false\n", content)
            self.assertIn("SIGNALADS_VERIFIED_SENDER=\n", content)
            saved, = (root / "backups").iterdir()
            self.assertEqual(saved.read_text(), original)
            self.assertEqual(stat.S_IMODE(env.stat().st_mode), 0o600)
            with patch.dict("os.environ", {}, clear=True), patch(
                "provision_sms.hidden", side_effect=AssertionError("unexpected prompt")
            ), patch("provision_sms.pattern_variables", side_effect=AssertionError("unexpected request")), patch(
                "provision_sms.os.chown"
            ):
                provision(env, root / "backups")
            self.assertEqual(env.read_text(), content)
            with patch.dict("os.environ", {"SIGNALADS_TEST_RECIPIENT": "09120000000"}, clear=True), patch(
                "provision_sms.pattern_variables", return_value="otp"
            ), patch("provision_sms.probe_pattern") as probe, patch("provision_sms.os.chown"):
                provision(env, root / "backups")
            probe.assert_called_once_with("fixture-pending", "+98100043449", "otp", "09120000000")
            self.assertIn("SMS_FAILOVER_ENABLED=true\n", env.read_text())

    def test_deploy_without_signalads_uses_primary_with_no_prompt_or_network_call(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            env = root / "mlkino.env"
            env.write_text("MELIPAYAMAK_USERNAME=test\nMELIPAYAMAK_API_KEY=test\n")
            with patch.dict("os.environ", {}, clear=True), patch("provision_sms.os.chown"), patch(
                "provision_sms.hidden", side_effect=AssertionError("unexpected prompt")
            ), patch("provision_sms.pattern_variables", side_effect=AssertionError("unexpected request")):
                provision(env, root / "backups")
            self.assertIn("SMS_FAILOVER_ENABLED=false\n", env.read_text())
            self.assertNotIn("SIGNALADS_API_KEY", env.read_text())

    def test_rejected_replacement_keeps_verified_fallback(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            env = root / "mlkino.env"
            env.write_text(
                "MELIPAYAMAK_USERNAME=test\nMELIPAYAMAK_API_KEY=test\n"
                "SIGNALADS_API_KEY=verified-fixture\nSIGNALADS_OTP_PATTERN_ID=2706\n"
                "SIGNALADS_OTP_PATH=/api_v1/patterns/send\nSIGNALADS_OTP_PARAMETERS=otp\n"
                "SIGNALADS_VERIFIED_SENDER=+98100043449\nSMS_FAILOVER_ENABLED=true\n"
            )
            with patch.dict("os.environ", {"SIGNALADS_API_KEY": "rejected-fixture",
                                           "SIGNALADS_TEST_RECIPIENT": "09120000000"}, clear=True), patch(
                "provision_sms.pattern_variables", return_value="otp"
            ), patch("provision_sms.probe_pattern", side_effect=ValueError("HTTP 403")), patch(
                "provision_sms.os.chown"
            ):
                provision(env, root / "backups")
            self.assertIn("SIGNALADS_API_KEY=verified-fixture\n", env.read_text())
            self.assertIn("SMS_FAILOVER_ENABLED=true\n", env.read_text())
            self.assertNotIn("rejected-fixture", env.read_text())

    def test_injected_signal_key_replaces_stale_key_after_successful_probe(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            env = root / "mlkino.env"
            env.write_text(
                "MELIPAYAMAK_USERNAME=fixture-user\nMELIPAYAMAK_API_KEY=fixture-meli\n"
                "SIGNALADS_API_KEY=stale-fixture\nSIGNALADS_OTP_PATTERN_ID=2706\n"
                "SIGNALADS_OTP_PATH=/api_v1/patterns/send\nSIGNALADS_OTP_PARAMETERS=otp\n"
                "SIGNALADS_VERIFIED_SENDER=+98100043449\n"
            )
            with patch.dict("os.environ", {"SIGNALADS_API_KEY": "renewed-fixture",
                                           "SIGNALADS_TEST_RECIPIENT": "09120000000"}, clear=True), patch(
                "provision_sms.pattern_variables", return_value="otp"
            ) as verify, patch("provision_sms.probe_pattern") as probe, patch("provision_sms.os.chown"):
                provision(env, root / "backups")
            verify.assert_called_once_with("renewed-fixture")
            probe.assert_called_once_with("renewed-fixture", "+98100043449", "otp", "09120000000")
            self.assertIn("SIGNALADS_API_KEY=renewed-fixture\n", env.read_text())
            self.assertNotIn("stale-fixture", env.read_text())

    def test_delivery_is_separate_from_acceptance_and_prints_no_recipient(self):
        from provision_sms import check_delivery

        with TemporaryDirectory() as folder:
            env = Path(folder) / "mlkino.env"
            env.write_text("SIGNALADS_API_KEY=fixture-key\n")
            with patch.dict("os.environ", {}, clear=True), patch("provision_sms.build_opener") as opener:
                for status, expected in ((4, 0), (1, 2)):
                    opener.return_value.open.return_value = io.BytesIO(
                        json.dumps({"receptors": [{"status": status, "number": "989120000000"}]}).encode()
                    )
                    self.assertEqual(check_delivery(env, "12345"), expected)
                request = opener.return_value.open.call_args.args[0]
                self.assertEqual(request.full_url, "https://transmitor.signalads.com/api_v1/sms/status/12345")
                self.assertEqual(request.get_header("Authorization"), "Bearer fixture-key")
