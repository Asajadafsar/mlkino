"""Auditable file promotions and provider-verified owner payments."""
import uuid
from django.conf import settings
from django.db import models
from django.utils import timezone


class PropertyPromotionPayment(models.Model):
    property = models.ForeignKey('panel.PropertyRecord', on_delete=models.PROTECT, related_name='promotion_payments')
    payer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='property_promotion_payments')
    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    amount = models.PositiveBigIntegerField(help_text='Immutable provider amount in rial.')
    duration_days = models.PositiveSmallIntegerField(default=7)
    encrypted_merchant = models.TextField()
    track_id = models.PositiveBigIntegerField(unique=True, null=True)
    status = models.CharField(max_length=12, default='pending')
    verified_at = models.DateTimeField(null=True)
    review_required_at = models.DateTimeField(null=True)
    review_reason = models.CharField(max_length=40, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ['-id']
        constraints = [models.CheckConstraint(condition=models.Q(amount__gt=0), name='promotion_payment_positive')]


class PropertyPromotion(models.Model):
    property = models.ForeignKey('panel.PropertyRecord', on_delete=models.PROTECT, related_name='promotions')
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='property_promotions')
    office = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, related_name='office_file_promotions')
    payment = models.OneToOneField(PropertyPromotionPayment, on_delete=models.PROTECT, null=True, related_name='promotion')
    source = models.CharField(max_length=8, choices=[('office', 'سهمیه دفتر'), ('owner', 'پرداخت مالک'), ('admin', 'انتخاب مدیر')])
    week_start = models.DateField(null=True)
    activated_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ['-activated_at', '-id']
        indexes = [models.Index(fields=['office', 'week_start'], name='promotion_office_week_idx')]
        constraints = [models.UniqueConstraint(fields=['office', 'property', 'week_start'], name='office_feature_per_week_unique')]
