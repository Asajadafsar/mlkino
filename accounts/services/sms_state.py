"""Persist SMS health and coordinate the primary probe across workers."""
import base64
import hashlib
from datetime import timedelta

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from accounts.models import SmsDeliveryEvent, SmsProviderState
from panel.settings_models import PanelSettings

PRIMARY = "melipayamak"
FALLBACK = "signalads"
PROVIDERS = (PRIMARY, FALLBACK)
ROUTING_KEY = "sms_routing"


class SmsCredentialError(Exception):
    pass


def _cipher(secret):
    key = hashlib.sha256(b"mlkino:sms-credentials:v1:" + secret.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def provider_key(provider, default):
    encrypted = SmsProviderState.objects.filter(provider=provider).values_list("encrypted_key", flat=True).first()
    if not encrypted:
        return default
    for secret in (settings.SECRET_KEY, *settings.SECRET_KEY_FALLBACKS):
        try:
            return _cipher(secret).decrypt(encrypted.encode()).decode()
        except InvalidToken:
            continue
    raise SmsCredentialError()


@transaction.atomic
def update_key(provider, value):
    encrypted = _cipher(settings.SECRET_KEY).encrypt(value.encode()).decode()
    state, _ = SmsProviderState.objects.select_for_update().get_or_create(provider=provider)
    state.encrypted_key = encrypted
    state.generation += 1
    state.retry_at = state.probe_until = None
    state.consecutive_failures = 0
    state.last_error = ""
    state.save(update_fields=["encrypted_key", "generation", "retry_at", "probe_until",
                              "consecutive_failures", "last_error"])


def routing_options():
    data = PanelSettings.objects.filter(pk=1).values_list("data", flat=True).first() or {}
    return data.get(ROUTING_KEY, {})


@transaction.atomic
def update_routing(user, **changes):
    settings_row, _ = PanelSettings.objects.select_for_update().get_or_create(pk=1)
    settings_row.data[ROUTING_KEY] = {**settings_row.data.get(ROUTING_KEY, {}), **changes}
    settings_row.updated_by = user
    settings_row.save(update_fields=["data", "updated_by", "updated_at"])


@transaction.atomic
def acquire_attempt(provider):
    state, _ = SmsProviderState.objects.select_for_update().get_or_create(provider=provider)
    now = timezone.now()
    if state.retry_at:
        if state.retry_at > now or (state.probe_until and state.probe_until > now):
            return None
        state.generation += 1
        state.probe_until = now + timedelta(seconds=30)
        state.save(update_fields=["generation", "probe_until"])
    return state.generation


@transaction.atomic
def record_result(provider, error="", *, generation=None, cooldown=60, test=False):
    state, _ = SmsProviderState.objects.select_for_update().get_or_create(provider=provider)
    if generation is not None and generation != state.generation:
        return
    now = timezone.now()
    outcome = "failed" if error else "accepted"
    recovered = not error and state.retry_at is not None and generation is not None
    if error:
        state.last_failure = now
        state.last_error = error
        state.consecutive_failures += 1
        if generation is not None:
            state.retry_at = now + timedelta(seconds=cooldown)
            state.probe_until = None
            state.generation += 1
    else:
        state.last_success = now
        if generation is not None or provider != PRIMARY:
            state.consecutive_failures = 0
            state.last_error = ""
        if generation is not None:
            state.retry_at = None
            state.probe_until = None
    state.save(update_fields=["last_failure", "last_error", "last_success", "consecutive_failures",
                              "retry_at", "probe_until", "generation"])
    if recovered or error or provider == FALLBACK or test:
        SmsDeliveryEvent.objects.create(provider=provider, reason=error, test=test,
                                        outcome="recovered" if recovered else outcome)


@transaction.atomic
def reserve_test():
    state, _ = SmsProviderState.objects.select_for_update().get_or_create(provider=FALLBACK)
    now = timezone.now()
    if state.test_reserved_until and state.test_reserved_until > now:
        return False
    state.test_reserved_until = now + timedelta(minutes=1)
    state.save(update_fields=["test_reserved_until"])
    return True
