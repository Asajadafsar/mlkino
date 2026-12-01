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
    def run_controller(self, migration, mode):
        connection = MagicMock(vendor="postgresql", settings_dict={
            "NAME": "mlkino_db", "HOST": "127.0.0.1", "PORT": "5432",
        })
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
            runpy.run_path(str(script), run_name="__main__")
        return executor, targets, output.getvalue()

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
