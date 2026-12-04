from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from accounts.models import OfficeSubscription, RoleApplication, User
from accounts.notices import notify
from accounts.office_activation import HandoverConflict, activate_office_role


@transaction.atomic
def activate_previously_approved_office(application_id):
    pending = RoleApplication.objects.filter(
        pk=application_id, kind=RoleApplication.Kind.OFFICE,
        status=RoleApplication.Status.AWAIT_PAY, reviewed_at__isnull=False,
    )
    applicant_id = pending.values_list('applicant_id', flat=True).first()
    if not applicant_id:
        return False
    applicant = User.objects.select_for_update().get(pk=applicant_id)
    row = pending.select_for_update().first()
    if not row:
        return False
    if (applicant.role not in (User.Role.USER, User.Role.EXPERT)
            or applicant.role != row.details.get('applicant_role', User.Role.USER)
            or not applicant.is_active or applicant.account_status != User.AccountStatus.ACTIVE):
        return False
    OfficeSubscription.objects.get_or_create(office=applicant)
    activate_office_role(applicant, timezone.now())
    row.details = {**row.details, 'applicant_role': applicant.role}
    row.save(update_fields=['details'])
    notify(applicant, 'role_application', 'نقش املاکی فعال شد؛ اشتراک در انتظار پرداخت است',
           f'درخواست شمارهٔ {row.pk} — کد دفتر در پیشخوان و پروفایل نمایش داده می‌شود. امکانات پلن پس از تأیید پرداخت فعال می‌شود.',
           '/role-applications', required=True)
    return True


class Command(BaseCommand):
    help = 'کد دفتر را برای حساب‌های موجود فراهم می‌کند و نقش درخواست‌های تأییدشدهٔ قبلی را فعال می‌کند.'

    def handle(self, *args, **options):
        offices = User.objects.filter(
            role=User.Role.AGENCY, office_subscription__isnull=True,
        ).order_by('pk').values_list('pk', flat=True)
        created_count = 0
        for office_id in offices.iterator():
            _, created = OfficeSubscription.objects.get_or_create(office_id=office_id)
            created_count += created
        previous_approvals = RoleApplication.objects.filter(
            kind=RoleApplication.Kind.OFFICE, status=RoleApplication.Status.AWAIT_PAY, reviewed_at__isnull=False,
            applicant__role__in=(User.Role.USER, User.Role.EXPERT),
        ).order_by('pk').values_list('pk', flat=True)
        activated = 0
        for application_id in previous_approvals.iterator():
            try:
                activated += activate_previously_approved_office(application_id)
            except HandoverConflict:
                self.stderr.write(f'درخواست {application_id}: واگذاری پرونده‌های کارشناس نیاز به بررسی دارد.')
        self.stdout.write(f'نقش املاکی فعال‌شده از تأییدهای قبلی: {activated}')
        self.stdout.write(f'کد دفتر ایجادشده: {created_count}')
