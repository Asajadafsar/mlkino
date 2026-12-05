from panel.serializers import role_profile_data

from .models import OfficeSubscription, User
from .private_media import document_url


def applicant_for_admin(user, request):
    subscription = OfficeSubscription.objects.filter(office=user).first() if user.role == User.Role.AGENCY else None
    office_code = subscription.collaboration_code if subscription else None
    return {
        'id': user.pk, 'name': user.full_name, 'phone': user.phone, 'email': user.email, 'role': user.role,
        'role_label': user.get_role_display(), 'status_label': user.get_account_status_display(),
        'verification_label': user.get_verification_status_display(), 'national_code': user.national_code,
        'birth_date': user.birth_date, 'postal_code': user.postal_code, 'province': user.province,
        'city': user.city, 'address': user.address, 'office_code': office_code,
        'avatar': request.build_absolute_uri(user.avatar.url) if user.avatar else None,
        'national_card': document_url(user.pk, 'national-card', request) if user.national_code_image else None,
        **role_profile_data(user, {'request': request}),
    }
