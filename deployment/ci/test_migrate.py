import contextlib
from importlib import import_module
from importlib.util import find_spec
import io
from pathlib import Path
import runpy
import sys
import unittest
from unittest.mock import MagicMock, patch


@unittest.skipUnless(find_spec("django"), "Run with the project Django environment")
class MigrationControllerTests(unittest.TestCase):
    def test_preserved_release_rejects_uniqueness_relaxation_in_plan_and_apply(self):
        module = import_module("accounts.migrations.0023_allow_verified_shared_national_code")
        migration = module.Migration("0023_allow_verified_shared_national_code", "accounts")
        with patch.dict("os.environ", {"MLKINO_PRESERVE_LIVE_STATE": "1"}):
            for mode in ("--plan", "--apply"):
                with self.subTest(mode=mode), self.assertRaisesRegex(SystemExit, "outside the automatic allowlist"):
                    self.run_controller(migration, mode)

    def run_controller(self, migration, mode, connection_outcomes=None):
        connection = MagicMock(vendor="postgresql", settings_dict={
            "NAME": "mlkino_db", "HOST": "127.0.0.1", "PORT": "5432",
        })
        if connection_outcomes is not None:
            connection.ensure_connection.side_effect = connection_outcomes
        executor = MagicMock()
        targets = [("accounts", migration.name)]
        executor.loader.graph.leaf_nodes.return_value = targets
        executor.loader.detect_conflicts.return_value = {}
        executor.migration_plan.side_effect = [[(migration, False)], []]
        script = Path(__file__).with_name("migrate.py")
        output = io.StringIO()
        with patch("django.setup"), patch("django.db.connection", connection), patch(
            "django.db.migrations.executor.MigrationExecutor", return_value=executor,
        ), patch.object(sys, "path", sys.path.copy()), patch.object(sys, "argv", [str(script), mode]), (
            contextlib.redirect_stdout(output)
        ):
            try:
                runpy.run_path(str(script), run_name="__main__")
            except SystemExit as error:
                if mode != "--check-connection" or error.code != 0:
                    raise
        return executor, targets, output.getvalue()

    def test_featured_ledger_only_creates_new_tables_and_passes_preservation_guard(self):
        module = import_module("panel.migrations.0015_propertypromotionpayment_propertypromotion_and_more")
        migration = module.Migration("0015_propertypromotionpayment_propertypromotion_and_more", "panel")
        self.assertEqual([type(op).__name__ for op in migration.operations], ['CreateModel', 'CreateModel'])
        with patch.dict("os.environ", {"MLKINO_PRESERVE_LIVE_STATE": "1"}):
            for mode in ('--plan', '--apply'):
                with self.subTest(mode=mode):
                    self.run_controller(migration, mode)

    def test_existing_office_migration_passes_plan_and_apply_with_unbound_field(self):
        module = import_module("accounts.migrations.0022_officesubscription_paused_at")
        migration = module.Migration("0022_officesubscription_paused_at", "accounts")
        field = migration.operations[0].field
        self.assertFalse(hasattr(field, "concrete"))

        for mode in ("--plan", "--apply"):
            with self.subTest(mode=mode):
                executor, targets, output = self.run_controller(migration, mode)
                self.assertIn("Validated 1 forward-compatible migrations.", output)
                self.assertFalse(hasattr(field, "concrete"))
                if mode == "--apply":
                    executor.migrate.assert_called_once_with(targets, plan=[(migration, False)])
                else:
                    executor.migrate.assert_not_called()

    def test_profile_review_office_migration_is_allowed(self):
        with patch.dict("os.environ", {"DJANGO_SETTINGS_MODULE": "mlkino.test_settings"}):
            module = import_module("accounts.migrations.0027_profile_review_office")
        migration = module.Migration("0027_profile_review_office", "accounts")
        executor, _, output = self.run_controller(migration, "--plan")
        self.assertIn("Validated 1 forward-compatible migrations.", output)
        executor.migrate.assert_not_called()

    def test_non_column_and_unsafe_additions_still_require_review(self):
        from django.db import migrations, models

        fields = (
            models.ManyToManyField("accounts.User", null=True),
            models.DateTimeField(),
            models.DateTimeField(null=True, db_index=True),
            models.DateTimeField(null=True, unique=True),
            models.DateTimeField(null=True, default=None),
            models.IntegerField(null=True, db_default=0),
        )
        for field in fields:
            with self.subTest(field=field):
                migration = migrations.Migration("unsafe", "accounts")
                migration.operations = [migrations.AddField("officesubscription", "unsafe", field)]
                with self.assertRaisesRegex(SystemExit, "outside the automatic allowlist"):
                    self.run_controller(migration, "--plan")

    def test_capacity_retries_before_any_migration_or_backup(self):
        from django.db import OperationalError

        module = import_module("accounts.migrations.0022_officesubscription_paused_at")
        migration = module.Migration("0022_officesubscription_paused_at", "accounts")
        saturation = OperationalError("remaining connection slots are reserved for non-replication superuser connections")
        with patch("time.sleep") as wait:
            executor, _, output = self.run_controller(migration, "--plan", [saturation, None])
            self.assertIn("waiting up to 30 seconds", output)
            self.assertIn("Validated 1 forward-compatible migrations.", output)
            executor.migrate.assert_not_called()
            wait.assert_called_once_with(5)
        with patch("time.sleep") as wait:
            with self.assertRaisesRegex(SystemExit, "connection slots are full"):
                self.run_controller(migration, "--apply", [saturation] * 7)
            self.assertEqual(wait.call_count, 6)
        with patch("time.sleep") as wait:
            with self.assertRaisesRegex(OperationalError, "password authentication failed"):
                self.run_controller(migration, "--plan", [OperationalError("password authentication failed")])
            wait.assert_not_called()

    def test_connection_only_preflight_leaves_migrations_untouched(self):
        module = import_module("accounts.migrations.0022_officesubscription_paused_at")
        migration = module.Migration("0022_officesubscription_paused_at", "accounts")
        executor, _, output = self.run_controller(migration, "--check-connection")
        self.assertIn("Application PostgreSQL connection verified.", output)
        executor.migration_plan.assert_not_called()
        executor.migrate.assert_not_called()
