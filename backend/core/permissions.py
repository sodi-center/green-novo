from django.conf import settings
from rest_framework.permissions import SAFE_METHODS, BasePermission


class IsOwner(BasePermission):
    """Доступ к объекту только для его владельца (поле owner)."""

    def has_object_permission(self, request, view, obj):
        return getattr(obj, "owner_id", None) == request.user.id


class BotGrantReadOnly(BasePermission):
    """
    Запросы с грантом бота Max (request.auth — accounts.BotGrant) — только чтение.

    Бот не меняет растения, полив и дневник: запись под грантом запрещена.
    """

    message = "Доступ бота по гранту — только чтение."

    def has_permission(self, request, view):
        return request.method in SAFE_METHODS

    def has_object_permission(self, request, view, obj):
        return request.method in SAFE_METHODS


class IsServiceToken(BasePermission):
    """
    Доступ для доверенных сервисов (бот Max) по сервисному токену.

    Сервис передаёт заголовок X-Service-Token, значение задаётся в .env
    (SERVICE_TOKEN) одинаково у backend и сервиса.
    """

    header = "HTTP_X_SERVICE_TOKEN"

    def has_permission(self, request, view):
        expected = settings.SERVICE_TOKEN
        if not expected:  # токен не настроен — доступ закрыт
            return False
        return request.META.get(self.header) == expected
