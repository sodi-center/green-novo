from django.core.management.base import BaseCommand

from apps.diary.models import CareType, Fertilizer


class Command(BaseCommand):
    help = 'Заполняет справочники дневника (типы ухода и удобрения)'

    def handle(self, *args, **options):
        # Типы ухода
        care_types = ["Полив", "Обрезка", "Прополка", "Обработка от вредителей"]
        for name in care_types:
            obj, created = CareType.objects.get_or_create(name=name)
            if created:
                self.stdout.write(f'Добавлен тип ухода: {name}')

        # Удобрения
        fertilizers = ["Азофоска", "Биогумус", "Компост"]
        for name in fertilizers:
            obj, created = Fertilizer.objects.get_or_create(name=name)
            if created:
                self.stdout.write(f'Добавлено удобрение: {name}')

        # Фенофазы дневника не сеются: они берутся из справочника
        # «Паспортизации» (seed_plants_reference).

        self.stdout.write(self.style.SUCCESS('Справочники Дневника успешно заполнены!'))
