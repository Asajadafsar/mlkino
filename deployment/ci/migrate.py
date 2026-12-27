"""Run from a staged release as the mlkino service account."""
from copy import copy
import os
import sys
from time import sleep

import django

sys.path.insert(0, os.getcwd())
django.setup()

from django.db import OperationalError, connection, migrations, models
from django.db.migrations.executor import MigrationExecutor


def connect_with_capacity_retry(database):
    for attempt in range(7):
        try:
            database.ensure_connection()
            return
        except OperationalError as error:
            # libpq can omit the SQLSTATE when the server rejects the initial handshake.
            cause = error.__cause__ or error
            message = str(cause).lower()
            if getattr(cause, 'pgcode', None) != '53300' and not any(text in message for text in (
                'remaining connection slots are reserved', 'too many clients already',
            )):
                raise
            if attempt == 6:
                raise SystemExit('PostgreSQL connection slots are full. Database changes have not started.') from None
            if attempt == 0:
                print('PostgreSQL connection slots are full; waiting up to 30 seconds for an application slot.', flush=True)
            sleep(5)


def allowed_operation(operation):
    if type(operation) is migrations.CreateModel:
        return True
    if type(operation) is not migrations.AddField:
        return False

    # Migration state contains unbound fields. Initialize the column metadata
    # on a copy so the migration executor still receives the original field.
    field = copy(operation.field)
    field.set_attributes_from_name(operation.name)
    return (
        field.concrete
        and field.null
        and not field.db_index
        and not field.unique
        and not field.has_default()
        and field.db_default is models.NOT_PROVIDED
        and not field.generated
    )


def allowed_identity_index_change(migration, operation, state):
    if os.environ.get("MLKINO_PRESERVE_LIVE_STATE") == "1":
        return False
    if (migration.app_label, migration.name) != ('accounts', '0023_allow_verified_shared_national_code'):
        return False
    if type(operation) is not migrations.AlterField or (operation.model_name, operation.name) != ('user', 'national_code'):
        return False
    before = state.models['accounts', 'user'].fields['national_code']
    after = operation.field
    old_path, old_args, old_options = before.deconstruct()[1:]
    new_path, new_args, new_options = after.deconstruct()[1:]
    return (old_path, old_args) == (new_path, new_args) and old_options.pop('unique', False) is True and (
        new_options.pop('db_index', False) is True and old_options == new_options
    )


def main():
    if (
        connection.vendor != "postgresql"
        or connection.settings_dict["NAME"] != "mlkino_db"
        or connection.settings_dict["HOST"] != "127.0.0.1"
        or str(connection.settings_dict["PORT"]) != "5432"
    ):
        raise SystemExit("Production database differs from the configured backup target.")

    connect_with_capacity_retry(connection)
    if sys.argv[1:] == ["--check-connection"]:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        print("Application PostgreSQL connection verified.", flush=True)
        sys.exit(0)

    with connection.cursor() as cursor:
        cursor.execute("SET lock_timeout = '5s'")
        cursor.execute("SET statement_timeout = '60s'")

    executor = MigrationExecutor(connection)
    loader = executor.loader
    loader.check_consistent_history(connection)
    if set(loader.applied_migrations) - set(loader.disk_migrations):
        raise SystemExit("Applied migrations missing from the release. Reconcile the production graph first.")
    conflicts = loader.detect_conflicts()
    if conflicts:
        raise SystemExit(f"Conflicting migrations: {conflicts}")

    targets = loader.graph.leaf_nodes()
    plan = executor.migration_plan(targets)
    for migration, backwards in plan:
        if backwards or not migration.atomic or not migration.operations:
            raise SystemExit(f"Migration requires a reviewed maintenance procedure: {migration}")
        for operation in migration.operations:
            if not allowed_operation(operation) and not allowed_identity_index_change(
                migration, operation, loader.project_state(migration.dependencies),
            ):
                raise SystemExit(f"Migration is outside the automatic allowlist: {migration}: {operation}")
    if sys.argv[1:] == ["--apply"]:
        executor.migrate(targets, plan=plan)
        if MigrationExecutor(connection).migration_plan(targets):
            raise SystemExit("Pending migrations after apply.")
    elif sys.argv[1:] != ["--plan"]:
        raise SystemExit("Expected --plan or --apply")
    print(f"Validated {len(plan)} forward-compatible migrations.", flush=True)


if __name__ == "__main__":
    main()
