from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers

from .models import WateringLog, WateringSchedule
from .weather_store import rain_forecast


class WateringScheduleSerializer(serializers.ModelSerializer):
    status = serializers.SerializerMethodField()
    rain_warning = serializers.SerializerMethodField()
    weather_adjustment_enabled = serializers.BooleanField(
        source="plant.use_weather_forecast", read_only=True
    )

    class Meta:
        model = WateringSchedule
        fields = [
            "id", "plant", "owner", "norm_source", "interval_days", "preferred_watering_time",
            "notes", "water_amount_ml", "last_watered_at", "next_watering_date", "status",
            "weather_adjustment_enabled", "rain_warning", "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "plant", "owner", "norm_source", "last_watered_at", "next_watering_date",
            "status", "weather_adjustment_enabled", "rain_warning", "created_at", "updated_at",
        ]

    def get_rain_warning(self, schedule):
        forecast = rain_forecast(schedule.plant, schedule.next_watering_date)
        if not forecast:
            return None
        return {"date": forecast.date.isoformat(), "precipitation_mm": forecast.precipitation_mm,
                "fetched_at": forecast.fetched_at.isoformat()}

    def get_status(self, schedule):
        now = timezone.now()
        if schedule.last_watered_at and now - schedule.last_watered_at < timedelta(hours=24):
            return "just_watered"
        if schedule.next_watering_date is None:
            return None
        today = timezone.localdate(now)
        if schedule.next_watering_date < today:
            return "overdue"
        if schedule.next_watering_date == today:
            return "watering_today"
        return "in_schedule"


class ScheduleCreateSerializer(serializers.Serializer):
    plant = serializers.IntegerField(min_value=1)
    interval_days = serializers.IntegerField(min_value=1)
    water_amount_ml = serializers.IntegerField(min_value=0, required=False, allow_null=True)
    preferred_watering_time = serializers.TimeField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True)


class WateringCancelSerializer(serializers.Serializer):
    log_id = serializers.IntegerField(min_value=1)
    reason = serializers.CharField(allow_blank=False, trim_whitespace=True, max_length=2000)


class RainDecisionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["postpone", "skip"])
    expected_date = serializers.DateField()
    new_date = serializers.DateField(required=False)

    def validate(self, data):
        if data["action"] == "postpone" and "new_date" not in data:
            raise serializers.ValidationError({"new_date": "Выберите новую дату полива."})
        if data["action"] == "skip" and "new_date" in data:
            raise serializers.ValidationError({"new_date": "Дата для пропуска не указывается."})
        return data


class WateringLogSerializer(serializers.ModelSerializer):
    plant = serializers.SerializerMethodField()

    def get_plant(self, log):
        return log.plant_id if log.plant_id is not None else (
            log.schedule.plant_id if log.schedule else None
        )

    class Meta:
        model = WateringLog
        fields = [
            "id", "plant", "schedule", "watered_by", "watered_at", "scheduled_next_date",
            "planned_water_amount_ml", "interval_days_at_watering", "status", "created_at",
            "cancelled_at", "cancelled_by", "cancellation_reason",
        ]
        read_only_fields = fields
