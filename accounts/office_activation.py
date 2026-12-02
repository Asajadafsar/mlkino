from .models import AgencyExpert, User


def activate_office_role(applicant, now):
    """Activate an approved office for a caller holding the applicant's row lock."""
    if applicant.role == User.Role.AGENCY:
        return
    if applicant.role == User.Role.EXPERT:
        from panel.models import AgencyExpertLink

        AgencyExpert.objects.filter(expert=applicant).update(is_active=False)
        AgencyExpertLink.objects.filter(expert=applicant).delete()
    applicant.role = User.Role.AGENCY
    applicant.profile_updated_at = now
    applicant.save(update_fields=['role', 'profile_updated_at'])
