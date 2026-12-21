from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("watering", "0008_active_weather_adjustment_constraint"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="wateringscheduleadjustment",
            name="actor",
            field=models.ForeignKey(
                blank=True, null=True, on_delete=django.db.models.deletion.PROTECT,
                related_name="watering_schedule_adjustments", to=settings.AUTH_USER_MODEL,
                verbose_name="Кто изменил расписание",
            ),
        ),
        migrations.AlterField(
            model_name="wateringscheduleadjustment",
            name="reason",
            field=models.CharField(
                choices=[("heat_wave", "Жара"), ("rain_forecast", "Дождь"),
                         ("rain_postpone", "Перенос из-за дождя"),
                         ("manual_override", "Ручная корректировка")], max_length=32,
            ),
        ),
    ]
