"""
Тесты импорта полевых данных школ из GeoJSON (команда import_school_geojson).

Фикстуры — маленькие inline-FeatureCollection с контрольными объектами,
не реальные выгрузки школ.
"""
import json
import shutil
import tempfile
import zipfile
from pathlib import Path

from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse

from apps.accounts.models import School

from .management.commands.import_school_geojson import (
    find_species_by_normalized_key,
    normalize_species_key,
    species_reverse_substring_match,
    web_mercator_to_lonlat,
)
from .models import Plant, PublicationStatus, Species, Status
from .tests import make_plant, make_reference

# Контрольная точка реальной выгрузки гимназии №4 (EPSG:3857):
# территория школы в Новороссийске.
MERCATOR_X = 4200153.143655391
MERCATOR_Y = 5579397.686625481
EXPECTED_LAT = 44.731803
EXPECTED_LON = 37.730618


def feature(fid, x, y, **properties):
    base = {
        "_id": fid,
        "creationDate": "28.08.2026 11:20:00",
        "isDeleted": 0,
        "isDestroyed": 0,
    }
    base.update(properties)
    return {
        "type": "Feature",
        "id": fid,
        "geometry": {"type": "Point", "coordinates": [x, y]},
        "properties": base,
    }


def write_layer(folder, layer, features):
    path = Path(folder) / f"export_{layer}_2026-11-25-12-31-38.geojson"
    path.write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False),
        encoding="utf-8",
    )
    return path


class ImportCommandTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        # Статусы справочника (seed_plants_reference не вызываем — изолируем тесты).
        cls.healthy, cls.needs_care, cls.species, _ = make_reference()
        cls.replace = Status.objects.create(name="Требуется замена", color="#e53935", order=3)
        cls.acacia = Species.objects.create(
            name="Акация белая (робиния)",
            latin_name="Robinia pseudoacacia",
            watering_interval_days=14,
            watering_norm_ml=12000,
        )
        cls.tulip = Species.objects.create(
            name="Тюльпановое дерево",
            latin_name="Liriodendron tulipifera",
            watering_interval_days=7,
            watering_norm_ml=18000,
        )

    def setUp(self):
        self.folder = tempfile.mkdtemp(prefix="geojson-import-")
        self.addCleanup(shutil.rmtree, self.folder, True)

    def run_import(self, school="Гимназия №4"):
        call_command("import_school_geojson", self.folder, school=school, verbosity=0)

    def tree_features(self):
        return [
            feature(101, MERCATOR_X, MERCATOR_Y, kind="Дуб пушистый", treeHeight=8.3,
                    stemDiameter="14", age="20-40 лет", ageLevel="Взрослое"),
            feature(102, MERCATOR_X + 10, MERCATOR_Y + 10, kind="Неизвестник редкостный",
                    plantDamages="Усыхание концевых побегов"),
            feature(103, MERCATOR_X + 20, MERCATOR_Y + 20, kind=None),
            feature(104, MERCATOR_X + 30, MERCATOR_Y + 30, kind="Дуб пушистый", isDestroyed=1),
        ]

    def test_web_mercator_control_point(self):
        """Конвертация EPSG:3857 → WGS84: контрольная точка гимназии №4 в Новороссийске."""
        lat, lon = web_mercator_to_lonlat(MERCATOR_X, MERCATOR_Y)
        self.assertAlmostEqual(lat, EXPECTED_LAT, places=5)
        self.assertAlmostEqual(lon, EXPECTED_LON, places=5)
        self.assertTrue(44.5 < lat < 44.9)
        self.assertTrue(37.5 < lon < 38.0)

    def test_import_creates_published_plants_with_attributes(self):
        write_layer(self.folder, "Tree", self.tree_features())
        self.run_import()

        school = School.objects.get(name="Гимназия №4")
        plants = Plant.objects.filter(school=school)
        # isDestroyed=1 объект пропущен — физически его нет на территории.
        self.assertEqual(plants.count(), 3)

        oak = plants.get(name="Дуб пушистый")
        self.assertEqual(oak.species, self.species)
        self.assertEqual(oak.status, self.healthy)
        self.assertEqual(oak.publication_status, PublicationStatus.PUBLISHED)
        self.assertTrue(oak.is_outdoor)
        self.assertAlmostEqual(oak.latitude, EXPECTED_LAT, places=5)
        self.assertAlmostEqual(oak.longitude, EXPECTED_LON, places=5)
        self.assertIn("Высота, м: 8.3", oak.place_description)
        self.assertIn("Диаметр ствола, см: 14", oak.place_description)
        self.assertIn("Возраст: 20-40 лет", oak.place_description)
        # Точной даты посадки в данных нет — фиксируем дату обследования.
        self.assertEqual(oak.planting_date.year, 2026)
        self.assertEqual(oak.planting_date.month, 8)

        damaged = plants.get(name="Неизвестник редкостный")
        self.assertEqual(damaged.status, self.needs_care)

        unnamed = plants.get(name="Дерево №103")
        self.assertIsNone(unnamed.species)

    def test_new_species_created_when_missing(self):
        write_layer(self.folder, "Tree", self.tree_features())
        self.run_import()

        species = Species.objects.get(name="Неизвестник редкостный")
        self.assertIn("импортирован из полевых данных", species.watering_note)
        self.assertIsNone(species.watering_interval_days)
        self.assertIsNone(species.watering_norm_ml)
        self.assertEqual(species.group_and_form, "Дерево")

    def test_idempotent_second_run_no_duplicates(self):
        write_layer(self.folder, "Tree", self.tree_features())
        self.run_import()
        counts = (Plant.objects.count(), Species.objects.count(), School.objects.count())

        self.run_import()
        self.assertEqual(
            (Plant.objects.count(), Species.objects.count(), School.objects.count()), counts
        )

    def test_archived_plant_not_resurrected(self):
        write_layer(self.folder, "Tree", self.tree_features())
        self.run_import()
        oak = Plant.objects.get(name="Дуб пушистый")
        oak.archive()

        self.run_import()
        oak.refresh_from_db()
        self.assertIsNotNone(oak.archived_at)
        # Дубликат поверх архивной карточки не создаётся.
        self.assertEqual(Plant.objects.filter(name="Дуб пушистый").count(), 1)

    def test_imported_points_on_public_map(self):
        write_layer(self.folder, "Tree", self.tree_features())
        self.run_import()

        response = self.client.get(reverse("plants-map"))
        self.assertEqual(response.status_code, 200)
        points = response.json()
        imported = [p for p in points if p["school"]["name"] == "Гимназия №4"]
        self.assertEqual(len(imported), 3)
        for point in imported:
            self.assertTrue(44.5 < point["latitude"] < 44.9)
            self.assertTrue(37.5 < point["longitude"] < 38.0)

    def test_zip_archive_input(self):
        write_layer(self.folder, "Tree", self.tree_features())
        zip_path = Path(self.folder) / "school.zip"
        with zipfile.ZipFile(zip_path, "w") as archive:
            for file in Path(self.folder).glob("*.geojson"):
                archive.write(file, arcname=f"export_2026-11-25/{file.name}")
        for file in Path(self.folder).glob("*.geojson"):
            file.unlink()

        call_command("import_school_geojson", str(zip_path), school="Гимназия №4", verbosity=0)
        self.assertEqual(Plant.objects.filter(school__name="Гимназия №4").count(), 3)

    def test_linestring_and_polygon_centers(self):
        """Неточечные слои (изгороди, цветники) импортируются по центру геометрии."""
        hedge = feature(201, 0, 0, kinds="Спирея Вангутта", **{"bushCount": 15})
        hedge["geometry"] = {
            "type": "LineString",
            "coordinates": [[MERCATOR_X, MERCATOR_Y], [MERCATOR_X + 20, MERCATOR_Y]],
        }
        flower = feature(202, 0, 0, kinds=None)
        flower["geometry"] = {
            "type": "Polygon",
            "coordinates": [[
                [MERCATOR_X, MERCATOR_Y + 50],
                [MERCATOR_X + 10, MERCATOR_Y + 50],
                [MERCATOR_X + 10, MERCATOR_Y + 60],
                [MERCATOR_X, MERCATOR_Y + 60],
                [MERCATOR_X, MERCATOR_Y + 50],
            ]],
        }
        write_layer(self.folder, "Hedge", [hedge])
        write_layer(self.folder, "Flower", [flower])
        self.run_import()

        hedge_plant = Plant.objects.get(name="Спирея Вангутта")
        self.assertIn("Кустов в изгороди: 15", hedge_plant.place_description)
        lat, lon = web_mercator_to_lonlat(MERCATOR_X + 10, MERCATOR_Y)
        self.assertAlmostEqual(hedge_plant.latitude, round(lat, 6), places=6)
        self.assertAlmostEqual(hedge_plant.longitude, round(lon, 6), places=6)

        self.assertTrue(Plant.objects.filter(name="Цветник №202").exists())

    def test_compound_kinds_first_species_full_in_description(self):
        features = self.tree_features() + [
            feature(105, MERCATOR_X + 40, MERCATOR_Y + 40,
                    kinds="Бирючина обыкновенная; Роза собачья"),
        ]
        write_layer(self.folder, "Tree", features)
        self.run_import()

        plant = Plant.objects.get(name="Бирючина обыкновенная")
        self.assertEqual(plant.species.name, "Бирючина обыкновенная")
        self.assertIn("Виды в посадке: Бирючина обыкновенная; Роза собачья",
                      plant.place_description)

    def test_dry_standing_wins_over_damages(self):
        """Сухостой — терминальное состояние даже при заполненных повреждениях."""
        write_layer(self.folder, "Tree", [
            feature(301, MERCATOR_X, MERCATOR_Y, kind="Сосна чёрная",
                    stateCategory="Сухостой",
                    plantDamages="Инородные предметы в древесине; Кап"),
        ])
        self.run_import()

        plant = Plant.objects.get(name="Сосна чёрная")
        self.assertEqual(plant.status, self.replace)

    def test_species_synonyms_match_reference_without_clones(self):
        """Известные ботанические синонимы не создают виды-дубли без норм полива."""
        write_layer(self.folder, "Tree", [
            feature(302, MERCATOR_X, MERCATOR_Y, kind="Робиния ложноакациевая"),
            feature(303, MERCATOR_X + 10, MERCATOR_Y, kind="Лириодендрон тюльпановый"),
        ])
        self.run_import()

        robinia = Plant.objects.get(name="Робиния ложноакациевая")
        tulip = Plant.objects.get(name="Лириодендрон тюльпановый")
        self.assertEqual(robinia.species, self.acacia)
        self.assertEqual(tulip.species, self.tulip)
        self.assertEqual(robinia.species.watering_norm_ml, 12000)
        self.assertEqual(tulip.species.watering_norm_ml, 18000)
        self.assertFalse(Species.objects.filter(name="Робиния ложноакациевая").exists())
        self.assertFalse(Species.objects.filter(name="Лириодендрон тюльпановый").exists())

    def test_species_normalization_and_reverse_substring(self):
        """Скобки/латиница/ё удаляются из ключа, подстрока работает в обе стороны."""
        self.assertEqual(
            normalize_species_key("Клён полевой (Acer campestre)"), "клен полевой"
        )
        self.assertEqual(
            normalize_species_key("Спирея Вангутта Spiraea × vanhouttei"),
            "спирея вангутта",
        )
        self.assertEqual(
            normalize_species_key("Слива растопыренная (алыча)"),
            "слива растопыренная алыча",
        )
        self.assertTrue(species_reverse_substring_match(
            "клен полевой краснолистный", "клен полевой"
        ))
        self.assertTrue(species_reverse_substring_match(
            "клен полевой", "клен полевой краснолистный"
        ))
        # Короткое родовое слово недостаточно доказуемо для автоматического матча.
        self.assertFalse(species_reverse_substring_match("дуб", "дуб пушистый"))

    def test_reverse_substring_species_match_in_import(self):
        maple = Species.objects.create(name="Клён полевой", watering_norm_ml=10000)
        write_layer(self.folder, "Tree", [
            feature(304, MERCATOR_X, MERCATOR_Y, kind="Клён полевой краснолистный"),
        ])
        self.run_import()

        plant = Plant.objects.get(name="Клён полевой краснолистный")
        self.assertEqual(plant.species, maple)
        self.assertFalse(Species.objects.filter(name="Клён полевой краснолистный").exists())

    def test_unique_parenthetical_alias_reverse_match(self):
        """Короткое народное название из скобок матчится, когда оно встречается у одного вида."""
        cherry_plum = Species.objects.create(name="Слива растопыренная (алыча)")

        self.assertEqual(
            find_species_by_normalized_key(normalize_species_key("Алыча")),
            cherry_plum,
        )

    def test_ambiguous_short_species_name_not_guessed(self):
        """Родовое название не угадывается случайным образом между несколькими видами."""
        crimean = Species.objects.create(name="Сосна крымская")
        black = Species.objects.create(name="Сосна чёрная")
        write_layer(self.folder, "Tree", [
            feature(320, MERCATOR_X, MERCATOR_Y, kind="Сосна"),
        ])
        self.run_import()

        plant = Plant.objects.get(name="Сосна")
        self.assertNotIn(plant.species, [crimean, black])
        self.assertEqual(plant.species.name, "Сосна")

    def test_dedup_species_update_same_coordinates_no_duplicate(self):
        """Уточнение вида при повторном обследовании обновляет карточку, а не дублирует её."""
        write_layer(self.folder, "Tree", [
            feature(305, MERCATOR_X, MERCATOR_Y, kind=None),
        ])
        self.run_import()
        self.assertEqual(Plant.objects.count(), 1)
        self.assertEqual(Plant.objects.get().name, "Дерево №305")

        write_layer(self.folder, "Tree", [
            feature(305, MERCATOR_X, MERCATOR_Y, kind="Дуб пушистый"),
        ])
        self.run_import()

        self.assertEqual(Plant.objects.count(), 1)
        plant = Plant.objects.get()
        self.assertEqual(plant.name, "Дуб пушистый")
        self.assertEqual(plant.species, self.species)

    def test_close_pair_same_species_not_overwritten(self):
        """Два разных дерева одного вида в пределах метровой ячейки остаются двумя."""
        write_layer(self.folder, "Tree", [
            feature(306, MERCATOR_X, MERCATOR_Y, kind="Дуб пушистый"),
            feature(307, MERCATOR_X + 0.1, MERCATOR_Y, kind="Дуб пушистый"),
        ])
        self.run_import()

        plants = list(Plant.objects.order_by("id"))
        self.assertEqual(len(plants), 2)
        self.assertNotEqual(
            (plants[0].latitude, plants[0].longitude),
            (plants[1].latitude, plants[1].longitude),
        )

        self.run_import()
        self.assertEqual(Plant.objects.count(), 2)

    def test_dedup_matches_legacy_six_digit_coordinates(self):
        """Старые карточки, сохранённые с точностью 6 знаков, не дублируются при переимпорте."""
        school = School.objects.create(name="Гимназия №4")
        lat, lon = web_mercator_to_lonlat(MERCATOR_X, MERCATOR_Y)
        legacy = make_plant(
            school,
            self.healthy,
            name="Дерево №305",
            latitude=round(lat, 6),
            longitude=round(lon, 6),
            species=None,
        )
        write_layer(self.folder, "Tree", [
            feature(305, MERCATOR_X, MERCATOR_Y, kind="Дуб пушистый"),
        ])

        self.run_import()

        self.assertEqual(Plant.objects.count(), 1)
        legacy.refresh_from_db()
        self.assertEqual(legacy.name, "Дуб пушистый")
        self.assertEqual(legacy.species, self.species)

    def test_exact_duplicate_feature_in_one_export_not_duplicated(self):
        """Дословный повтор строки внутри одной выгрузки обновляет ту же карточку."""
        duplicated = feature(306, MERCATOR_X, MERCATOR_Y, kind="Дуб пушистый")
        write_layer(self.folder, "Tree", [duplicated, dict(duplicated)])
        self.run_import()

        self.assertEqual(Plant.objects.count(), 1)

    def test_species_extracted_from_comment_when_kind_empty(self):
        write_layer(self.folder, "Bush", [
            feature(308, MERCATOR_X, MERCATOR_Y, kind=None,
                    comment="Вид:Спирея кантонская"),
            feature(309, MERCATOR_X + 10, MERCATOR_Y, kind="",
                    comment="Размарин лекарственный"),
            feature(310, MERCATOR_X + 20, MERCATOR_Y, kind=None,
                    comment="Пень"),
            feature(312, MERCATOR_X + 30, MERCATOR_Y, kind=None,
                    comment="ломонос на кроне"),
        ])
        self.run_import()

        spiraea = Plant.objects.get(name="Спирея кантонская")
        self.assertEqual(spiraea.species.name, "Спирея кантонская")
        rosemary = Plant.objects.get(name="Размарин лекарственный")
        self.assertEqual(rosemary.species.name, "Размарин лекарственный")
        stump = Plant.objects.get(name="Кустарник №310")
        self.assertIsNone(stump.species)
        non_species_comment = Plant.objects.get(name="Кустарник №312")
        self.assertIsNone(non_species_comment.species)

    def test_stump_is_replacement_even_with_damages_or_no_state(self):
        write_layer(self.folder, "Tree", [
            feature(311, MERCATOR_X, MERCATOR_Y, kind=None,
                    comment="Пень", plantDamages="Усыхание концевых побегов"),
        ])
        self.run_import()

        stump = Plant.objects.get(name="Дерево №311")
        self.assertEqual(stump.status, self.replace)


class RepairSchoolGeojsonM6TestCase(TestCase):
    """Контроль remediation-команды для баз, уже заполненных старым импортом M6."""

    @classmethod
    def setUpTestData(cls):
        cls.healthy, cls.needs_care, cls.oak, _ = make_reference()
        cls.replace = Status.objects.create(name="Требуется замена", color="#e53935", order=3)
        cls.acacia = Species.objects.create(
            name="Акация белая (робиния)",
            latin_name="Robinia pseudoacacia",
            watering_interval_days=14,
            watering_norm_ml=12000,
        )
        cls.tulip = Species.objects.create(
            name="Тюльпановое дерево",
            latin_name="Liriodendron tulipifera",
            watering_interval_days=7,
            watering_norm_ml=18000,
        )

    def setUp(self):
        self.school = School.objects.create(name="Гимназия №4")

    def make_imported(self, name, description, status_obj=None, **fields):
        return make_plant(
            self.school,
            status_obj or self.needs_care,
            name=name,
            place_description=description,
            **fields,
        )

    def test_repair_dry_run_does_not_write(self):
        duplicate = Species.objects.create(name="Робиния ложноакациевая")
        plant = self.make_imported(
            "Робиния у входа",
            "Дерево. Состояние при обследовании: Хорошее.",
            species=duplicate,
        )

        call_command("repair_school_geojson_m6", verbosity=0)

        plant.refresh_from_db()
        duplicate.refresh_from_db()
        self.assertEqual(plant.species, duplicate)
        self.assertIsNone(duplicate.archived_at)

    def test_repair_apply_merges_synonyms_statuses_and_comment_species(self):
        duplicate = Species.objects.create(name="Робиния ложноакациевая")
        robinia = self.make_imported(
            "Робиния ложноакациевая",
            "Дерево. Состояние при обследовании: Хорошее.",
            species=duplicate,
        )
        dry = self.make_imported(
            "Сосна чёрная",
            "Дерево. Состояние при обследовании: Сухостой. "
            "Повреждения: Инородные предметы в древесине.",
            species=self.oak,
        )
        stump = self.make_imported(
            "Дерево №132588",
            "Дерево. Комментарий обследования: Пень.",
            status_obj=self.healthy,
        )
        spiraea = self.make_imported(
            "Кустарник №163641",
            "Кустарник. Комментарий обследования: Вид:Спирея кантонская.",
            species=None,
        )
        rosemary = self.make_imported(
            "Кустарник №159358",
            "Кустарник. Комментарий обследования: Размарин лекарственный.",
            species=None,
        )

        call_command("repair_school_geojson_m6", apply=True, verbosity=0)

        robinia.refresh_from_db()
        duplicate.refresh_from_db()
        dry.refresh_from_db()
        stump.refresh_from_db()
        spiraea.refresh_from_db()
        rosemary.refresh_from_db()

        self.assertEqual(robinia.species, self.acacia)
        self.assertIsNotNone(duplicate.archived_at)
        self.assertEqual(dry.status, self.replace)
        self.assertEqual(stump.status, self.replace)
        self.assertEqual(spiraea.species.name, "Спирея кантонская")
        self.assertEqual(rosemary.species.name, "Размарин лекарственный")
        self.assertIsNone(spiraea.species.watering_norm_ml)
