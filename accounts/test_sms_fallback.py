from unittest.mock import Mock, patch

from django.core.cache import cache
from django.test import SimpleTestCase, TestCase
from requests import Timeout
from rest_framework.test import APIClient

from accounts.models import OtpToken, User
from accounts.services import sms


SIGNAL_CONFIG = {
    "SMS_MODE": "melipayamak",
    "SIGNALADS_API_KEY": "test-key",
    "SIGNALADS_OTP_PATH": "/test-pattern-endpoint",
    "SIGNALADS_OTP_PATTERN_ID": "2706",
    "SIGNALADS_SENDER": "",
}


@patch.multiple(sms, **SIGNAL_CONFIG)
class SmsFallbackTests(SimpleTestCase):
    def test_primary_success_does_not_send_again(self):
        with patch.object(sms, "_get_soap_client") as client, patch.object(sms.requests, "post") as post:
            client.return_value.service.SendByBaseNumber.return_value = "1234567890123456"
            self.assertEqual(sms.send_otp_sms("09120000000", "12345"), "1234567890123456")
        post.assert_not_called()

    def test_primary_rejections_and_malformed_responses_use_signal_once(self):
        for rejected in ("2", "0", "-6", None, {"unexpected": "response"}):
            with self.subTest(rejected=rejected), patch.object(sms, "_get_soap_client") as client, patch.object(sms.requests, "post") as post:
                client.return_value.service.SendByBaseNumber.return_value = rejected
                post.return_value = Mock(status_code=201, **{"json.return_value": {
                    "data": {"message_id": "tracking-123"}, "error": {"message": None, "errors": None},
                }})
                self.assertEqual(sms.send_otp_sms("+989120000000", "01234"), "tracking-123")
                self.assertEqual(client.return_value.service.SendByBaseNumber.call_args.kwargs["text"], ["01234", "01234"])
                post.assert_called_once_with(
                    "https://transmitor.signalads.com/test-pattern-endpoint",
                    json={"pattern_id": "2706", "pattern_params": ["01234"], "receptor": ["09120000000"]},
                    headers={"Authorization": "Bearer test-key", "Accept": "application/json"},
                    timeout=sms.SIGNALADS_TIMEOUT,
                    allow_redirects=False,
                )

    def test_soap_timeout_and_missing_primary_pattern_use_signal(self):
        with patch.object(sms, "_get_soap_client") as client, patch.object(sms, "_send_signalads_otp", return_value="queued") as fallback:
            client.return_value.service.SendByBaseNumber.side_effect = Timeout()
            self.assertEqual(sms.send_otp_sms("09120000000", "12345"), "queued")
        fallback.assert_called_once_with("09120000000", "12345")
        with patch.object(sms, "MELIPAYAMAK_OTP_BODY_ID", ""), patch.object(sms, "_send_signalads_otp", return_value="queued") as fallback:
            self.assertEqual(sms.send_otp_sms("09120000000", "12345"), "queued")
        fallback.assert_called_once()

    def test_invalid_input_and_non_live_mode_do_not_send(self):
        with patch.object(sms, "_send_melipayamak_otp") as primary, patch.object(sms.requests, "post") as post:
            for phone, code in (("123", "01234"), ("09120000000", "abc")):
                with self.assertRaises(sms.MeliPayamakError):
                    sms.send_otp_sms(phone, code)
            with patch.object(sms, "SMS_MODE", "disabled"), self.assertRaises(sms.MeliPayamakError):
                sms.send_otp_sms("09120000000", "01234")
        primary.assert_not_called()
        post.assert_not_called()

    def test_invalid_signal_endpoint_never_sends_the_bearer_token(self):
        with patch.object(sms, "SIGNALADS_OTP_PATH", "//untrusted.example/send"), patch.object(
            sms, "_send_melipayamak_otp", side_effect=sms.MeliPayamakError("2")
        ), patch.object(sms.requests, "post") as post:
            with self.assertRaises(sms.MeliPayamakError):
                sms.send_otp_sms("09120000000", "12345")
        post.assert_not_called()

    def test_signal_error_does_not_expose_response_data(self):
        for status, result in (
            (401, {}),
            (302, {}),
            (200, {"data": {"message_id": "unexpected"}, "error": {"message": "private detail"}}),
            (200, {"data": {}}),
        ):
            with self.subTest(status=status), patch.object(sms, "_send_melipayamak_otp", side_effect=sms.MeliPayamakError("2")), patch.object(sms.requests, "post") as post:
                post.return_value = Mock(status_code=status, **{"json.return_value": result})
                with self.assertRaises(sms.MeliPayamakError) as raised:
                    sms.send_otp_sms("09120000000", "12345")
                self.assertEqual(raised.exception.code, "SMS_UNAVAILABLE")
                self.assertNotIn("private detail", str(raised.exception))

    def test_unconfigured_signal_keeps_primary_error(self):
        with patch.object(sms, "SIGNALADS_API_KEY", ""), patch.object(sms, "_send_melipayamak_otp", side_effect=sms.MeliPayamakError("2")), patch.object(sms.requests, "post") as post:
            with self.assertRaises(sms.MeliPayamakError) as raised:
                sms.send_otp_sms("09120000000", "12345")
        self.assertEqual(raised.exception.code, "2")
        post.assert_not_called()


@patch.multiple(sms, **SIGNAL_CONFIG)
class SmsFallbackOtpFlowTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.phone = "09128888780"
        self.user = User.objects.create_user(self.phone, password="fixture-password")

    @patch.object(sms, "_send_melipayamak_otp", side_effect=sms.MeliPayamakError("2"))
    @patch.object(sms.requests, "post")
    def test_login_recovery_and_password_change_share_fallback(self, post, _primary):
        post.return_value = Mock(status_code=200, **{"json.return_value": {"data": {"message_id": "queued"}}})
        for path in ("send-otp/", "password/reset/send-otp/"):
            response = self.client.post("/api/accounts/" + path, {"phone": self.phone}, format="json")
            self.assertEqual(response.status_code, 200, response.data)
            otp = OtpToken.objects.get(phone=self.phone, is_used=False)
            self.assertEqual(post.call_args.kwargs["json"]["pattern_params"], [otp.code])
        self.client.force_authenticate(self.user)
        response = self.client.post("/api/accounts/password/change/send-otp/", {}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        otp = OtpToken.objects.get(phone=self.phone, is_used=False)
        self.assertEqual(otp.purpose, OtpToken.Purpose.PASSWORD_CHANGE)
        self.assertEqual(post.call_args.kwargs["json"]["pattern_params"], [otp.code])
        self.client.force_authenticate(None)
        OtpToken.objects.all().delete()
        post.side_effect = Timeout()
        response = self.client.post("/api/accounts/send-otp/", {"phone": self.phone}, format="json")
        self.assertEqual(response.status_code, 503, response.data)
        self.assertFalse(OtpToken.objects.filter(phone=self.phone).exists())
