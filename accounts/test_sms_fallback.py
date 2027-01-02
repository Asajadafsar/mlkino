from datetime import timedelta
from unittest.mock import Mock, patch

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from requests import Timeout
from rest_framework.test import APIClient

from accounts.models import ActivityLog, OtpToken, SmsDeliveryEvent, SmsProviderState, User
from accounts.services import sms, sms_state
from accounts.views import _reserve_otp

SIGNAL_CONFIG = {
    "SMS_MODE": "melipayamak", "MELIPAYAMAK_USERNAME": "fixture-user",
    "MELIPAYAMAK_OTP_TRANSPORT": "soap",
    "MELIPAYAMAK_API_KEY": "fixture-primary-key", "SIGNALADS_API_KEY": "fixture-signal-key",
    "SIGNALADS_ENABLED": True, "SIGNALADS_OTP_PATH": "/api_v1/patterns/send",
    "SIGNALADS_OTP_PATTERN_ID": "2706", "SIGNALADS_SENDER": "+98100043449", "SIGNALADS_PARAMETERS": ("otp",),
}
ACCEPTED = {"success": True, "id": 941912034008895500, "message": "contains the rendered code"}


def response(status, body):
    return Mock(status_code=status, **{"json.return_value": body})


@patch.multiple(sms, **SIGNAL_CONFIG)
class SmsFallbackTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_primary_success_never_sends_to_signal(self):
        with patch.object(sms, "_get_soap_client") as client, patch.object(sms.requests, "request") as request:
            client.return_value.service.SendByBaseNumber.return_value = "1234567890123456"
            self.assertEqual(sms.send_otp_sms("09120000000", "01234"), "1234567890123456")
        request.assert_not_called()

    def test_melipayamak_rest_uses_patterns_and_rejects_application_errors(self):
        with patch.object(sms, "MELIPAYAMAK_OTP_TRANSPORT", "rest"), patch.object(
            sms.requests, "post", return_value=response(200, {"RetStatus": 1, "Value": "1234567890123456"}),
        ) as post, patch.object(sms.requests, "request") as signal:
            self.assertEqual(sms.send_otp_sms("09120000000", "01234"), "1234567890123456")
            post.assert_called_once_with(
                sms.MELIPAYAMAK_REST_URL, allow_redirects=False, timeout=(2, 4),
                data={"username": "fixture-user", "password": "fixture-primary-key", "to": "09120000000",
                      "bodyId": int(sms.MELIPAYAMAK_OTP_BODY_ID), "text": "01234;01234"},
            )
            signal.assert_not_called()
            post.return_value = response(200, {"RetStatus": 0, "Value": "-5"})
            signal.return_value = response(200, ACCEPTED)
            self.assertEqual(sms.send_otp_sms("09120000001", "01234"), str(ACCEPTED["id"]))
            self.assertTrue(SmsDeliveryEvent.objects.filter(provider="melipayamak", reason="-5").exists())

    def test_signal_selected_first_falls_back_to_melipayamak_with_same_code(self):
        admin = User.objects.create_superuser("09120000010", "fixture-password")
        sms_state.update_routing(admin, preferred="signalads")
        with patch.object(sms, "_get_soap_client") as client, patch.object(
            sms.requests, "request", return_value=response(401, {"message": "expired"}),
        ) as request:
            client.return_value.service.SendByBaseNumber.return_value = "1234567890123456"
            self.assertEqual(sms.send_otp_sms("09120000000", "01234"), "1234567890123456")
            self.assertEqual(request.call_args.kwargs["json"]["parameters"], {"otp": "01234"})
            self.assertEqual(client.return_value.service.SendByBaseNumber.call_args.kwargs["text"], ["01234", "01234"])
            self.assertTrue(SmsDeliveryEvent.objects.filter(provider="melipayamak", outcome="failover").exists())
            sms.send_otp_sms("09120000001", "43210")
            request.assert_called_once()

    def test_panel_configures_signal_when_server_has_no_sender_or_pattern_variables(self):
        admin = User.objects.create_superuser("09120000011", "fixture-password")
        client = APIClient()
        client.force_authenticate(admin)
        url = "/api/panel/sms-monitoring/"
        with patch.multiple(sms, SIGNALADS_ENABLED=False, SIGNALADS_PARAMETERS=(), SIGNALADS_SENDER=""), patch.object(
            sms.requests, "request",
            return_value=response(200, {"success": True, "data": [{"id": 2850, "status": "approved", "variables": ["pin"]}]}),
        ) as request:
            primary = {"action": "primary", "provider": "signalads", "password": "fixture-password"}
            self.assertEqual(client.post(url, primary, format="json").status_code, 400)
            credentials = {"action": "credential", "provider": "signalads", "password": "fixture-password",
                           "key": "replacement-fixture-key", "sender": "+98100043449", "pattern_id": "2850"}
            self.assertEqual(client.post(url, credentials, format="json").status_code, 200)
            self.assertEqual(client.post(url, primary, format="json").status_code, 200)
            self.assertEqual(client.get(url).data["data"]["primary"], "signalads")
            self.assertTrue(client.get(url).data["data"]["signal_ready"])
            result = client.patch("/api/panel/settings/", {"general": {"panelName": "آزمایشی"}}, format="json")
            self.assertEqual(result.status_code, 200, result.data)
            request.return_value = response(200, ACCEPTED)
            self.assertEqual(sms.send_otp_sms("09120000000", "01234"), str(ACCEPTED["id"]))
            self.assertEqual(request.call_args.kwargs["json"]["parameters"], {"pin": "01234"})
            self.assertEqual(request.call_args.kwargs["json"]["pattern_id"], 2850)
            self.assertEqual(request.call_args.kwargs["headers"]["Authorization"], "Bearer replacement-fixture-key")
            request.return_value = response(401, {})
            credentials["key"] = "rejected-fixture-key"
            result = client.post(url, credentials, format="json")
            self.assertEqual(result.status_code, 502)
            self.assertIn("منقضی", result.data["message"])
            self.assertEqual(sms_state.provider_key("signalads", ""), "replacement-fixture-key")

    def test_failover_contract_and_probe_recovery(self):
        with patch.object(sms, "_get_soap_client") as client, patch.object(sms.requests, "request") as request:
            client.return_value.service.SendByBaseNumber.return_value = "2"
            request.return_value = response(200, ACCEPTED)
            self.assertEqual(sms.send_otp_sms("+989120000000", "01234"), str(ACCEPTED["id"]))
            request.assert_called_once_with(
                "POST", sms.SIGNALADS_HOST + "/api_v1/patterns/send",
                json={"from": "+98100043449", "number": "989120000000", "pattern_id": 2706, "parameters": {"otp": "01234"}},
                params=None, headers={"Authorization": "Bearer fixture-signal-key", "Accept": "application/json"},
                timeout=sms.SIGNALADS_TIMEOUT, allow_redirects=False,
            )
            self.assertEqual(client.return_value.service.SendByBaseNumber.call_args.kwargs["text"], ["01234", "01234"])
            sms.send_otp_sms("09120000001", "54321")
            self.assertEqual(client.return_value.service.SendByBaseNumber.call_count, 1)
            self.assertEqual(SmsDeliveryEvent.objects.filter(outcome="failover").count(), 2)
            SmsProviderState.objects.filter(provider=sms_state.PRIMARY).update(retry_at=timezone.now() - timedelta(seconds=1))
            client.return_value.service.SendByBaseNumber.return_value = "1234567890123456"
            self.assertEqual(sms.send_otp_sms("09120000002", "12345"), "1234567890123456")
            self.assertEqual(request.call_count, 2)
            self.assertIsNone(SmsProviderState.objects.get(provider=sms_state.PRIMARY).retry_at)
            self.assertTrue(SmsDeliveryEvent.objects.filter(outcome="recovered").exists())

    def test_only_one_recovery_probe(self):
        lease = sms_state.acquire_attempt(sms_state.PRIMARY)
        sms_state.record_result(sms_state.PRIMARY, "2", generation=lease)
        SmsProviderState.objects.filter(provider=sms_state.PRIMARY).update(retry_at=timezone.now() - timedelta(seconds=1))
        probe = sms_state.acquire_attempt(sms_state.PRIMARY)
        self.assertIsNotNone(probe)
        self.assertIsNone(sms_state.acquire_attempt(sms_state.PRIMARY))
        sms_state.record_result(sms_state.PRIMARY, generation=lease)
        self.assertIsNotNone(SmsProviderState.objects.get(provider=sms_state.PRIMARY).retry_at)
        sms_state.record_result(sms_state.PRIMARY, generation=probe)
        self.assertIsNone(SmsProviderState.objects.get(provider=sms_state.PRIMARY).retry_at)

    def test_timeout_and_rejected_signal_return_safe_error(self):
        with patch.object(sms, "_get_soap_client") as client, patch.object(sms.requests, "request") as request:
            client.return_value.service.SendByBaseNumber.side_effect = Timeout()
            request.return_value = response(200, {"success": False, "id": 123, "message": "private"})
            with self.assertRaises(sms.MeliPayamakError) as raised:
                sms.send_otp_sms("09120000000", "01234")
            self.assertEqual(raised.exception.code, "SMS_UNAVAILABLE")
            self.assertNotIn("private", str(raised.exception))

    def test_invalid_input_and_legacy_path_do_not_send_to_signal(self):
        with patch.object(sms, "_send_melipayamak_otp", side_effect=sms.MeliPayamakError("2")) as primary, patch.object(sms.requests, "request") as request:
            with self.assertRaises(sms.MeliPayamakError):
                sms.send_otp_sms("123", "12345")
            primary.assert_not_called()
            with patch.object(sms, "SIGNALADS_OTP_PATH", "/api_v1/sms/send"), self.assertRaises(sms.MeliPayamakError):
                sms.send_otp_sms("09120000000", "01234")
            request.assert_not_called()

    def test_otp_reservation_blocks_parallel_send_for_same_recipient(self):
        self.assertIsNotNone(_reserve_otp("09120000000", OtpToken.Purpose.LOGIN)[1])
        self.assertIsNone(_reserve_otp("09120000000", OtpToken.Purpose.PASSWORD_RESET)[1])

    @patch.object(sms, "_send_melipayamak_otp", side_effect=sms.MeliPayamakError("2"))
    @patch.object(sms.requests, "request")
    def test_login_recovery_and_password_change_share_fallback(self, request, _primary):
        phone = "09128888780"
        user = User.objects.create_user(phone, password="fixture-password")
        client = APIClient()
        request.return_value = response(200, ACCEPTED)
        for path in ("send-otp/", "password/reset/send-otp/"):
            result = client.post("/api/accounts/" + path, {"phone": phone}, format="json")
            self.assertEqual(result.status_code, 200, result.data)
            otp = OtpToken.objects.get(phone=phone, is_used=False)
            self.assertEqual(request.call_args.kwargs["json"]["parameters"], {"otp": otp.code})
        client.force_authenticate(user)
        result = client.post("/api/accounts/password/change/send-otp/", {}, format="json")
        self.assertEqual(result.status_code, 200, result.data)
        otp = OtpToken.objects.get(phone=phone, is_used=False)
        self.assertEqual(otp.purpose, OtpToken.Purpose.PASSWORD_CHANGE)
        self.assertEqual(request.call_args.kwargs["json"]["parameters"], {"otp": otp.code})
        client.force_authenticate(None)
        OtpToken.objects.all().delete()
        request.side_effect = Timeout()
        self.assertEqual(client.post("/api/accounts/send-otp/", {"phone": phone}, format="json").status_code, 503)
        self.assertFalse(OtpToken.objects.filter(phone=phone).exists())

    def test_superadmin_credentials_and_throttled_audited_test(self):
        admin = User.objects.create_superuser("09128888781", "fixture-password")
        member = User.objects.create_user("09128888782")
        client = APIClient()
        url = "/api/panel/sms-monitoring/"
        client.force_authenticate(member)
        self.assertEqual(client.get(url).status_code, 403)
        client.force_authenticate(admin)
        with patch.object(sms.requests, "request") as request:
            request.return_value = response(200, {"success": True, "data": [{"id": 2706, "status": "approved", "variables": ["otp"]}]})
            result = client.post(url, {"action": "credential", "provider": "signalads",
                                      "password": "fixture-password", "key": "replacement-fixture-key"}, format="json")
            self.assertEqual(result.status_code, 200, result.data)
            self.assertNotIn("replacement-fixture-key", str(client.get(url).data))
            self.assertNotEqual(SmsProviderState.objects.get(provider="signalads").encrypted_key, "replacement-fixture-key")
            request.return_value = response(200, ACCEPTED)
            test = {"action": "test", "password": "fixture-password", "phone": member.phone, "authorized": True}
            accepted = client.post(url, test, format="json")
            self.assertEqual(accepted.status_code, 200, accepted.data)
            self.assertEqual(client.post(url, test, format="json").status_code, 429)
            self.assertEqual(request.call_count, 2)
            request.return_value = response(200, {"receptors": [{"status": 4}]})
            delivery = client.post(url, {"action": "delivery", "id": accepted.data["data"]["id"]}, format="json")
            self.assertEqual(delivery.data["data"]["state"], "delivered")
        self.assertEqual(ActivityLog.objects.filter(event="sms.test").count(), 2)
