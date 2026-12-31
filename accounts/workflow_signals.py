"""Capture per-office expert share versions with actor and evidence."""
from django.db.models.signals import post_save
from django.dispatch import receiver
from accounts.models import ExpertProfile
from panel.models import AgencyExpertLink


def capture(profile,workspace_id):
    from panel.commission_agreements import capture_profile
    capture_profile(profile,workspace_id)


@receiver(post_save,sender=ExpertProfile)
def profile_agreement(sender,instance,**kwargs):
    if kwargs.get('raw') or kwargs.get('update_fields') is not None and 'commission_share_rate' not in kwargs['update_fields']:return
    for workspace_id in AgencyExpertLink.objects.filter(expert_id=instance.user_id).values_list('agency_id',flat=True):capture(instance,workspace_id)


@receiver(post_save,sender=AgencyExpertLink)
def link_agreement(sender,instance,created,**kwargs):
    if created and not kwargs.get('raw'):
        profile=ExpertProfile.objects.filter(user_id=instance.expert_id).first()
        if profile:capture(profile,instance.agency_id)
