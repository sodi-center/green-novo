from django.core.management.base import BaseCommand

from apps.diary.models import CareType, Fertilizer, Phenophase


class Command(BaseCommand):
    help = 'Заполняет справочники дневника (уход, фенофазы, удобрения)'

    def handle(self, *args, **options):
        # Типы ухода
        care_types = ["Полив", "Обрезка", "Прополка", "Обработка от вредителей"]
        for name in care_types:
            obj, created = CareType.objects.get_or_create(name=name)
            if created:
                self.stdout.write(f'Добавлен тип ухода: {name}')

        # Фенофазы
        phenophases = ["Всходы", "Рост", "Цветение", "Плодоношение", "Покой"]
        for name in phenophases:
            obj, created = Phenophase.objects.get_or_create(name=name)
            if created:
                self.stdout.write(f'Добавлена фенофаза: {name}')

        # Удобрения
        fertilizers = ["Азофоска", "Биогумус", "Компост"]
        for name in fertilizers:
            obj, created = Fertilizer.objects.get_or_create(name=name)
            if created:
                self.stdout.write(f'Добавлено удобрение: {name}')

        self.stdout.write(self.style.SUCCESS('Справочники Дневника успешно заполнены!'))