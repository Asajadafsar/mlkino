from secrets import randbelow, token_urlsafe

from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError, transaction

from accounts.models import AgencyExpert, AgencyProfile, ExpertProfile, OfficeSubscription, User
from panel.models import AgencyExpertLink


class Command(BaseCommand):
    help = 'ایجاد یک دفتر و کارشناس آزمایشی مرتبط با رمزهای تصادفی'

    def handle(self, *args, **options):
        office_password, expert_password = token_urlsafe(24), token_urlsafe(24)
        try:
            with transaction.atomic():
                # Keep the fake identities distinct from real accounts and from previous runs.
                office = self.create_account(User.Role.AGENCY, 'مدیر دفتر', office_password)
                expert = self.create_account(User.Role.EXPERT, 'کارشناس', expert_password)
                AgencyProfile.objects.create(
                    manager=office, agency_name=f'دفتر آزمایشی ملکینو {office.pk}', occupancy_type='owner',
                    office_address='نشانی فرضی در قم برای آزمون پنل', office_province='قم', office_city='قم',
                    office_verification_status=User.VerificationStatus.VERIFIED,
                )
                ExpertProfile.objects.create(user=expert, job_title='کارشناس آزمایشی')
                subscription = OfficeSubscription.objects.create(office=office)
                AgencyExpert.objects.create(agency=office, expert=expert)
                AgencyExpertLink.objects.create(agency=office, expert=expert)
        except IntegrityError as exc:
            raise CommandError('حساب‌های آزمایشی ساخته نشدند. دستور را دوباره اجرا کنید.') from exc

        self.stdout.write(f'املاکی آزمایشی | شماره ورود: {office.phone} | رمز عبور: {office_password}')
        self.stdout.write(f'کارشناس همان دفتر | شماره ورود: {expert.phone} | رمز عبور: {expert_password}')
        self.stdout.write(f'کد دفتر: {subscription.collaboration_code}')

    @staticmethod
    def create_account(role, first_name, password):
        for _ in range(50):
            phone = f'090000{randbelow(100000):05d}'
            if not User.objects.filter(phone=phone).exists():
                return User.objects.create_user(
                    phone=phone, password=password, role=role, first_name=first_name,
                    last_name='آزمایشی', email=f'qa-{phone}@example.invalid', province='قم', city='قم',
                    phone_verified=True,
                )
        raise CommandError('شمارهٔ آزاد در بازهٔ آزمایشی پیدا نشد.')
