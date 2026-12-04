from django.db.models import Q

from panel.settings_api import is_superadmin

from .models import AgencyExpert, RoleApplication, User
from .notices import notify
from .office_availability import office_operations_paused


REVIEW_NOTICE = 'role_application_review'
DECISION_NOTICE = 'role_application'
ADMIN_REVIEWABLE = ~Q(kind=RoleApplication.Kind.EXPERT) | Q(details__office_approved=True)


def application_link(application):
    return f'/role-applications?application={application.pk}'


def pending_reviews(user):
    if not user.is_active or user.account_status != User.AccountStatus.ACTIVE:
        return 0
    queue = RoleApplication.objects.filter(status=RoleApplication.Status.PENDING).exclude(applicant=user)
    if is_superadmin(user):
        return queue.filter(ADMIN_REVIEWABLE).count()
    if user.role == User.Role.AGENCY and not office_operations_paused(user):
        return queue.filter(kind=RoleApplication.Kind.EXPERT, office=user).filter(
            Q(details__office_approved__isnull=True) | Q(details__office_approved=False),
        ).count()
    return 0


def notify_reviewers(application, *, office_approved=False):
    """Send queue notices without including private application documents or review notes."""
    applicant = application.applicant
    admin_recipients = User.objects.filter(
        Q(role=User.Role.SUPER_ADMIN) | Q(is_superuser=True),
        is_active=True, account_status=User.AccountStatus.ACTIVE,
    ).exclude(pk=applicant.pk)
    body = f'درخواست شمارهٔ {application.pk}'
    if applicant.full_name:
        body += f' — {applicant.full_name}'
    link = application_link(application)
    if application.kind == RoleApplication.Kind.EXPERT:
        if office_approved:
            admin_title = 'درخواست کارشناسی آمادهٔ بررسی نهایی است'
            admin_body = f'{body} — دفتر مقصد درخواست را تأیید کرد.'
        else:
            admin_title = 'درخواست جدید تبدیل به کارشناس'
            admin_body = f'{body} — برای بررسی به دفتر مقصد ارسال شد.'
            destination = application.office
            if destination:
                notify(destination, REVIEW_NOTICE, 'درخواست جدید همکاری کارشناس', body, link, required=True)
                admin_recipients = admin_recipients.exclude(pk=destination.pk)
    else:
        admin_title = 'درخواست جدید تبدیل به املاکی'
        admin_body = body
        if applicant.role == User.Role.EXPERT:
            membership = AgencyExpert.objects.filter(
                expert=applicant, is_active=True, agency__role=User.Role.AGENCY, agency__is_active=True,
                agency__account_status=User.AccountStatus.ACTIVE,
            ).select_related('agency').first()
            if membership:
                notify(membership.agency, REVIEW_NOTICE, 'کارشناس دفتر درخواست تبدیل به املاکی داد',
                       f'{body} — درخواست برای بررسی به سوپرادمین ارسال شد.', required=True)
                admin_recipients = admin_recipients.exclude(pk=membership.agency_id)
    for admin in admin_recipients.iterator():
        notify(admin, REVIEW_NOTICE, admin_title, admin_body, link, required=True)
