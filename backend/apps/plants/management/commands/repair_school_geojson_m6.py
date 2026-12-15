"""
Ремонт данных, уже импортированных старой версией import_school_geojson (аудит M6).

Команда намеренно не является data migration: она зависит от конкретного слепка
полевых данных школ и должна запускаться осознанно на проде после бэкапа.
По умолчанию работает в dry-run и только показывает план изменений; запись —
только с явным флагом --apply. Ничего не удаляет: виды-дубли архивируются.
"""
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.plants.models import Plant, Species, Status, canonical_species_key

from .import_school_geojson import (
    LAYER_GROUPS,
    LAYER_NAMES,
    SPECIES_SYNONYMS,
    STATUS_REPLACE,
    extract_species_from_comment,
    find_species_by_normalized_key,
    is_stump_comment,
    normalize_species_key,
)

IMPORTED_DESCRIPTION_PREFIXES = tuple(f"{layer_name}." for layer_name in LAYER_NAMES.values())
COMMENT_LABEL = "Комментарий обследования: "
DRY_STATE_LABEL = "состояние при обследовании: сухостой"


def is_imported_description(description):
    """Похоже ли описание на сгенерированное импортом GeoJSON (а не ручную карточку)."""
    return bool(description) and description.startswith(IMPORTED_DESCRIPTION_PREFIXES)


def comment_from_description(description):
    """Достать исходный comment из хвоста place_description импортированной карточки."""
    if not description or COMMENT_LABEL not in description:
        return ""
    comment = description.rsplit(COMMENT_LABEL, 1)[1].strip()
    # build_description всегда добавляет финальную точку после последнего поля.
    # Комментарий — последнее поле в DESCRIPTION_FIELDS, поэтому одна финальная
    # точка является синтаксической, а не частью текста обследования.
    if comment.endswith("."):
        comment = comment[:-1].rstrip()
    return comment


def layer_from_description(description):
    """Восстановить слой импорта по первой фразе описания для group_and_form нового вида."""
    for layer, layer_name in LAYER_NAMES.items():
        if description.startswith(f"{layer_name}."):
            return layer
    return "Tree"


class Command(BaseCommand):
    help = (
        "Ремонт последствий старого GeoJSON-импорта M6: перепривязывает виды-"
        "синонимы к каноническим, исправляет статусы сухостоя/пней и заполняет "
        "species из комментариев. Без --apply только dry-run. Ничего не удаляет: "
        "освободившиеся виды-дубли архивируются."
    )

    def add_arguments(self, parser):
        mode = parser.add_mutually_exclusive_group()
        mode.add_argument(
            "--apply",
            action="store_true",
            help="Записать изменения в БД. Без флага — только показать план (dry-run).",
        )
        mode.add_argument(
            "--dry-run",
            action="store_true",
            help="Явно запустить dry-run (поведение по умолчанию).",
        )

    def handle(self, *args, **options):
        apply_changes = options["apply"]
        replacement = Status.objects.filter(name=STATUS_REPLACE).first()
        if replacement is None:
            raise CommandError(
                f"В справочнике нет статуса «{STATUS_REPLACE}». "
                "Сначала выполните: python manage.py seed_plants_reference"
            )

        with transaction.atomic():
            species_stats = self.repair_species_synonyms(apply_changes)
            status_stats = self.repair_terminal_statuses(replacement, apply_changes)
            comment_stats = self.repair_comment_species(apply_changes)
            if not apply_changes:
                # Dry-run не должен оставлять даже случайных side effects от
                # вложенных операций. В коде ниже записей нет, но rollback здесь
                # делает контракт явным и защищает при будущих правках.
                transaction.set_rollback(True)

        mode = "APPLY" if apply_changes else "DRY-RUN"
        self.stdout.write(self.style.SUCCESS(f"Ремонт M6 завершён ({mode})."))
        self.stdout.write(
            "Виды-синонимы: перепривязано растений {moved}, заархивировано дублей {archived}, "
            "пропущено пар без канонического вида {missing}.".format(**species_stats)
        )
        self.stdout.write(
            "Терминальные статусы: исправлено растений {updated} "
            "(сухостой {dry}, пни {stumps}).".format(**status_stats)
        )
        self.stdout.write(
            "Виды из комментариев: заполнено растений {updated}, создано новых видов {created}."
            .format(**comment_stats)
        )
        if not apply_changes:
            self.stdout.write("Изменения НЕ записаны. Для применения: добавьте --apply.")

    def repair_species_synonyms(self, apply_changes):
        """Перепривязать растения с видов-синонимов на канонические виды справочника."""
        stats = {"moved": 0, "archived": 0, "missing": 0}
        all_species = list(Species.objects.order_by("id"))
        for source_key, canonical_key in SPECIES_SYNONYMS.items():
            canonical = find_species_by_normalized_key(canonical_key)
            if canonical is None:
                self.stdout.write(
                    self.style.WARNING(
                        f"  Нет канонического вида для ключа «{canonical_key}» — "
                        f"синоним «{source_key}» пропущен. Запустите seed_plants_reference."
                    )
                )
                stats["missing"] += 1
                continue

            sources = [
                species
                for species in all_species
                if species.id != canonical.id
                and normalize_species_key(species.name) == source_key
            ]
            for source in sources:
                plants = Plant.objects.filter(species=source)
                count = plants.count()
                self.stdout.write(
                    f"  Вид «{source.name}» -> «{canonical.name}»: растений {count}."
                )
                stats["moved"] += count
                if apply_changes:
                    plants.update(species=canonical, updated_at=timezone.now())
                    if source.archived_at is None:
                        source.archive()
                        stats["archived"] += 1
                elif source.archived_at is None:
                    stats["archived"] += 1
        return stats

    def repair_terminal_statuses(self, replacement, apply_changes):
        """Вернуть «Требуется замена» сухостою и пням, независимо от повреждений."""
        stats = {"updated": 0, "dry": 0, "stumps": 0}
        plants = (
            Plant.objects.filter(archived_at__isnull=True)
            .exclude(status=replacement)
            .order_by("id")
        )
        for plant in plants.iterator():
            description = plant.place_description or ""
            if not is_imported_description(description):
                continue
            normalized_description = description.casefold().replace("ё", "е")
            is_dry = DRY_STATE_LABEL in normalized_description
            is_stump = is_stump_comment(comment_from_description(description))
            if not (is_dry or is_stump):
                continue
            stats["updated"] += 1
            stats["dry"] += int(is_dry)
            stats["stumps"] += int(is_stump)
            self.stdout.write(
                f"  Растение #{plant.id} «{plant.name}»: статус -> «{STATUS_REPLACE}»."
            )
            if apply_changes:
                plant.status = replacement
                plant.save(update_fields=["status", "updated_at"])
        return stats

    def repair_comment_species(self, apply_changes):
        """Заполнить species=None из меток «Вид: ...» и коротких ботанических комментариев."""
        stats = {"updated": 0, "created": 0}
        species_cache = {}
        planned_species_keys = set()
        plants = (
            Plant.objects.filter(archived_at__isnull=True, species__isnull=True)
            .order_by("id")
        )
        for plant in plants.iterator():
            description = plant.place_description or ""
            if not is_imported_description(description):
                continue
            species_name = extract_species_from_comment(comment_from_description(description))
            if not species_name:
                continue

            species = self.resolve_repair_species(
                species_name, layer_from_description(description), species_cache
            )
            would_create_species = species is None
            if would_create_species and apply_changes:
                species = self.create_repair_species(
                    species_name, layer_from_description(description), species_cache
                )
            if would_create_species:
                # В dry-run это планируемое создание, в --apply — фактическое.
                # Несколько растений одного нового вида считаются одним созданием.
                normalized_species_key = normalize_species_key(species_name)
                if normalized_species_key not in planned_species_keys:
                    planned_species_keys.add(normalized_species_key)
                    stats["created"] += 1
            if species is None:
                # В dry-run вид ещё не создан, но растение всё равно считается планом к изменению.
                self.stdout.write(
                    f"  Растение #{plant.id} «{plant.name}»: species = «{species_name}» "
                    "(вид будет создан)."
                )
            else:
                self.stdout.write(
                    f"  Растение #{plant.id} «{plant.name}»: species = «{species.name}»."
                )
            stats["updated"] += 1
            if apply_changes:
                plant.species = species
                plant.save(update_fields=["species", "updated_at"])
        return stats

    def resolve_repair_species(self, species_name, layer, cache):
        """Тот же контракт матчинга, что у импорта, но без создания вида."""
        del layer  # слой нужен только при создании; оставлен в сигнатуре явно
        exact_key = canonical_species_key(species_name)
        if exact_key in cache:
            return cache[exact_key]
        normalized = normalize_species_key(species_name)
        canonical_key = SPECIES_SYNONYMS.get(normalized)
        species = None
        if canonical_key:
            species = find_species_by_normalized_key(canonical_key)
        if species is None:
            species = Species.objects.filter(
                name_key=exact_key, archived_at__isnull=True
            ).first()
        if species is None:
            species = find_species_by_normalized_key(normalized)
        cache[exact_key] = species
        return species

    def create_repair_species(self, species_name, layer, cache):
        """Создать вид из комментария с теми же осторожными значениями, что при импорте."""
        species = Species.objects.create(
            name=species_name.strip(),
            group_and_form=LAYER_GROUPS.get(layer, ""),
            watering_note=(
                "Вид восстановлен из комментария полевого обследования — "
                "нормы полива не заданы."
            ),
        )
        cache[canonical_species_key(species_name)] = species
        self.stdout.write(f"  Создан вид из комментария: {species.name} (слой {layer})")
        return species
