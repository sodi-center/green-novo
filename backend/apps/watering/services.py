"""Серверные операции записи факта полива."""

from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.plants.models import Plant

from .models import WateringLog, WateringSchedule, WateringScheduleAdjustment
from .weather_store import rain_forecast


@transaction.atomic
def decide_rain_schedule(schedule_id, plant_id, user, action, expected_date, new_date=None):
    """Решение учителя для ближайшего полива; отметку факта полива не создаём."""
    plant = Plant.objects.select_for_update().get(pk=plant_id)
    schedule = WateringSchedule.objects.select_for_update().get(pk=schedule_id)
    if plant.archived_at or schedule.archived_at or schedule.plant_id != plant.pk:
        raise ValidationError({"detail": "Расписание больше недоступно."})
    if schedule.next_watering_date != expected_date:
        raise ValidationError({"detail": "Дата полива изменилась. Обновите данные."})
    if not rain_forecast(plant, expected_date):
        raise ValidationError({"detail": "Актуальный прогноз дождя недоступен. Обновите данные."})
    result_date = (
        expected_date + timedelta(days=schedule.interval_days) if action == "skip" else new_date
    )
    if result_date is None or result_date <= expected_date or result_date < timezone.localdate():
        raise ValidationError({"new_date": "Выберите дату после ближайшего полива."})
    reason = (WateringScheduleAdjustment.Reason.RAIN_FORECAST if action == "skip"
              else WateringScheduleAdjustment.Reason.RAIN_POSTPONE)
    WateringScheduleAdjustment.objects.create(
        schedule=schedule, actor=user, reason=reason, target_date=expected_date,
        resulting_date=result_date, adjustment_days=(result_date - expected_date).days,
        applied_at=timezone.now(),
    )
    schedule.next_watering_date = result_date
    schedule.save(update_fields=["next_watering_date", "updated_at"])
    return schedule


def _active_logs(plant_id):
    """Действительные факты по растению, включая старые записи без plant_id."""
    return WateringLog.objects.filter(
        Q(plant_id=plant_id) | Q(plant__isnull=True, schedule__plant_id=plant_id),
        archived_at__isnull=True, cancelled_at__isnull=True,
    )


@transaction.atomic
def mark_watered(plant: Plant, user) -> WateringLog:
    """Отметить полив; доступ к растению проверяется вызывающим API.

    Блокировка растения объединяет операции для существующего расписания,
    первого полива и записей из ранее архивированных расписаний.
    """
    # Вид необязателен: не включаем nullable JOIN в запрос с блокировкой PostgreSQL.
    plant = Plant.objects.select_for_update().get(pk=plant.pk)
    if plant.archived_at is not None:
        raise ValidationError({"detail": "Нельзя полить архивированное растение."})

    now = timezone.now()
    last_log = _active_logs(plant.pk).order_by("-watered_at", "-pk").first()
    if last_log is not None and now - last_log.watered_at < timedelta(hours=24):
        raise ValidationError({
            "detail": "Это растение полили недавно.",
            "last_watered_at": last_log.watered_at.isoformat(),
        })

    schedule = WateringSchedule.objects.filter(
        plant_id=plant.pk, archived_at__isnull=True
    ).first()
    first_watering = schedule is None
    if first_watering:
        # Вид и его норма принадлежат справочнику паспортизации; значения
        # отсутствующей нормы нельзя заменять вымышленными значениями.
        species = plant.species
        if species is not None and species.watering_interval_days:
            schedule = WateringSchedule.objects.create(
                plant=plant,
                owner=user,
                norm_source=species,
                interval_days=species.watering_interval_days,
                preferred_watering_time=species.watering_time,
                water_amount_ml=species.watering_norm_ml,
            )

    today = timezone.localdate(now)
    scheduled_date = schedule.next_watering_date if schedule else None
    log_status = (
        WateringLog.Status.OVERDUE
        if scheduled_date is not None and scheduled_date < today
        else WateringLog.Status.NORMAL
    )
    log = WateringLog.objects.create(
        schedule=schedule,
        plant=plant,
        watered_by=user,
        watered_at=now,
        scheduled_next_date=scheduled_date if not first_watering else None,
        planned_water_amount_ml=schedule.water_amount_ml if schedule else None,
        interval_days_at_watering=schedule.interval_days if schedule else None,
        status=log_status,
    )

    # Дата следующего полива и проекция в паспорте обновляются в той же
    # транзакции, что и журнал; при ошибке все изменения откатываются.
    if schedule:
        schedule.last_watered_at = now
        schedule.next_watering_date = today + timedelta(days=schedule.interval_days)
        schedule.save(update_fields=["last_watered_at", "next_watering_date", "updated_at"])
    plant.last_watering_at = now
    plant.save(update_fields=["last_watering_at", "updated_at"])
    return log


@transaction.atomic
def cancel_last_watering(plant: Plant, user, log_id: int, reason: str) -> WateringLog:
    """Отменить последний факт, сохранив аудит и восстановив действующий график."""
    reason = reason.strip()
    if not reason:
        raise ValidationError({"reason": "Укажите причину отмены."})

    # Все операции полива и изменения расписания блокируют растение первым.
    plant = Plant.objects.select_for_update().get(pk=plant.pk)
    if plant.archived_at is not None:
        raise ValidationError({"detail": "Нельзя отменить полив архивированного растения."})
    schedule = WateringSchedule.objects.select_for_update().filter(
        plant_id=plant.pk, archived_at__isnull=True,
    ).first()
    latest = _active_logs(plant.pk).order_by("-watered_at", "-pk").first()
    if latest is None or latest.pk != log_id:
        raise ValidationError({"detail": "Полив уже отменён или не является последним."})

    now = timezone.now()
    latest.cancelled_at = now
    latest.cancelled_by = user
    latest.cancellation_reason = reason
    latest.save(update_fields=["cancelled_at", "cancelled_by", "cancellation_reason", "updated_at"])
    previous = _active_logs(plant.pk).order_by("-watered_at", "-pk").first()
    previous_at = previous.watered_at if previous else None
    plant.last_watering_at = previous_at
    plant.save(update_fields=["last_watering_at", "updated_at"])

    if schedule:
        # Погодная корректировка после ошибочного полива относится к его циклу;
        # не удаляем её из истории, а отмечаем отменённой.
        WateringScheduleAdjustment.objects.filter(
            schedule=schedule, reverted_at__isnull=True, applied_at__gte=latest.watered_at,
            reason__in=[WateringScheduleAdjustment.Reason.HEAT_WAVE,
                        WateringScheduleAdjustment.Reason.RAIN_FORECAST,
                        WateringScheduleAdjustment.Reason.RAIN_POSTPONE],
        ).update(reverted_at=now)
        schedule.last_watered_at = previous_at
        if (latest.schedule_id == schedule.pk and latest.scheduled_next_date is not None
                and latest.interval_days_at_watering == schedule.interval_days):
            schedule.next_watering_date = latest.scheduled_next_date
        else:
            base_date = timezone.localdate(previous_at or schedule.created_at)
            schedule.next_watering_date = base_date + timedelta(days=schedule.interval_days)
        schedule.save(update_fields=["last_watered_at", "next_watering_date", "updated_at"])
    return latest
