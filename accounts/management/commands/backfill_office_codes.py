from django.core.management.base import BaseCommand

from accounts.models import OfficeSubscription, User


class Command(BaseCommand):
    help = 'برای حساب‌های املاکی بدون کد، کد همکاری دفتر ایجاد می‌کند.'

    def handle(self, *args, **options):
        offices = User.objects.filter(
            role=User.Role.AGENCY, office_subscription__isnull=True,
        ).values_list('pk', flat=True)
        created_count = 0
        for office_id in offices.iterator():
            _, created = OfficeSubscription.objects.get_or_create(office_id=office_id)
            created_count += created
        self.stdout.write(f'کد دفتر ایجادشده: {created_count}')
