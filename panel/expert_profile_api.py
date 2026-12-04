from django.shortcuts import get_object_or_404
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from accounts.models import AgencyExpert, User
from .settings_api import envelope, is_superadmin


class ExpertProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        experts = User.objects.filter(role=User.Role.EXPERT).select_related('expert_profile')
        agency = AgencyExpert.objects.filter(expert_id=pk).select_related('agency__agency_profile').first()
        manages_expert = is_superadmin(request.user) or (
            agency and agency.agency_id == request.user.pk and request.user.role == User.Role.AGENCY
        )
        if not manages_expert and request.user.pk != pk:
            experts = experts.filter(is_active=True, account_status=User.AccountStatus.ACTIVE)
        expert = get_object_or_404(experts, pk=pk)
        profile = getattr(expert, 'expert_profile', None)
        office = agency.agency if agency and (agency.is_active or manages_expert) else None
        office_profile = getattr(office, 'agency_profile', None)
        return envelope({
            'id': expert.pk,
            'name': expert.full_name,
            'avatar': request.build_absolute_uri(expert.avatar.url) if expert.avatar else '',
            'job_title': profile.job_title if profile else '',
            'experience_years': profile.experience_years if profile else None,
            'specialties': profile.specialties if profile else [],
            'city': expert.city,
            'office_name': (office_profile.agency_name if office_profile else office.full_name) if office else '',
            'active': expert.is_active and expert.account_status == User.AccountStatus.ACTIVE,
        })
