"""Аутентификация гранта бота Max: read-only доступ от имени пользователя платформы."""

import secrets

from django.conf import settings
from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied

from .models import BotGrant


class BotGrantAuthentication(BaseAuthentication):
    """
    Грант бота Max: заголовки X-Service-Token + Authorization: Bearer <grant>.

    Активен только при валидном сервисном токене и Bearer-гранте: возвращает
    пользователя привязки и продлевает грант скользяще (BOT_GRANT_TTL_SECONDS
    от момента запроса). Грант доступен как request.auth — по нему права
    сужаются до чтения (core.permissions.BotGrantReadOnly), а скоуп растений
    совпадает с правами самого пользователя.

    Без одного из заголовков аутентификатор неактивен (None): запрос
    обрабатывается как публичный или пользовательский по обычным правилам —
    чужой/битый сервисный токен не должен ломать публичные эндпоинты,
    как и битый JWT в LenientJWTAuthentication. Валидный сервисный токен
    при недействительном гранте — 401: бот должен узнать, что привязка
    истекла и нужна повторная.
    """

    keyword = "bearer"

    def authenticate_header(self, request):
        # Без WWW-Authenticate DRF превращает AuthenticationFailed в 403,
        # а бот должен различать 401 (грант истёк — нужна повторная привязка).
        return 'Bearer realm="bot-grant"'

    def authenticate(self, request):
        service_token = request.META.get("HTTP_X_SERVICE_TOKEN", "")
        if not service_token or not settings.SERVICE_TOKEN:
            return None
        if not secrets.compare_digest(service_token, settings.SERVICE_TOKEN):
            return None
        auth = get_authorization_header(request).split()
        if len(auth) != 2 or auth[0].lower() != self.keyword.encode():
            return None
        try:
            grant = BotGrant.objects.select_related("user").get(
                token_hash=BotGrant.hash_token(auth[1].decode())
            )
        except (BotGrant.DoesNotExist, UnicodeDecodeError):
            raise AuthenticationFailed(
                "Грант бота не найден или недействителен.", code="bot_grant_invalid"
            )
        if not grant.is_active():
            raise AuthenticationFailed(
                "Грант бота истёк или отозван — нужна повторная привязка.",
                code="bot_grant_inactive",
            )
        if not grant.user.is_active or grant.user.is_archived:
            raise AuthenticationFailed(
                "Учётная запись пользователя недоступна.", code="bot_grant_user_inactive"
            )
        # Опциональная перекрёстная проверка бота: заголовок обязан указывать
        # на того же пользователя, что и грант (иначе — подмена идентичности).
        platform_user_id = request.META.get("HTTP_X_PLATFORM_USER_ID")
        if platform_user_id is not None and str(platform_user_id) != str(grant.user_id):
            raise PermissionDenied("X-Platform-User-Id не соответствует гранту.")
        grant.renew()
        return (grant.user, grant)


class BotGrantScheme(OpenApiAuthenticationExtension):
    """OpenAPI: грант бота — http/bearer (запрос также требует X-Service-Token)."""

    target_class = "apps.accounts.authentication.BotGrantAuthentication"
    name = "BotGrant"

    def get_security_definition(self, auto_schema):
        return {
            "type": "http",
            "scheme": "bearer",
            "description": "Грант бота Max, выдаётся POST /api/v1/auth/bot/exchange/; "
            "запрос также требует заголовок X-Service-Token.",
        }
