# 07. Развертывание на целевой хост (GitHub Actions)

Автоматизация — [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml). Docker не используется (принцип платформы): backend — gunicorn под systemd, frontend — статика в nginx, деплой по SSH с целевого runner'а GitHub.

Триггер: пуш в `main` (кроме `docs/**` и `*.md`) и ручной запуск (`workflow_dispatch`). Одновременные деплои сериализуются (`concurrency`).

## Что делает workflow

| Job | Действия |
|---|---|
| `backend` | на хосте: `git pull --ff-only` → pip из `backend/requirements/prod.txt` → `migrate` → `createcachetable` → `collectstatic` → `systemctl restart` → smoke-проверка `/healthz/` (10 попыток по 2 с) |
| `frontend` | сборка Vite на runner'е → артефакт `frontend-dist` |
| `deploy-frontend` | двухпроходный rsync артефакта в каталог nginx: сначала hashed-ассеты без удаления, затем `index.html`/`sw.js`; отдельная зачистка hashed-файлов старше `FRONTEND_ASSET_RETENTION_DAYS` |
| `bot` | только при `DEPLOY_BOT=true`: обновление кода, pip, рестарт юнита бота |

Ошибки переменных/недоступность `/healthz/` валидят деплой. SSH-ключ не логируется (`set -x` в удалённом скрипте запрещён).

## Почему нельзя удалять старые ассеты сразу (урок инцидента 15.12.2026)

Vite кладёт content-hash в имена файлов (`assets/index-OLD.js` → `assets/index-NEW.js`). Прежний `rsync --delete` стирал файлы прошлого билда в момент выкладки. Открытая вчера вкладка или активный service worker продолжали запрашивать старые чанки, а общий SPA-fallback nginx отдавал вместо JS `index.html` с `text/html` — динамический импорт падал, и приложение у пользователя «переставало работать».

Поэтому схема теперь такая:

1. Первый rsync-проход докладывает файлы нового билда без `--delete` и без `index.html`/`sw.js` — новые точки входа не могут появиться раньше своих чанков.
2. Второй проход обновляет `index.html`/`sw.js` и чистит только обычные устаревшие файлы: `/assets/***` и корневые `workbox-*.js` исключены из удаления.
3. Hashed-файлы удаляются отдельно и только после `FRONTEND_ASSET_RETENTION_DAYS` суток (по умолчанию 7, минимум 2). Это окно нужно открытым страницам и PWA прошлых версий.
4. nginx должен отдавать `/assets/` с долгим immutable-кэшем, а `index.html`/`sw.js` — без кэша; отсутствующий ассет обязан вернуть настоящий 404, а не HTML-fallback.
5. Service worker не должен быть offline-first для HTML: навигация идёт в сеть первой (`NetworkFirst`), precached app shell остаётся только аварийным offline-fallback.

## Переменные и секреты репозитория

Variables (Settings → Variables → Actions; необязательные имеют значения по умолчанию):

| Переменная | По умолчанию | Смысл |
|---|---|---|
| `DEPLOY_HOST` | — (обязательна) | адрес целевого хоста |
| `DEPLOY_USER` | — (обязательна) | SSH-пользователь деплоя |
| `DEPLOY_PORT` | `22` | SSH-порт |
| `DEPLOY_DIR` | `/srv/green-novo` | каталог монорепозитория на хосте |
| `FRONTEND_DIR` | `/var/www/green-novo` | каталог раздачи статики SPA |
| `FRONTEND_ASSET_RETENTION_DAYS` | `7` | сколько суток хранить hashed-файлы прошлых билдов; workflow не примет значение меньше `2` |
| `SERVICE_NAME` | `green-novo` | systemd-юнит backend'а |
| `SERVICE_PORT` | `8000` | порт gunicorn на хосте |
| `DEPLOY_BOT` | выключено | `true` — деплоить и бота |
| `BOT_SERVICE_NAME` | `green-novo-bot` | systemd-юнит бота |

Secrets (Settings → Secrets → Actions):

| Секрет | Смысл |
|---|---|
| `DEPLOY_SSH_KEY` | приватный SSH-ключ деплоя (`ssh-keygen -t ed25519`), публичная половина — в `~deploy/.ssh/authorized_keys` на хосте |

## Разовая настройка хоста (root или sudo)

1. Пользователь деплоя и код:

```bash
useradd -m -s /bin/bash deploy
mkdir -p /srv/green-novo && chown deploy:deploy /srv/green-novo
sudo -u deploy git clone https://github.com/sodi-center/green-novo.git /srv/green-novo
```

2. `.env` в корне монорепозитория (шаблон `.env.example`; прод-значения: `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=0`, `DJANGO_ALLOWED_HOSTS=<домен>`, `CORS_ALLOWED_ORIGINS=https://<домен>`, `SERVICE_TOKEN`). Файл читается Django и systemd-юнитом.

3. Сервис backend — `/etc/systemd/system/green-novo.service`:

```ini
[Unit]
Description=Green Novo API (gunicorn)
After=network.target

[Service]
User=deploy
WorkingDirectory=/srv/green-novo/backend
EnvironmentFile=/srv/green-novo/.env
Environment=DJANGO_SETTINGS_MODULE=config.settings.prod
ExecStart=/srv/green-novo/backend/.venv/bin/gunicorn --workers 2 --bind 127.0.0.1:8000 config.wsgi
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Рестарт из workflow разрешается точечным sudoers-файлом `/etc/sudoers.d/green-novo-deploy` (`deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart green-novo green-novo-bot`), затем `visudo -c` и `systemctl enable --now green-novo`.

4. Аналогично бот (`services/assistant-bot`, uvicorn на порту 8080, `EnvironmentFile` с `BOT_MAX_TOKEN`, `BACKEND_URL`) — юнит `green-novo-bot.service`; включается деплой переменной `DEPLOY_BOT=true`.

5. nginx (`/etc/nginx/sites-available/green-novo`, symlink в `sites-enabled`):

```nginx
server {
    listen 80;
    server_name <домен>;
    client_max_body_size 10m;

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;

    root /var/www/green-novo;

    location /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    location /admin/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    location /static/ {
        alias /srv/green-novo/backend/staticfiles/;   # статика админки (collectstatic)
    }
    location /media/ {
        alias /srv/green-novo/backend/media/;         # загруженные фото (MEDIA_ROOT)
        expires 30d;
    }

    # Vite кладёт content-hash в имена этих файлов, поэтому их можно кэшировать
    # максимально долго. try_files =404 важен: отсутствующий чанк не должен превращаться
    # в text/html из SPA-fallback.
    location /assets/ {
        try_files $uri =404;
        expires 1y;
        add_header Cache-Control "public, immutable" always;
    }

    # Runtime Workbox тоже content-hashed, хотя vite-plugin-pwa кладёт его в корень dist.
    location ~ ^/workbox-[^/]+\.js$ {
        try_files $uri =404;
        expires 1y;
        add_header Cache-Control "public, immutable" always;
    }

    # Корень и index.html — точка входа, которая выбирает актуальные hashed-ассеты.
    location = / {
        expires off;
        add_header Cache-Control "no-store, no-cache, must-revalidate" always;
        try_files /index.html =404;
    }
    location = /index.html {
        expires off;
        add_header Cache-Control "no-store, no-cache, must-revalidate" always;
    }

    # Браузер должен видеть новую версию service worker сразу после деплоя.
    location = /sw.js {
        expires off;
        add_header Cache-Control "no-store, no-cache, must-revalidate" always;
    }

    location / {
        try_files $uri /index.html;                    # SPA-роутинг
    }
}
```

`expires 1y` дополнительно выставит `Cache-Control: max-age=31536000`; строка от `add_header` дополняет его `public, immutable` (несколько `Cache-Control` валидны и читаются как один comma-separated список). После правки конфига на сервере: `nginx -t && systemctl reload nginx`.

HTTPS — `certbot --nginx -d <домен>`; `SECURE_PROXY_SSL_HEADER` в `config.settings.prod` уже рассчитан на прокси.

## Первый деплой

После настройки хоста достаточно пуша в `main` (или запустить workflow вручную): venv создаётся workflow-ом, миграции и сборка применяются автоматически. БД SQLite живёт в `backend/db.sqlite3` — бэкап копированием (см. [04-dev-setup.md](04-dev-setup.md)).

Живая документация API на стенде: Swagger UI — `https://<домен>/api/docs/`, OpenAPI-схема — `https://<домен>/api/schema/` (действующий стенд: https://green.ano-cst.ru/api/docs/). Отдельная настройка nginx не нужна: оба маршрута покрыты общим `location /api/`.

## Типичные проблемы

- **`Permission denied (publickey)`** — секрет `DEPLOY_SSH_KEY` не соответствует `authorized_keys` пользователя.
- **`sudo: a password is required`** — нет sudoers-правила из п. 3.
- **healthz не отвечает** — `systemctl status green-novo` на хосте; обычно невалидный `.env` (нет `DJANGO_SECRET_KEY`) или не создан venv.
- **Host key verification failed** — первый `ssh-keyscan` не прошёл: проверьте `DEPLOY_HOST`/`DEPLOY_PORT`.
