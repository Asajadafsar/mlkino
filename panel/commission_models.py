"""Append-only commission policy and evidence; no historical rate is overwritten."""
from django.conf import settings
from django.db import models
from django.db.models import Q


class OfficeCommissionDefault(models.Model):
    workspace = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='commission_defaults')
    share_percent = models.DecimalField(max_digits=7, decimal_places=4)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    reason = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-pk']
        constraints = [models.CheckConstraint(condition=Q(share_percent__gte=0)&Q(share_percent__lte=100), name='office_default_valid_percent')]


class ExpertCommissionEvidence(models.Model):
    agreement = models.OneToOneField('panel.ExpertShareAgreement', on_delete=models.PROTECT, related_name='evidence')
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True)
    source = models.CharField(max_length=30)
    details = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
