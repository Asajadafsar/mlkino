from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0021_smsotpreservation")]

    operations = [
        migrations.AddField(
            model_name="officesubscription",
            name="paused_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
