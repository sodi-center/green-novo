"""Хранение прогнозов и ограничение возраста данных для расчётов."""

from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from .models import WeatherForecastDay
from .weather import WeatherDay

MAX_AGE = timedelta(days=2)
DEFAULT_LOCATION = (44.7239, 37.7689)
DEFAULT_TIMEZONE = "Europe/Moscow"

# WMO: морось, дождь, ливень и гроза; снег отдельно не считаем дождём.
RAIN_CODES = {51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99}


def rain_forecast(plant, target_date):
    """Свежий прогноз дождя в день полива, только для уличных растений."""
    if not plant or not plant.is_outdoor or not plant.use_weather_forecast or not target_date:
        return None
    if target_date < timezone.localdate():
        return None
    return WeatherForecastDay.objects.filter(
        latitude=plant.latitude, longitude=plant.longitude, timezone_name=DEFAULT_TIMEZONE,
        date=target_date, fetched_at__gte=timezone.now() - MAX_AGE,
        code__in=RAIN_CODES, precipitation_mm__gt=0,
    ).first()


def save_forecast(latitude, longitude, timezone_name, days):
    fetched_at = timezone.now()
    with transaction.atomic():
        for day in days:
            WeatherForecastDay.objects.update_or_create(
                latitude=latitude, longitude=longitude, timezone_name=timezone_name,
                date=day.date,
                defaults={"code": day.code, "temperature_min": day.temperature_min,
                          "temperature_max": day.temperature_max,
                          "temperature_mean": day.temperature_mean,
                          "precipitation_mm": day.precipitation_mm, "fetched_at": fetched_at},
            )


def cached_forecast(latitude, longitude, timezone_name):
    rows = WeatherForecastDay.objects.filter(
        latitude=latitude, longitude=longitude, timezone_name=timezone_name,
        fetched_at__gte=timezone.now() - MAX_AGE,
    ).order_by("date")
    return [WeatherDay(row.date, row.code, row.temperature_min, row.temperature_max,
                       row.temperature_mean, row.precipitation_mm) for row in rows]
