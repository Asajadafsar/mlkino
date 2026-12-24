from datetime import datetime, time, timedelta
from unittest.mock import patch
from zoneinfo import ZoneInfo

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from .models import AgencyExpertLink, PropertyRecord


class DashboardCountConsistencyTests(TestCase):
    def setUp(self):
        cache.clear()
        self.agency = User.objects.create_user('09000009717', role='agency')
        self.expert = User.objects.create_user('09000009718', role='expert')
        self.other = User.objects.create_user('09000009719', role='agency')
        self.admin = User.objects.create_superuser('09000009720', 'test-password')
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.expert)
        self.client = APIClient()

    def record(self, *, kind='file', archived=False, created_at=None, foreign=False):
        row = PropertyRecord.objects.create(
            kind=kind, created_by=self.other if foreign else self.expert,
            office=self.other if foreign else self.agency,
            archived_at=timezone.now() if archived else None,
            data={'title': 'آگهی آزمایشی', 'propertyType': 'آپارتمان',
                  'province': 'قم', 'city': 'قم', 'contractType': 'فروش'},
        )
        if created_at is not None:
            PropertyRecord.objects.filter(pk=row.pk).update(created_at=created_at)
        return row

    def data(self, user, **params):
        self.client.force_authenticate(user)
        response = self.client.get('/api/panel/dashboard/estate-overview/', params)
        self.assertEqual(response.status_code, 200, response.data)
        return response.data['data']

    def test_archived_files_do_not_make_summary_four_and_chart_three(self):
        for _ in range(3):
            self.record()
        self.record(archived=True)
        self.record(foreign=True)
        for user, expected in ((self.agency, 3), (self.expert, 3), (self.admin, 4)):
            with self.subTest(role=user.role):
                overview = self.data(user)
                report = self.data(user, report='1', days=30)
                self.assertEqual(overview['counts']['files'], report['counts']['files'])
                self.assertEqual(overview['counts']['files']['recent'], expected)
                self.assertEqual(sum(day['files'] for day in report['timeline']), expected)
                self.assertEqual(sum(day['count'] for day in overview['trend']), expected)

    def test_total_is_distinct_from_recent_but_agrees_between_responses(self):
        for _ in range(3):
            self.record()
        self.record(created_at=timezone.now() - timedelta(days=40))
        self.record(archived=True)
        overview = self.data(self.agency)
        report = self.data(self.agency, report='1')
        expected = {'total': 4, 'recent': 3, 'previous': 1}
        self.assertEqual(overview['counts']['files'], expected)
        self.assertEqual(report['counts']['files'], expected)
        self.assertEqual(sum(day['files'] for day in report['timeline']), 3)

    def test_archived_requests_are_excluded_from_both_periods_and_recent_lists(self):
        active = self.record(kind='request')
        self.record(kind='request', archived=True)
        self.record(kind='request', archived=True, created_at=timezone.now() - timedelta(days=40))
        overview = self.data(self.agency)
        report = self.data(self.agency, report='1')
        expected = {'total': 1, 'recent': 1, 'previous': 0}
        self.assertEqual(overview['counts']['requests'], expected)
        self.assertEqual(report['counts']['requests'], expected)
        self.assertEqual([row['id'] for row in overview['recent_requests']], [active.pk])
        self.assertEqual(sum(day['requests'] for day in report['timeline']), 1)

    def test_thirty_day_boundaries_use_the_same_tehran_calendar_days(self):
        tehran = ZoneInfo('Asia/Tehran')
        now = datetime(2026, 12, 24, 0, 15, tzinfo=tehran)
        start = now.date() - timedelta(days=29)
        with timezone.override(tehran), patch('django.utils.timezone.now', return_value=now):
            self.record(created_at=datetime.combine(start, time.min, tzinfo=tehran))
            self.record(created_at=datetime.combine(now.date(), time.min, tzinfo=tehran))
            self.record(created_at=now)
            self.record(created_at=datetime.combine(start, time.min, tzinfo=tehran) - timedelta(seconds=1))
            self.record(created_at=datetime.combine(start - timedelta(days=30), time.min, tzinfo=tehran))
            self.record(created_at=datetime.combine(start - timedelta(days=30), time.min, tzinfo=tehran) - timedelta(seconds=1))
            for user in (self.agency, self.expert, self.admin):
                with self.subTest(role=user.role):
                    overview = self.data(user)
                    report = self.data(user, report='1', days=30)
                    self.assertEqual(overview['counts']['files'], {'total': 6, 'recent': 3, 'previous': 2})
                    self.assertEqual(report['counts']['files'], overview['counts']['files'])
                    self.assertEqual(len(report['timeline']), 30)
                    self.assertEqual(sum(day['files'] for day in report['timeline']), 3)
                    self.assertEqual(sum(day['count'] for day in overview['trend']), 3)
