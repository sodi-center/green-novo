import re

from django.db import migrations

_WHITESPACE_RE = re.compile(r"\s+")


def canonicalize_species_name(name):
    return _WHITESPACE_RE.sub(" ", name.strip().casefold()).replace("ё", "е")


def populate_canonical_name_keys(apps, schema_editor):
    """Пересчитать ключи видов без объединения или удаления карточек.

    Если канонизация обнажает активные дубли (например, «Берёза» и «Береза»),
    миграция останавливается до какой-либо записи: склеивать такие строки
    автоматически опасно, их ID и связи должен проверить человек.
    """
    Species = apps.get_model("plants", "Species")
    queryset = Species.objects.using(schema_editor.connection.alias)
    rows = list(queryset.order_by("pk"))
    active = {}
    duplicates = []
    keys = {}
    for species in rows:
        key = canonicalize_species_name(species.name)
        keys[species.pk] = key
        if species.archived_at is None:
            if key in active:
                duplicates.append((key, active[key], species.pk))
            else:
                active[key] = species.pk

    if duplicates:
        details = "; ".join(
            f"«{key}»: id {first_id} и {second_id}"
            for key, first_id, second_id in duplicates
        )
        raise RuntimeError(
            "Дубли активных видов после канонизации name_key: "
            f"{details}. Автоматическое объединение не выполняется; "
            "сначала вручную оставьте один активный вид и переведите/архивируйте дубли."
        )

    for species in rows:
        key = keys[species.pk]
        if species.name_key != key:
            queryset.filter(pk=species.pk).update(name_key=key)


class Migration(migrations.Migration):
    dependencies = [
        ("plants", "0008_historyentry_request_historyentry_request_type"),
    ]

    operations = [
        migrations.RunPython(populate_canonical_name_keys, migrations.RunPython.noop),
    ]
