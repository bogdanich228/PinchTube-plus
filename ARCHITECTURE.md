# PinchTube+ — карта проекта

> Навигатор по исходникам из предоставленного архива. Не заменяет AGENTS.md. Для конкретной задачи открывай только соответствующие файлы из таблиц ниже и их непосредственные зависимости. Код — источник истины.

## 1. Корень

| Путь | Назначение |
|---|---|
| `server/` | Backend: Fastify, TypeScript, better-sqlite3, FFmpeg |
| `web/` | Frontend: React, TypeScript, Vite, React Router, HLS.js |
| `scripts/check-architecture.mjs` | Проверка архитектурных границ |
| `package.json` | Общие команды проверки и сборки |
| `Dockerfile`, `docker-compose.yml`, `docker-entrypoint.sh` | Сборка, запуск, права доступа контейнера |
| `AGENTS.md` | Правила работы агента |
| `README.md`, `docs/GUIDE.md`, `img/` | Документация и иллюстрации |
| `.obsidian/` | Настройки Obsidian, не runtime |

## 2. Backend — `server/src/`

```text
index.ts                 # запуск процесса
config.ts                # окружение и пути
app/                     # сборка HTTP-приложения, безопасность, lifecycle
routes/                  # HTTP API
modules/                 # доменная логика и SQL
  auth/                  # данные авторизации
  catalog/               # каналы и каталог
  library/               # библиотека и scanner/
  people/                # актёры и продюсеры
  playlist/              # плейлисты
  queue/                 # очередь
  settings/              # настройки
  tag/                   # теги
  transcode/             # задания транскодирования
  user/                  # пользователи
  video/                 # выборки, DTO, метаданные, прогресс
library/                 # watcher, ffprobe, NFO, главы
media/                   # HLS, изображения, кеш, качества, загрузки
db/                     # SQLite, схема, миграции
lib/                     # вспомогательные операции
auth.ts                 # авторизация и сессии
totp.ts                 # двухфакторная авторизация
```

### Точки входа и инфраструктура

| Файл (от `server/src/`) | Ответственность |
|---|---|
| `index.ts` | createApp, запуск фоновых служб, listen, shutdown |
| `app/create-app.ts` | Регистрация маршрутов, static frontend, SPA fallback, `/api/health` |
| `app/lifecycle.ts` | Фоновые службы и завершение процесса |
| `app/security.ts` | HTTP-защита, авторизация, CSRF |
| `app/error-handler.ts` | Обработка HTTP-ошибок |
| `db/client.ts` | Подключение SQLite, WAL, foreign keys |
| `db/index.ts` | Экспорт DB и запуск миграций при импорте |
| `db/schema.ts`, `db/migrate.ts` | Схема и миграции |

### HTTP API → домен

Пути в этой таблице относительны `server/src/`.

| Задача | HTTP | Логика / данные |
|---|---|---|
| Главная, каталог видео, поиск, история | `routes/library.ts` | `modules/video/video.service.ts`, `video.repository.ts`, `video.mapper.ts` |
| Метаданные видео | `routes/library.ts` | `modules/video/video-metadata.service.ts`, `video.repository.ts`, `library/nfo.ts` |
| Каналы | `routes/channels.ts`, `routes/library.ts` | `modules/catalog/`, `lib/channel-edits.ts` |
| Актёры и продюсеры | `routes/actors.ts`, `routes/producers.ts` | `modules/people/` |
| Теги | `routes/tags.ts` | `modules/tag/` |
| Плейлисты | `routes/playlists.ts` | `modules/playlist/` |
| Очередь | `routes/queue.ts` | `modules/queue/` |
| Настройки, сканирование, статистика системы | `routes/settings.ts` | `modules/settings/`, `modules/library/`, `library/manager.ts` |
| Вход и 2FA | `routes/auth.ts` | `auth.ts`, `totp.ts`, `modules/auth/` |
| Пользователи и права | `routes/users.ts` | `modules/user/`, `modules/video/video.service.ts` |
| Воспроизведение | `routes/stream.ts` | `media/hls.ts`, `media/renditions.ts`, `modules/transcode/` |
| Превью и изображения | `routes/images.ts` | `media/images.ts`, `media/poster.ts`, `media/cache.ts` |
| Загрузки | `routes/downloads.ts` | `media/downloads.ts` |

В доменных папках `*.service.ts` содержит бизнес-логику, `*.repository.ts` — операции с данными. Это архитектурное правило проекта, а не утверждение об отсутствии исключений.

### Сканирование и хранение

- `library/manager.ts` — watcher, запуск сканирования, применение настроек библиотеки.
- `modules/library/scanner/scan-runner.ts` — обход медиатеки, идентификаторы, обновление метаданных.
- `scan-files.ts` (в scanner/) — группировка файлов, поиск изображений, параллельная обработка.
- `scan-persistence.ts` — сохранение видео/каналов, восстановление связей, удаление устаревших записей каталога.
- `scan-state.ts`, `scan.types.ts` — состояние и типы сканирования.
- `library/ffprobe.ts` — технические характеристики медиа; `library/nfo.ts` — NFO; `library/chapters.ts` — главы.
- `modules/transcode/ffmpeg-args.ts`, `job-manager.ts`, `segment-store.ts`, `reaper.ts`, `transcode.service.ts` — аргументы FFmpeg, управление заданиями, сегменты и очистка.

## 3. Frontend — `web/src/`

```text
app/
  main.tsx               # вход React
  providers.tsx          # провайдеры
  router.tsx             # маршруты и видимость разделов
  shell/AppShell.tsx     # шапка, меню, мобильная навигация
features/
  auth/                  # аккаунт, авторизация, настройки в контексте
  catalog/               # каналы, актёры, продюсеры, теги
  downloads/             # загрузки и offline
  library/               # главная, каталог, поиск, история, карточки
  player/                # общий видеоплеер
  playlists/             # плейлисты
  queue/                 # очередь
  settings/              # страницы настроек
  shorts/                # лента Shorts
  watch/                 # обычная страница просмотра
shared/
  api/                   # HTTP-клиент, DTO, ошибки
  i18n/                  # локализация
  theme/                 # акцентный цвет
  ui/                    # общие компоненты, иконки
  utils/                 # форматирование и главы
styles/                  # CSS по подсистемам
```

### Быстрый поиск по задачам

Пути относительны `web/src/`.

| Что изменить | Куда идти сначала |
|---|---|
| Главная страница | `features/library/Home.tsx`, `VideoRail.tsx` в той же папке |
| Все видео и поиск | `features/library/Videos.tsx`, `VideoBrowser.tsx` |
| История | `features/library/History.tsx` |
| Карточки, превью, переход в Shorts | `features/library/VideoCard.tsx` |
| Редактор метаданных | `features/library/VideoMetadataDialog.tsx`, `features/watch/components/WatchVideoDetails.tsx` |
| Обычный просмотр | `features/watch/Watch.tsx` |
| Рекомендации справа | `features/watch/components/WatchSidebar.tsx`, `features/watch/hooks/useWatchVideoData.ts` |
| Главы | `features/watch/components/WatchChapters.tsx`, `shared/utils/chapters.ts` |
| Shorts: лента, свайпы, кнопки, описание | `features/shorts/Shorts.tsx`, `styles/shorts.css` |
| Навигация и мобильные вкладки | `app/shell/AppShell.tsx`, `app/router.tsx`, `styles/layout-shell.css`, `styles/layout-responsive.css` |
| Скрытие разделов | `features/auth/useVisibleSections.ts`, `features/settings/AppearanceSettings.tsx`, `features/auth/app-context.tsx` |
| Настройки Shorts | `features/settings/ShortsSettings.tsx`, `SettingsPage.tsx` |
| Настройки внешнего вида | `features/settings/AppearanceSettings.tsx`, `HomeSettings.tsx`, `ChannelRowsEditor.tsx` |
| Настройки медиа и воспроизведения | `features/settings/MediaSettings.tsx`, `PlaybackSettings.tsx` |
| Сохранение настроек | `features/settings/useSettingsForm.ts`, `features/auth/app-context.tsx` |
| Каналы, актёры, продюсеры, теги | `features/catalog/Channels.tsx`, `Actors.tsx`, `Producers.tsx`, `Tags.tsx` |
| Плейлисты и очередь | `features/playlists/`, `features/queue/` |
| Offline | `features/downloads/offline.ts`, `offline-storage.ts`, `Downloads.tsx` |
| Аккаунт, пользователи, 2FA | `features/auth/Account.tsx`, `UsersPanel.tsx`, `TwoFactorPanel.tsx` |
| Переводы | `shared/i18n/messages.ts`, `locales.ts`, `index.tsx` |
| Иконки и общие компоненты | `shared/ui/Icons.tsx`, `Common.tsx` |
| API и типы | `shared/api/client.ts`, `types.ts`, `errors.ts` |

### Плеер — `features/player/`

| Файл | Назначение |
|---|---|
| `Player.tsx` | Общий компонент плеера |
| `components/PlayerControls.tsx` | Управление |
| `components/PlayerMenus.tsx` | Меню |
| `components/PlayerTimeline.tsx` | Таймлайн |
| `components/PlayerOverlays.tsx` | Оверлеи |
| `hooks/useHlsPlayback.ts` | HLS-воспроизведение |
| `hooks/usePlaybackProgress.ts` | Прогресс |
| `hooks/usePlayerGestures.ts` | Жесты |
| `hooks/usePlayerKeyboardShortcuts.ts` | Клавиатура |
| `hooks/useFullscreen.ts` | Полноэкранный режим |
| `hooks/useMediaSession.ts` | Media Session |
| `StatsPanel.tsx`, `player-selectors.ts`, `player.types.ts` | Статистика, селекторы и типы |

### CSS — `styles/`

`app.css` — единственная упорядоченная точка входа CSS. Не менять порядок импортов без причины.

| Область | Файлы |
|---|---|
| Тема и базовые правила | `tokens.css`, `base.css`, `utilities.css` |
| Навигация и адаптивность | `layout-shell.css`, `layout-account.css`, `layout-responsive.css` |
| Общий UI | `components.css`, `forms.css`, `dialogs.css` |
| Каталог | `library.css`, `catalog.css`, `catalog-editor.css` |
| Просмотр | `watch.css`, `shorts.css` |
| Плеер | `player-surface.css`, `player-overlays.css`, `player-timeline.css`, `player-controls.css`, `player-feedback.css` |
| Настройки | `settings.css`, `settings-charts.css`, `settings-security.css` |
| Остальное | `auth.css`, `queue.css`, `playlists.css`, `downloads.css` |

## 4. Сквозные сценарии

### Shorts

- Настройки: `web/src/features/settings/ShortsSettings.tsx` → `server/src/routes/settings.ts` → `server/src/modules/settings/settings.service.ts`.
- Контракты настроек: `settings.defaults.ts`, `settings.schema.ts`, `settings.types.ts` в серверном модуле settings; `web/src/shared/api/types.ts`.
- Классификация DTO: `server/src/modules/video/video.mapper.ts` (`isShort`). SQL-фильтрация: `video.service.ts` (`queryVideos`). Проверять оба места при изменении правила.
- Ручной режим: `VideoMetadataDialog.tsx` → `PUT /api/videos/:id/metadata` → `video-metadata.service.ts` → SQLite и NFO. Режимы `auto`, `short`, `regular`.
- Лента: `/shorts?video=ID`, `GET /api/videos?shorts=1`, `Shorts.tsx`; переход из обычного просмотра — `Watch.tsx`, из карточки — `VideoCard.tsx`.
- Видимость: `useVisibleSections.ts`, `AppearanceSettings.tsx`, `AppShell.tsx`, `router.tsx`. Скрытие раздела не должно удалять метаданные.
- В архиве правило auto учитывает только вертикальность. Кнопка массовой классификации вызывает `POST /api/settings/shorts/classify`; SQL в `video.repository.ts` обновляет `auto` на `auto` для вертикальных видео. Это не отдельное сохранение вычисленного `isShort`. Классификация по длительности в данном снимке отсутствует.

### Обычный просмотр

`Watch.tsx` / `useWatchVideoData.ts` → `/api/videos/:id` → `routes/library.ts` → video service/repository. Общий `Player.tsx` использует потоковые endpoints из `routes/stream.ts`: original, master.m3u8, rendition playlists/segments, warm/status, subtitles. Прогресс сохраняется через `/api/videos/:id/progress`.

### Настройки

`SettingsPage.tsx` и профильные компоненты → `app-context.tsx` / `useSettingsForm.ts` → `GET/PUT /api/settings` → `settings.service.ts` → `settings.repository.ts`. Проверять область глобальных и пользовательских настроек, валидацию и права.

## 5. Docker и данные

| Путь контейнера | Назначение |
|---|---|
| `/media` | Исходные медиа, read-only в Compose |
| `/config/ytmedia.db` | SQLite |
| `/config/session.key` | Ключ сессий |
| `/data/inf` | Зеркало редактируемых метаданных |
| `/cache` | Генерируемый кеш |

Compose: `pinchtube:local`, порт `${PINCHTUBE_PORT:-8150}:8080`. Не удалять постоянные данные при пересборке.

## 6. Проверки

Из корня: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, `npm run check:architecture`. `npm run check` объединяет первые четыре команды, но не architecture. Для точечной проверки доступны `npm --prefix server run test` и `npm --prefix web run test`. Для сборки контейнера — `docker compose build`.

Основные тесты: `server/src/app/api.integration.test.ts`, `security.test.ts`, `db/migrate.integration.test.ts`, `library/nfo.integration.test.ts`, `modules/library/scanner/scan-runner.integration.test.ts`, `modules/video/video.mapper.test.ts`, `modules/catalog/catalog.repository.test.ts`; frontend — `shared/i18n/index.test.ts`, `shared/utils/format.test.ts`, `chapters.test.ts`.

## 7. Полное дерево исходников

Список ниже автоматически получен из архива; включает тесты. Использовать для поиска точных имён, а не как требование прочитать все файлы.


<details>
<summary>server/src</summary>

```text
├── app/
│   ├── api.integration.test.ts
│   ├── create-app.ts
│   ├── error-handler.ts
│   ├── lifecycle.ts
│   ├── security.test.ts
│   └── security.ts
├── db/
│   ├── client.ts
│   ├── index.ts
│   ├── migrate.integration.test.ts
│   ├── migrate.ts
│   └── schema.ts
├── lib/
│   ├── channel-edits.ts
│   └── send-file.ts
├── library/
│   ├── chapters.test.ts
│   ├── chapters.ts
│   ├── ffprobe.ts
│   ├── manager.ts
│   ├── nfo.integration.test.ts
│   └── nfo.ts
├── media/
│   ├── cache.ts
│   ├── downloads.ts
│   ├── hls.ts
│   ├── hwaccel.ts
│   ├── images.ts
│   ├── poster.ts
│   └── renditions.ts
├── modules/
│   ├── auth/
│   │   └── auth.repository.ts
│   ├── catalog/
│   │   ├── catalog.repository.test.ts
│   │   ├── catalog.repository.ts
│   │   ├── catalog.service.ts
│   │   └── channel-edits.repository.ts
│   ├── library/
│   │   ├── scanner/
│   │   │   ├── scan-files.ts
│   │   │   ├── scan-persistence.ts
│   │   │   ├── scan-runner.integration.test.ts
│   │   │   ├── scan-runner.ts
│   │   │   ├── scan-state.ts
│   │   │   └── scan.types.ts
│   │   ├── library.repository.ts
│   │   └── library.service.ts
│   ├── people/
│   │   ├── people.repository.ts
│   │   └── people.service.ts
│   ├── playlist/
│   │   ├── playlist.repository.ts
│   │   └── playlist.service.ts
│   ├── queue/
│   │   ├── queue.repository.ts
│   │   └── queue.service.ts
│   ├── settings/
│   │   ├── settings.defaults.ts
│   │   ├── settings.repository.ts
│   │   ├── settings.schema.ts
│   │   ├── settings.service.ts
│   │   └── settings.types.ts
│   ├── tag/
│   │   ├── tag.repository.ts
│   │   └── tag.service.ts
│   ├── transcode/
│   │   ├── ffmpeg-args.ts
│   │   ├── job-manager.ts
│   │   ├── reaper.ts
│   │   ├── segment-store.ts
│   │   ├── transcode.service.ts
│   │   └── transcode.types.ts
│   ├── user/
│   │   ├── user.repository.ts
│   │   └── user.service.ts
│   └── video/
│       ├── video-metadata.service.ts
│       ├── video.mapper.test.ts
│       ├── video.mapper.ts
│       ├── video.repository.ts
│       ├── video.service.ts
│       └── video.types.ts
├── routes/
│   ├── actors.ts
│   ├── auth.ts
│   ├── channels.ts
│   ├── downloads.ts
│   ├── images.ts
│   ├── library.ts
│   ├── playlists.ts
│   ├── producers.ts
│   ├── queue.ts
│   ├── settings.ts
│   ├── stream.ts
│   ├── tags.ts
│   └── users.ts
├── auth.ts
├── config.ts
├── index.ts
├── totp.test.ts
├── totp.ts
├── types.d.ts
└── version.ts
```

</details>

<details>
<summary>web/src</summary>

```text
├── app/
│   ├── shell/
│   │   └── AppShell.tsx
│   ├── main.tsx
│   ├── providers.tsx
│   └── router.tsx
├── features/
│   ├── auth/
│   │   ├── Account.tsx
│   │   ├── app-context.tsx
│   │   ├── AuthPage.tsx
│   │   ├── TwoFactorPanel.tsx
│   │   ├── UsersPanel.tsx
│   │   └── useVisibleSections.ts
│   ├── catalog/
│   │   ├── Actors.tsx
│   │   ├── channel-icons.ts
│   │   ├── ChannelEditDialog.tsx
│   │   ├── Channels.tsx
│   │   ├── Producers.tsx
│   │   └── Tags.tsx
│   ├── downloads/
│   │   ├── DownloadDialog.tsx
│   │   ├── Downloads.tsx
│   │   ├── offline-storage.ts
│   │   └── offline.ts
│   ├── library/
│   │   ├── History.tsx
│   │   ├── Home.tsx
│   │   ├── VideoBrowser.tsx
│   │   ├── VideoCard.tsx
│   │   ├── VideoMetadataDialog.tsx
│   │   ├── VideoRail.tsx
│   │   └── Videos.tsx
│   ├── player/
│   │   ├── components/
│   │   │   ├── PlayerControls.tsx
│   │   │   ├── PlayerMenus.tsx
│   │   │   ├── PlayerOverlays.tsx
│   │   │   └── PlayerTimeline.tsx
│   │   ├── hooks/
│   │   │   ├── useFullscreen.ts
│   │   │   ├── useHlsPlayback.ts
│   │   │   ├── useMediaSession.ts
│   │   │   ├── usePlaybackProgress.ts
│   │   │   ├── usePlayerGestures.ts
│   │   │   └── usePlayerKeyboardShortcuts.ts
│   │   ├── player-selectors.ts
│   │   ├── Player.tsx
│   │   ├── player.types.ts
│   │   └── StatsPanel.tsx
│   ├── playlists/
│   │   ├── playlist-playback.ts
│   │   ├── Playlist.tsx
│   │   ├── PlaylistPanel.tsx
│   │   ├── Playlists.tsx
│   │   └── SaveToPlaylist.tsx
│   ├── queue/
│   │   ├── queue-context.tsx
│   │   ├── Queue.tsx
│   │   ├── QueueDownloadDialog.tsx
│   │   └── QueuePanel.tsx
│   ├── settings/
│   │   ├── ui/
│   │   │   └── SettingsControls.tsx
│   │   ├── AppearanceSettings.tsx
│   │   ├── ChannelRowsEditor.tsx
│   │   ├── HomeSettings.tsx
│   │   ├── MediaSettings.tsx
│   │   ├── PasswordPanel.tsx
│   │   ├── PlaybackSettings.tsx
│   │   ├── SecuritySettings.tsx
│   │   ├── settings.types.ts
│   │   ├── SettingsPage.tsx
│   │   ├── ShortsSettings.tsx
│   │   ├── SizeCharts.tsx
│   │   ├── SystemOverview.tsx
│   │   ├── SystemSettings.tsx
│   │   └── useSettingsForm.ts
│   ├── shorts/
│   │   └── Shorts.tsx
│   └── watch/
│       ├── components/
│       │   ├── WatchChapters.tsx
│       │   ├── WatchSidebar.tsx
│       │   └── WatchVideoDetails.tsx
│       ├── hooks/
│       │   ├── useWatchNavigation.ts
│       │   ├── useWatchOfflineVideo.ts
│       │   └── useWatchVideoData.ts
│       ├── linkify.tsx
│       └── Watch.tsx
├── shared/
│   ├── api/
│   │   ├── client.ts
│   │   ├── errors.ts
│   │   └── types.ts
│   ├── i18n/
│   │   ├── index.test.ts
│   │   ├── index.tsx
│   │   ├── LanguageSelector.tsx
│   │   ├── locales.ts
│   │   └── messages.ts
│   ├── theme/
│   │   └── accent.ts
│   ├── ui/
│   │   ├── Common.tsx
│   │   ├── Icons.tsx
│   │   ├── Logo.tsx
│   │   └── SortableList.tsx
│   ├── utils/
│   │   ├── chapters.test.ts
│   │   ├── chapters.ts
│   │   ├── format.test.ts
│   │   └── format.ts
│   └── brand.ts
└── styles/
    ├── app.css
    ├── auth.css
    ├── base.css
    ├── catalog-editor.css
    ├── catalog.css
    ├── components.css
    ├── dialogs.css
    ├── downloads.css
    ├── forms.css
    ├── layout-account.css
    ├── layout-responsive.css
    ├── layout-shell.css
    ├── library.css
    ├── player-controls.css
    ├── player-feedback.css
    ├── player-overlays.css
    ├── player-surface.css
    ├── player-timeline.css
    ├── playlists.css
    ├── queue.css
    ├── settings-charts.css
    ├── settings-security.css
    ├── settings.css
    ├── shorts.css
    ├── tokens.css
    ├── utilities.css
    └── watch.css
```

</details>
