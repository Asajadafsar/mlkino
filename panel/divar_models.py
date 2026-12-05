import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q


class DivarConnection(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    credentials = models.TextField(blank=True)
    state_hash = models.CharField(max_length=64, blank=True)
    state_expires_at = models.DateTimeField(null=True)


class DivarListing(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    record = models.ForeignKey('panel.PropertyRecord', on_delete=models.CASCADE)
    draft = models.JSONField(default=dict)
    status = models.CharField(max_length=30, default='draft')
    post_token = models.CharField(max_length=32, blank=True)
    account_phone = models.CharField(max_length=11, blank=True)
    payment_id = models.UUIDField(default=uuid.uuid4, editable=False)
    confirmed_cost = models.BigIntegerField(null=True)
    provider_state = models.CharField(max_length=80, blank=True)
    reject_reason = models.TextField(blank=True)
    checked_at = models.DateTimeField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at', '-pk']
        constraints = [
            models.UniqueConstraint(fields=['owner', 'record'], name='divar_one_record_per_account'),
            models.UniqueConstraint(fields=['post_token'], condition=~Q(post_token=''), name='divar_unique_post_token'),
        ]
