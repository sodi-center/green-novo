"""
Импорт полевых данных школ (обследование зелёных насаждений) из GeoJSON-экспортов.

Источник данных — полевые обследования территорий школ (мобильное приложение
паспортизации, экспорт слоёв export_Tree/Bush/Hedge/Flower/VertGreen/TreeShrubArray).
Координаты в EPSG:3857 (Web Mercator, метры) — конвертируются в WGS84.

Почему сразу published: данные собраны самими школами в полевых обследованиях
и являются первичным фактом платформы, а не пользовательским контентом —
модерация карточек для них не требуется (решение для демо-витрины,
декабрь 2026). Фото в данных нет — импортируются только точки и атрибутика.

planting_date: точная дата посадки в данных отсутствует (plantYear всегда пуст,
возраст задан диапазонами вида «20-40 лет» — угадывать не допустимо). Поэтому
записывается дата полевого обследования (creationDate): растение заведомо
существовало на этот момент. Это documented-компромисс, а не выдуманная дата.

Уничтоженные/удалённые объекты (isDestroyed/isDeleted = 1) пропускаются:
физически их на территории нет, на карте они были бы фантомами.
"""
import json
import math
import re
import zipfile
from datetime import datetime
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import School
from apps.plants.models import Plant, PublicationStatus, Species, Status, canonical_species_key

WEB_MERCATOR_R = 6378137.0

# Округление координат для хранения: 7 знаков ≈ 1 см. Это не влияет на
# точность карты, но позволяет различать два реально разных объекта, которые
# полевой GPS записал в нескольких сантиметрах друг от друга.
COORD_DIGITS = 7

# Ключ дедупликации — школа + координатная ячейка с округлением до 5 знаков
# (~1 м). Название в ключ не входит: вид/имя — атрибут наблюдения и может
# уточняться при повторном обследовании, а физическая точка остаётся той же.
# Внутри ячейки выбирается ближайшая ещё не занятая в этом прогоне карточка:
# округление до метра поглощает шум повторного GPS-замера, но не перезаписывает
# соседние разные растения на расстоянии десятков сантиметров.
DEDUP_COORD_DIGITS = 5
DEDUP_COORD_STEP = 10 ** -DEDUP_COORD_DIGITS
DEDUP_COORD_HALF_STEP = DEDUP_COORD_STEP / 2
# Полностью совпавшие точки (с учётом сантиметрового хранения) считаются тем же
# объектом даже если уже были обновлены в этом прогоне — это защита от дублей
# одинаковой строки в исходной выгрузке.
EXACT_CLAIM_TOLERANCE_M = 0.02

LAYER_NAMES = {
    "Tree": "Дерево",
    "Bush": "Кустарник",
    "Hedge": "Живая изгородь",
    "Flower": "Цветник",
    "VertGreen": "Вертикальное озеленение",
    "TreeShrubArray": "Древесно-кустарный массив",
}

LAYER_GROUPS = {
    "Tree": "Дерево",
    "Bush": "Кустарник",
    "Hedge": "Кустарник, живая изгородь",
    "Flower": "Цветы",
    "VertGreen": "Лианы, вертикальное озеленение",
    "TreeShrubArray": "Древесно-кустарный массив",
}

# Не пустые значения атрибутики попадают в описание места карточки.
# Порядок списка = порядок в тексте описания.
DESCRIPTION_FIELDS = [
    ("plantType", "Тип посадки"),
    ("treeHeight", "Высота, м"),
    ("bushHeight", "Высота, м"),
    ("height", "Высота, м"),
    ("vertGreenHeight", "Высота, м"),
    ("stemDiameter", "Диаметр ствола, см"),
    ("crownDiameter", "Диаметр кроны, м"),
    ("trunkHeight", "Высота ствола, м"),
    ("stemCount", "Число стволов"),
    ("age", "Возраст"),
    ("ageLevel", "Возрастное состояние"),
    ("tier", "Ярус"),
    ("bushCount", "Кустов в изгороди"),
    ("plantCount", "Число растений"),
    ("length", "Длина, м"),
    ("width", "Ширина, м"),
    ("flowerArea", "Площадь, м²"),
    ("arrayArea", "Площадь массива, м²"),
    ("stateCategory", "Состояние при обследовании"),
    ("plantDamages", "Повреждения"),
    ("growthFeatures", "Особенности роста"),
    ("comment", "Комментарий обследования"),
]

STATUS_HEALTHY = "Здоровое"
STATUS_NEEDS_CARE = "Нужен уход"
STATUS_REPLACE = "Требуется замена"

# Категории состояния из полевых обследований → статус карточки.
# «Сухостой» — мертвое дерево: «Здоровое» ему ставить нельзя, оно кандидат на замену.
STATE_TO_STATUS = {
    "сухостой": STATUS_REPLACE,
    "усыхающие": STATUS_NEEDS_CARE,
    "сильно ослабленные": STATUS_NEEDS_CARE,
    "ослабленные": STATUS_NEEDS_CARE,
}

# Явные ботанические синонимы из полевых выгрузок → нормализованное каноническое
# название в справочнике Species. Таблица нужна потому, что после удаления
# скобок/латиницы такие пары не совпадают даже подстрокой:
#   «Робиния ложноакациевая» = Robinia pseudoacacia = «Акация белая (робиния)»;
#   «Лириодендрон тюльпановый» = Liriodendron tulipifera = «Тюльпановое дерево».
# Ключи и значения записаны уже после normalize_species_key. Не добавлять сюда
# сорта/гибриды без подтверждения куратора справочника: ошибочный синоним хуже
# нового неопределённого вида, потому что молча перепривязывает карточки.
SPECIES_SYNONYMS = {
    "робиния ложноакациевая": "акация белая робиния",
    "робиния лжеакация": "акация белая робиния",
    "лириодендрон тюльпановый": "тюльпановое дерево",
}

LAYER_FILE_RE = re.compile(r"^export_([A-Za-z]+)_\d{4}-\d{2}-\d{2}.*\.geojson$")
LATIN_RE = re.compile(r"[A-Za-z]+")
SPECIES_SPACE_RE = re.compile(r"\s+")
COMMENT_SPECIES_RE = re.compile(
    r"(?:^|[\n;.]\s*)вид\s*[:：\-–—]\s*([^;.\n,]+)", re.IGNORECASE
)
COMMENT_SPECIES_CHARS_RE = re.compile(r"^[А-Яа-яЁёA-Za-z×()\s-]+$")
NON_SPECIES_COMMENT_MARKERS = (
    "пень",
    "не определ",
    "неопредел",
    "неизвест",
    "вид не",
    "нет вида",
    "удален",
    "выруб",
    "повреж",
    "сломан",
    "состояние",
    "требует",
    "замен",
    "рядом",
    "около",
)


def web_mercator_to_lonlat(x, y):
    """EPSG:3857 (метры) → (широта, долгота) WGS84. Стандартная инверсия Меркатора."""
    lon = math.degrees(x / WEB_MERCATOR_R)
    lat = math.degrees(2.0 * math.atan(math.exp(y / WEB_MERCATOR_R)) - math.pi / 2.0)
    return lat, lon


def geometry_center(geometry):
    """
    Единая точка объекта в EPSG:3857: Point — как есть, LineString — середина
    вершин, Polygon — центроид внешнего кольца (без замыкающей вершины).
    """
    if not geometry:
        return None
    gtype = geometry.get("type")
    coords = geometry.get("coordinates")
    if gtype == "Point" and coords:
        return coords[0], coords[1]
    if gtype == "LineString" and coords:
        xs = [c[0] for c in coords]
        ys = [c[1] for c in coords]
        return sum(xs) / len(xs), sum(ys) / len(ys)
    if gtype == "Polygon" and coords and coords[0]:
        ring = coords[0]
        if len(ring) > 1 and ring[0] == ring[-1]:
            ring = ring[:-1]
        xs = [c[0] for c in ring]
        ys = [c[1] for c in ring]
        return sum(xs) / len(xs), sum(ys) / len(ys)
    return None


def normalize_species_key(name):
    """
    Импортный ключ сопоставления вида: очистка разметки GeoJSON, затем canonical_species_key.

    Базовая канонизация (края/повторные пробелы, Unicode-регистр, ё≈е) не
    дублируется здесь и берётся из модели Species. Дальше удаляется только
    специфичный для полевых выгрузок шум: скобки как знаки препинания (русское
    народное уточнение внутри сохраняется), латиница, знак гибрида и пунктуация.
    """
    value = str(name)
    value = value.replace("(", " ").replace(")", " ")
    value = LATIN_RE.sub(" ", value)
    value = value.replace("×", " ")
    value = re.sub(r"[,;:.]+", " ", value)
    return canonical_species_key(value).strip(" -–—")


def species_reverse_substring_match(needle, candidate, min_length=5):
    """
    Совпадение подстрокой в любую сторону после нормализации.

    Порог min_length отсекает короткие родовые слова вроде «дуб»/«ива», где
    подстрочный матч почти всегда ботанически недоказуем. Точное равенство
    проверяется отдельно и этим порогом не ограничивается.
    """
    if not needle or not candidate or needle == candidate:
        return False
    shorter, longer = sorted((needle, candidate), key=len)
    return len(shorter) >= min_length and shorter in longer


def species_substring_score(needle, candidate):
    """
    Score подстрочного совпадения: сначала направление, затем длина совпадения.

    Более доказуемое направление — когда входное название длиннее и содержит
    справочное («Клён полевой краснолистный» содержит «Клён полевой»). Если же
    входное название короче справочного («Сосна» внутри «Сосна чёрная»), любые
    такие кандидаты имеют одинаковую доказуемость независимо от длины их полного
    названия: близость длин здесь не является ботаническим доказательством, а
    несколько равных кандидатов ниже отклоняются как неоднозначные.
    """
    if not species_reverse_substring_match(needle, candidate):
        return None
    if candidate in needle:
        return (1, len(candidate))
    return (0, len(needle))


def find_species_by_normalized_key(normalized_key):
    """
    Найти активный вид по нормализованному названию.

    Сначала только точное равенство нормализованных ключей, затем обратное
    подстрочное совпадение. Если лучших подстрочных кандидатов несколько с
    одинаковым score, матч считается неоднозначным и вид не выбирается — лучше
    создать неопределённый импортированный вид, чем молча привязать карточки
    к неправильному растению.
    """
    if not normalized_key:
        return None
    rows = list(Species.objects.filter(archived_at__isnull=True).order_by("id"))

    exact = []
    substring = []
    for species in rows:
        candidate_key = normalize_species_key(species.name)
        if candidate_key == normalized_key:
            exact.append(species)
            continue
        score = species_substring_score(normalized_key, candidate_key)
        if score is not None:
            substring.append((species, score))

    if exact:
        # При нормализации могут сойтись «Вид» и «Вид (уточнение)». Короткое
        # каноническое имя предпочтительнее; id делает выбор детерминированным.
        return min(exact, key=lambda obj: (len(obj.name), obj.id))

    if not substring:
        return None
    best_score = max(score for _, score in substring)
    best = [species for species, score in substring if score == best_score]
    return best[0] if len(best) == 1 else None


def clean_species_candidate(value):
    """Убрать служебную пунктуацию по краям фрагмента вида из комментария."""
    return SPECIES_SPACE_RE.sub(" ", str(value)).strip(" \t\r\n.,;:()")


def plausible_comment_species(candidate, allow_single_word=False):
    """
    Консервативная проверка, что комментарий действительно похож на название вида.

    Для явной метки «Вид: ...» разрешено однословное название. Для комментария
    без метки требуется минимум два слова — так «Размарин лекарственный»
    извлекается, а служебные «Пень», «Сломан», «Не определён» не превращаются
    в виды справочника.
    """
    candidate = clean_species_candidate(candidate)
    if not candidate or len(candidate) > 80:
        return False
    normalized = canonical_species_key(candidate)
    if any(marker in normalized for marker in NON_SPECIES_COMMENT_MARKERS):
        return False
    if not allow_single_word and re.search(
        r"\b(на|в|во|у|от|до|по|за|под|над|возле)\b", normalized
    ):
        return False
    if not COMMENT_SPECIES_CHARS_RE.fullmatch(candidate):
        return False
    words = [word for word in re.split(r"[\s-]+", candidate) if word.strip("()")]
    if not words or len(words) > 4:
        return False
    if len(words) == 1 and not allow_single_word:
        return False
    return all(len(word.strip("()")) >= 2 for word in words)


def extract_species_from_comment(comment):
    """
    Извлечь вид из комментария, когда основные поля kind/kinds пустые.

    Основной контракт — простая метка «Вид: Спирея кантонская». Дополнительно
    поддержан зафиксированный аудитом формат, когда весь короткий комментарий
    является ботаническим названием («Размарин лекарственный»). Длинные или
    содержательные комментарии не угадываем — ложный вид хуже species=None.
    """
    if not comment or not str(comment).strip():
        return None
    text = str(comment).strip()
    match = COMMENT_SPECIES_RE.search(text)
    if match:
        candidate = clean_species_candidate(match.group(1))
        if plausible_comment_species(candidate, allow_single_word=True):
            return candidate
        return None
    candidate = clean_species_candidate(text)
    if plausible_comment_species(candidate, allow_single_word=False):
        return candidate
    return None


def is_stump_comment(comment):
    """Комментарий обследования указывает, что объект — пень, а не живое растение."""
    if not comment:
        return False
    return re.search(r"\bпень\b", str(comment).casefold()) is not None


def parse_creation_date(raw):
    """Дата обследования вида «28.08.2026 11:20:00» → aware datetime или None."""
    if not raw:
        return None
    for fmt in ("%d.%m.%Y %H:%M:%S", "%d.%m.%Y %H:%M", "%d.%m.%Y"):
        try:
            return timezone.make_aware(datetime.strptime(raw.strip(), fmt))
        except ValueError:
            continue
    return None


def layer_from_filename(filename):
    match = LAYER_FILE_RE.match(Path(filename).name)
    if match:
        return match.group(1)
    return None


def collect_geojson_sources(path):
    """
    Источники geojson: папка (рекурсивно) или zip-архив (читается в память).
    Возвращает список (слой, имя_файла, распарсенный FeatureCollection).
    """
    sources = []
    path = Path(path)
    entries = []  # (filename, bytes)

    if path.is_file() and zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as archive:
            for info in archive.namelist():
                if info.endswith(".geojson") and "__MACOSX" not in info:
                    entries.append((Path(info).name, archive.read(info)))
    elif path.is_dir():
        for file in sorted(path.rglob("*.geojson")):
            if "__MACOSX" not in file.parts:
                entries.append((file.name, file.read_bytes()))
    else:
        raise CommandError(f"Путь не найден или не является папкой/zip: {path}")

    if not entries:
        raise CommandError(f"В {path} не найдено ни одного .geojson файла.")

    for filename, raw in entries:
        layer = layer_from_filename(filename)
        if layer is None:
            # Слой не распознан по имени — пропускаем с записью в отчёт.
            sources.append((None, filename, None))
            continue
        data = json.loads(raw.decode("utf-8"))
        sources.append((layer, filename, data))
    return sources


def extract_species_name(properties):
    """
    Вид из полей kind (деревья) / kinds (кусты, изгороди). Составные — первый вид.

    Если основное поле пустое, часть полевых бригад вписывала вид в комментарий
    («Вид:Спирея кантонская» или просто «Размарин лекарственный») — используем
    консервативное извлечение оттуда вместо потери species.
    """
    raw = properties.get("kind") or properties.get("kinds")
    if raw and str(raw).strip():
        raw = str(raw).strip()
        first = raw.split(";")[0].strip()
        return first, raw
    comment_species = extract_species_from_comment(properties.get("comment"))
    if comment_species:
        return comment_species, None
    return None, None


def build_description(properties, layer, full_kinds):
    """Описание места из непустых атрибутов обследования."""
    parts = []
    if full_kinds and ";" in full_kinds:
        parts.append(f"Виды в посадке: {full_kinds}")
    for field, label in DESCRIPTION_FIELDS:
        value = properties.get(field)
        if value is None:
            continue
        if isinstance(value, str):
            value = value.strip()
            if not value:
                continue
        parts.append(f"{label}: {value}")
    header = LAYER_NAMES.get(layer, layer)
    if not parts:
        return f"{header}. Импортировано из полевых данных школы, атрибутика не заполнена."
    return f"{header}. " + ". ".join(parts) + "."


def resolve_status_name(properties):
    """
    Статус состояния карточки по категории состояния, признаку пня и повреждениям.

    «Сухостой» и пень — терминальные состояния и проверяются раньше повреждений:
    мёртвое дерево с повреждениями является кандидатом на замену, а не объектом
    ухода/полива.
    """
    state = properties.get("stateCategory")
    state_status = None
    if state and str(state).strip():
        state_status = STATE_TO_STATUS.get(str(state).strip().casefold())
    if state_status == STATUS_REPLACE:
        return STATUS_REPLACE
    if is_stump_comment(properties.get("comment")):
        return STATUS_REPLACE

    damages = properties.get("plantDamages")
    if damages and str(damages).strip():
        return STATUS_NEEDS_CARE
    if state_status:
        return state_status
    return STATUS_HEALTHY


def build_plant_name(species_name, layer, feature_id):
    """Название карточки: вид, если известен, иначе типовое с номером объекта обследования."""
    if species_name:
        return species_name
    base = LAYER_NAMES.get(layer, "Растение")
    return f"{base} №{feature_id}"


def dedup_coord_cell(lat, lon):
    """Координатная ячейка дедупликации (~1 м): округление до 5 знаков."""
    return round(lat, DEDUP_COORD_DIGITS), round(lon, DEDUP_COORD_DIGITS)


def plant_distance_m(plant, lat, lon):
    """Приблизительное расстояние от карточки до точки в метрах на малых дистанциях."""
    lat_m = (plant.latitude - lat) * 111_320.0
    lon_scale = 111_320.0 * math.cos(math.radians(lat))
    lon_m = (plant.longitude - lon) * lon_scale
    return math.hypot(lat_m, lon_m)


def find_dedup_plant(school, lat, lon, claimed_plant_ids):
    """
    Найти существующую карточку для точки импорта.

    Ключ — школа + ячейка координат с округлением до 5 знаков; name намеренно
    не участвует, потому что имя/вид может уточняться при повторном обследовании.
    Внутри метровой ячейки берётся ближайшая карточка, ещё не занятая другим
    feature текущего прогона. Это важно для пар деревьев одного вида на
    расстоянии сантиметров: грубая ячейка у них одна, но ближайшие координаты и
    claim-set разделяют объекты вместо взаимной перезаписи.

    Заархивированные карточки участвуют в поиске: если ближайшее совпадение в
    архиве, импорт вернёт skip и не создаст фантом поверх решения оператора.
    """
    cell_lat, cell_lon = dedup_coord_cell(lat, lon)
    epsilon = 1e-12
    candidates = list(
        Plant.objects.filter(
            school=school,
            latitude__gte=cell_lat - DEDUP_COORD_HALF_STEP - epsilon,
            latitude__lte=cell_lat + DEDUP_COORD_HALF_STEP + epsilon,
            longitude__gte=cell_lon - DEDUP_COORD_HALF_STEP - epsilon,
            longitude__lte=cell_lon + DEDUP_COORD_HALF_STEP + epsilon,
        ).order_by("id")
    )
    if not candidates:
        return None

    ordered = sorted(candidates, key=lambda plant: (plant_distance_m(plant, lat, lon), plant.id))
    for plant in ordered:
        if plant.id not in claimed_plant_ids:
            return plant

    # Дословный дубль одной и той же строки выгрузки не должен плодить вторую
    # карточку только потому, что первая уже занята claim-set. Допуск очень
    # маленький (2 см) и не сливает разные деревья в 10 см друг от друга.
    nearest = ordered[0]
    if plant_distance_m(nearest, lat, lon) <= EXACT_CLAIM_TOLERANCE_M:
        return nearest
    return None


class Command(BaseCommand):
    help = (
        "Импорт полевых данных школы из GeoJSON-экспортов (слои Tree/Bush/Hedge/"
        "Flower/VertGreen/TreeShrubArray, EPSG:3857) в карточки растений. "
        "Карточки создаются сразу опубликованными: это первичные полевые данные "
        "школ, а не пользовательский контент. Идемпотентно: ключ дедупликации — "
        "школа + координатная ячейка (5 знаков, ~1 м) без названия; повторный "
        "прогон обновляет карточки без дублей. Заархивированные карточки не трогаем. "
        "Требует заполненного справочника статусов (seed_plants_reference)."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "path",
            help="Папка с .geojson-файлами экспорта или zip-архив выгрузки.",
        )
        parser.add_argument(
            "--school",
            required=True,
            help='Название школы, например "Гимназия №4". Существующая школа ищется '
            "точно по имени, затем по вхождению подстроки; иначе создаётся новая.",
        )

    def handle(self, *args, **options):
        statuses = {
            name: Status.objects.filter(name=name).first()
            for name in (STATUS_HEALTHY, STATUS_NEEDS_CARE, STATUS_REPLACE)
        }
        missing = [name for name, obj in statuses.items() if obj is None]
        if missing:
            raise CommandError(
                f"В справочнике нет статусов: {', '.join(missing)}. "
                "Сначала выполните: python manage.py seed_plants_reference"
            )

        school = self.resolve_school(options["school"])
        self.stdout.write(f"Школа: {school.name} (id={school.pk})")

        sources = collect_geojson_sources(options["path"])
        species_cache = {}
        created_species = []
        stats = {}  # layer -> [imported, skipped]
        total_created = total_updated = total_skipped = 0
        claimed_plant_ids = set()  # карточки, уже занятые feature текущего прогона

        with transaction.atomic():
            for layer, filename, data in sources:
                if layer is None:
                    self.stdout.write(
                        self.style.WARNING(f"Пропущен файл (слой не распознан): {filename}")
                    )
                    continue
                layer_stats = stats.setdefault(layer, [0, 0])
                for feature in data.get("features", []):
                    result = self.import_feature(
                        feature,
                        layer,
                        school,
                        statuses,
                        species_cache,
                        created_species,
                        claimed_plant_ids,
                    )
                    if result == "skipped":
                        layer_stats[1] += 1
                        total_skipped += 1
                    else:
                        layer_stats[0] += 1
                        if result == "created":
                            total_created += 1
                        else:
                            total_updated += 1

        self.stdout.write("")
        self.stdout.write(self.style.SUCCESS(f"Импорт завершён для «{school.name}»."))
        for layer in sorted(stats):
            imported, skipped = stats[layer]
            self.stdout.write(f"  {layer}: импортировано {imported}, пропущено {skipped}")
        self.stdout.write(
            f"Создано: {total_created}, обновлено: {total_updated}, пропущено: {total_skipped}."
        )
        if created_species:
            self.stdout.write(f"Новых видов в справочнике: {len(created_species)}:")
            for name in sorted(created_species):
                self.stdout.write(f"  + {name}")

    def resolve_school(self, name):
        school = School.objects.filter(name=name).first()
        if school:
            return school
        matches = list(School.objects.filter(name__icontains=name))
        if len(matches) == 1:
            return matches[0]
        if len(matches) > 1:
            raise CommandError(
                f"По подстроке «{name}» найдено несколько школ — уточните название: "
                + ", ".join(s.name for s in matches)
            )
        school, _ = School.objects.get_or_create(name=name)
        self.stdout.write(f"Создана школа «{name}».")
        return school

    def resolve_species(self, species_name, layer, cache, created_species):
        """
        Вид из справочника: синонимы, канонический ключ, импортный fuzzy-match, затем создание.

        canonical_species_key — единственный ключ дедупликации самого справочника
        Species (края/повторные пробелы, Unicode-регистр, ё≈е). Поверх него импорт
        применяет только GeoJSON-специфичное сопоставление #63: явные ботанические
        синонимы, очистку скобок/латиницы и консервативный подстрочный матч.
        """
        if not species_name:
            return None
        exact_key = canonical_species_key(str(species_name))
        if exact_key in cache:
            return cache[exact_key]

        normalized = normalize_species_key(species_name)
        species = None

        canonical_key = SPECIES_SYNONYMS.get(normalized)
        if canonical_key:
            species = find_species_by_normalized_key(canonical_key)
            if species is not None:
                self.stdout.write(
                    f"  Синоним вида «{species_name}» сопоставлен со справочником: "
                    f"{species.name}"
                )

        if species is None:
            species = Species.objects.filter(
                name_key=exact_key, archived_at__isnull=True
            ).first()

        if species is None:
            # Защита для строк, созданных до миграции 0009: их сохранённый
            # name_key может ещё быть старым strip/casefold без сжатия пробелов и ё→е.
            candidates = [
                obj
                for obj in Species.objects.filter(archived_at__isnull=True).order_by("id")
                if canonical_species_key(obj.name) == exact_key
            ]
            species = candidates[0] if candidates else None

        if species is None:
            species = find_species_by_normalized_key(normalized)

        if species is None:
            species = Species.objects.create(
                name=str(species_name).strip(),
                group_and_form=LAYER_GROUPS.get(layer, ""),
                watering_note="Вид импортирован из полевых данных школ — нормы полива не заданы.",
            )
            created_species.append(species.name)
            self.stdout.write(f"  Создан вид: {species.name} (слой {layer})")
        elif canonical_key is None:
            self.stdout.write(f"  Вид сопоставлен со справочником: {species.name}")
        cache[exact_key] = species
        return species

    def import_feature(
        self,
        feature,
        layer,
        school,
        statuses,
        species_cache,
        created_species,
        claimed_plant_ids=None,
    ):
        if claimed_plant_ids is None:
            claimed_plant_ids = set()
        properties = feature.get("properties") or {}
        feature_id = properties.get("_id") or feature.get("id") or "?"

        if properties.get("isDeleted") or properties.get("isDestroyed"):
            return "skipped"

        center = geometry_center(feature.get("geometry"))
        if center is None:
            self.stdout.write(
                self.style.WARNING(f"  Пропуск #{feature_id} ({layer}): нет координат.")
            )
            return "skipped"
        lat, lon = web_mercator_to_lonlat(*center)
        if not (43.0 < lat < 46.5 and 35.0 < lon < 40.5):
            self.stdout.write(
                self.style.WARNING(
                    f"  Внимание: объект #{feature_id} ({layer}) вне ожидаемого региона "
                    f"Новороссийска: {lat:.5f}, {lon:.5f} — импортируем как есть."
                )
            )
        lat = round(lat, COORD_DIGITS)
        lon = round(lon, COORD_DIGITS)

        species_name, full_kinds = extract_species_name(properties)
        species = self.resolve_species(species_name, layer, species_cache, created_species)

        name = build_plant_name(species_name, layer, feature_id)
        planting_date = parse_creation_date(properties.get("creationDate")) or timezone.now()
        status_name = resolve_status_name(properties)

        defaults = {
            "species": species,
            "status": statuses[status_name],
            "place_description": build_description(properties, layer, full_kinds),
            "planting_date": planting_date,
            "is_outdoor": True,
            "publication_status": PublicationStatus.PUBLISHED,
        }
        existing = find_dedup_plant(school, lat, lon, claimed_plant_ids)
        if existing is not None and existing.archived_at is not None:
            self.stdout.write(
                self.style.WARNING(
                    f"  Пропуск #{feature_id} ({layer}): карточка в архиве, не трогаем."
                )
            )
            return "skipped"

        values = {
            **defaults,
            "name": name,
            "latitude": lat,
            "longitude": lon,
        }
        if existing is None:
            plant = Plant.objects.create(school=school, **values)
            created = True
        else:
            plant = existing
            for field, value in values.items():
                setattr(plant, field, value)
            plant.save()
            created = False
        claimed_plant_ids.add(plant.id)
        return "created" if created else "updated"
