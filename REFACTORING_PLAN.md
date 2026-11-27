# План рефакторинга PinchTube

## Цель

Сохранить нынешнее поведение приложения и API, но сделать кодовую базу
предсказуемой для изменений:

- ни один прикладной TypeScript/TSX-модуль не должен разрастаться до тысячи строк;
- фронтенд должен быть организован по фичам, а не по общим папкам `pages`,
  `components` и `lib`;
- серверные HTTP-обработчики не должны одновременно заниматься валидацией,
  бизнес-правилами и SQL;
- стили должны лежать рядом с фичами/компонентами, а не в едином `app.css`;
- рефакторинг не меняет публичные URL, формат ответов API, схему БД или
  пользовательское поведение без отдельной задачи на это.

## Зафиксированная картина на 2026-11-27

| Зона | Состояние | Риск |
| --- | --- | --- |
| `web/src/styles/app.css` | 4 131 строка, стили всего приложения в одном файле | высокий: конфликты селекторов и опасные правки |
| `web/src/player/Player.tsx` | 1 802 строки: HLS, жесты, Media Session, UI контролов и меню | очень высокий: сложно изолированно менять плеер |
| `web/src/pages/Settings.tsx` | 1 630 строк: четыре вкладки, локальный draft, системные операции, пароль | высокий |
| `server/src/lib/videos.ts` | 848 строк: доступ, DTO, SQL видео/каналов, очередь, статистика размеров | высокий: разные домены в одном модуле |
| `server/src/library/scanner.ts` | 635 строк: обход ФС, NFO, БД, состояние скана | высокий |
| `server/src/media/transcoder.ts` | 634 строки: планирование, ffmpeg-аргументы, процессы, cache/reaper | высокий |
| HTTP/API | часть route-модулей напрямую выполняет SQL и приводит `params/body` к `any` | средний: дублирование правил/валидации |
| Проверки | тестов, линтера и lock-файлов нет; локальный Node не установлен | высокий: нельзя надёжно доказать отсутствие регрессий |

Текущая структура уже имеет хорошие зачатки: отдельные `routes`, `media`,
`library`, React-страницы и контексты. Переписывать приложение или менять
фреймворки не нужно.

## Правила, которые вводим до переноса

1. Маленькие переносы: один домен/фича за коммит. Сначала перенос с теми же
   экспортами, затем внутреннее упрощение. Никаких массовых "format + rewrite"
   в одном PR.
2. Направление зависимостей:
   `route/controller -> service -> repository`, а для UI
   `feature/page -> feature components/hooks -> shared`.
   Нижний слой не импортирует верхний.
3. В HTTP-слое остаются только разбор запроса, вызов use-case и HTTP-ответ.
   SQL — только в repository; правила доступа и операции — только в service.
4. Каждый новый модуль — ориентир до 250–350 строк. Исключения (например,
   миграции и статический список иконок) документируются рядом.
5. Вначале сохраняем существующие URL, JSON-контракты, CSS classnames и
   DOM-структуру там, где она важна для UI. Изменения поведения — отдельным
   этапом и с тестом.
6. Не создавать "общую" свалку: в `shared` попадает только код, используемый
   минимум двумя независимыми фичами. Всё остальное остаётся внутри фичи.

## Целевая структура

```text
server/src/
  app/
    create-app.ts                 # Fastify, hooks, static и регистрация маршрутов
    lifecycle.ts                  # запуск/остановка фоновых сервисов
    security.ts                   # CSP, auth/CSRF hooks
  modules/
    auth/{auth.service,auth.repository,auth.routes,auth.types}.ts
    library/
      {library.routes,library.service,library.repository,library.types}.ts
      scanner/{scan-runner,scan-files,scan-persistence,scan-state}.ts
      metadata/{nfo,ffprobe,chapters}.ts
    video/{video.repository,video.service,video.mapper,video.types}.ts
    queue/{queue.repository,queue.service,queue.routes}.ts
    playlists/{playlists.repository,playlists.service,playlists.routes}.ts
    catalog/{actors,producers,tags,channels}.{repository,service,routes}.ts
    media/{stream.routes,image.routes,downloads.routes}.ts
    settings/{settings.service,settings.repository,settings.schema,settings.routes}.ts
    transcode/{job-manager,ffmpeg-args,segment-store,reaper}.ts
  db/{client,migrate,schema}.ts
  shared/{http-errors,ids,logger}.ts
  index.ts                        # только вызов createApp/start

web/src/
  app/{main,router,providers,global.css}.tsx
  features/
    player/{Player,PlayerControls,PlayerMenus,useHls,usePlayerGestures,
            useMediaSession,player.css}.tsx
    settings/{SettingsPage,MediaSettings,SecuritySettings,AppearanceSettings,
              SystemSettings,settings-form,settings.css}.tsx
    library/{VideoBrowser,VideoCard,VideoRail,video.css}.tsx
    watch/{WatchPage,WatchMetadata,WatchQueue,watch.css}.tsx
    queue/{QueuePage,queue-context,queue.css}.tsx
    playlists/{...}/
    downloads/{...}/
    channels/{...}/
    people/{actors,producers}/
    tags/{...}/
    auth/{AuthPage,...}/
  shared/
    api/{client,types,errors}.ts
    ui/{Button,Dialog,Spinner,Icons,Logo,...}.tsx
    hooks/{...}.ts
    utils/{format,chapters,linkify,...}.ts
    styles/{tokens,reset,layout,utilities}.css
```

Папки не надо переносить целиком заранее. Целевая структура — направление для
каждой конкретной фичи; временные compatibility re-export допустимы только в
одном коммите переноса и затем удаляются.

## Очерёдность работ

### 0. Создать страховочную сетку — обязательно первым PR

1. Зафиксировать package manager и добавить lock-файлы, созданные на Node 22.
   В Dockerfile перейти с `npm install` на `npm ci` после появления lock-файлов.
2. Добавить корневые скрипты (или workspace) для `typecheck`, `build`, `lint`
   и `test`; до этого сохранить работающие `web` и `server` скрипты.
3. Добавить ESLint с TypeScript/React правилами и Prettier (или Biome — выбрать
   один инструмент). Включить как минимум: unused imports, запрет нового
   небезопасного `any`, import boundaries и ограничение сложности/размера
   файла как warning на время миграции.
4. Ввести Vitest:
   - unit-тесты чистой логики (`mergeOrder`, настройки, главы, выбор качества,
     ffmpeg-аргументы);
   - Fastify `app.inject()` smoke-тесты: health, auth-границы, 401/403, 404 API;
   - React Testing Library smoke-тесты auth/router и ключевых settings controls.
5. Добавить один Docker smoke-проход: сборка образа и `GET /api/health`.
6. В CI запускать `typecheck`, `test`, `build`; Docker smoke — хотя бы на PR,
   затрагивающих server/web/Dockerfile.

**Готово, когда:** текущий HEAD проходит проверки до первого функционального
переноса. Не "чинить" попутные баги в этом PR; оформить их отдельными задачами.

### 1. Упорядочить серверный composition root

1. Вынести из `server/src/index.ts` в `app/security.ts` константы security
   headers и hooks auth/CSRF/cache; в `app/create-app.ts` — создание Fastify,
   плагины, API и static; в `app/lifecycle.ts` — scanner/transcoder/download
   startup/shutdown.
2. Оставить в `index.ts` только `createApp()`/`start()` и обработку фатальной
   ошибки. Это позволит тестировать приложение через `app.inject()` без
   открытия порта и запуска тяжёлых фоновых задач.
3. Сохранить нынешний порядок middleware и registration routes: он влияет на
   авторизацию, CSP и SPA fallback.

**Готово, когда:** API health/auth и SPA fallback ведут себя идентично, а
`createApp({ startBackgroundServices: false })` доступен тестам.

### 2. Разрезать server data/business слой по доменам

Делать последовательно и с контрактными HTTP-тестами после каждого домена.

1. `lib/videos.ts` разбить на:
   - `modules/video`: `video.types`, `video.mapper`, `video.repository`,
     `video.service` — выборки, видимость, прогресс/просмотры;
   - `modules/catalog`: каналы, artwork и listing;
   - `modules/queue`: запросы и reorder очереди;
   - `modules/library`: библиотечная статистика и size breakdown.
   SQL, привязанный к одному агрегату, остаётся в его repository; `Viewer` и
   правила видимости становятся типизированным service API.
2. Перенести SQL из `routes/library.ts`, `routes/actors.ts`,
   `routes/producers.ts`, `routes/images.ts`, `routes/channels.ts` в repository.
   В routes ввести явно типизированные `Params`, `Query`, `Body` и маленькие
   parse/validate-функции; не пропускать `request.body as any` дальше.
3. Разобрать `settings.ts`: types/defaults, нормализация/валидация, repository
   хранения и service прав доступа. `routes/settings.ts` остаётся HTTP-адаптером.
4. Разобрать scanner: отдельно файловый обход, извлечение метаданных,
   persistence/upsert и отображаемое состояние scan. Не менять алгоритм
   инкрементального скана в ходе переноса.
5. Разобрать transcoder: генерация ffmpeg args, управление job lifecycle,
   работа с сегментами и reaper. Покрыть unit-тестами варианты hwaccel и
   защищённое удаление cache.
6. `db.ts` разделить на `db/client.ts`, `db/schema.ts`, `db/migrate.ts`.
   Версию и каждый migration оставить неизменными; миграции не переписывать.

**Готово, когда:** routes не содержат SQL, основные server-файлы меньше
~350 строк и API snapshot/contract-тесты подтверждают прежний формат ответов.

### 3. Перестроить frontend по фичам, сохранив UI

1. Вынести `main.tsx` в `app/main.tsx`, `app/router.tsx`, `app/providers.tsx`.
   Роуты оставить идентичными; добавлять lazy loading только отдельным
   измеримым улучшением, чтобы не смешивать изменение загрузки с рефакторингом.
2. Распределить текущие `components`, `pages` и `lib` по владельцам фич.
   Начать с наиболее локальных (auth, queue, playlists, downloads), затем
   catalog/library, watch, settings, player. Shared UI оставить только для
   переиспользуемых примитивов: Dialog/Button/Spinner/Icons/Logo.
3. Разрезать `Player.tsx` без смены публичного props/ref API:
   - `useHls` — создание/настройка HLS, уровни и ошибки;
   - `usePlaybackProgress` — сохранение позиции;
   - `usePlayerGestures` — touch, brightness, volume и HUD;
   - `useMediaSession` — OS media controls;
   - `PlayerControls`, `PlayerTimeline`, `PlayerMenus`, `PlayerOverlays` — UI;
   - `player.types`/`player.constants` — общие типы/константы.
   Сначала зафиксировать ручной test matrix для desktop/mobile/fullscreen,
   субтитров, chapters, HLS и original stream.
4. Разрезать `Settings.tsx`:
   - `settings-form` (draft, dirty/save/reset и typed patch);
   - `MediaSettings`, `SecuritySettings`, `AppearanceSettings`,
     `SystemSettings`;
   - `ChannelRowsEditor` и `PasswordPanel` как независимые feature components;
   - `Row`, `Toggle`, `NumberField`, `Choice`, `ColourPicker` — в local
     `settings/ui`, переносить в shared только при втором реальном потребителе.
5. Типизировать API client: endpoint-функции или сгруппированные clients по
   домену вместо строк URL и `any` в каждом компоненте. Вынести общую обработку
   ошибок API в `shared/api`.

**Готово, когда:** `Player.tsx` и `SettingsPage.tsx` — композиции до ~300 строк,
а поведение роутов, очереди, плеера и сохранения настроек совпадает с baseline.

### 4. Разрезать CSS без визуального редизайна

1. Оставить `app/global.css` только для tokens, reset, базовых html/body и
   layout shell. Вынести `tokens.css`, `reset.css`, `layout.css`,
   `utilities.css` в `shared/styles`.
2. Переносить CSS вместе с владельцем компонента: `player.css`, `watch.css`,
   `settings.css`, `video.css`, `queue.css`, `auth.css` и т.д. На первом шаге
   не переименовывать классы и не менять specificity.
3. После каждого выноса открыть desktop и узкий viewport; проверять active,
   hover, focus-visible, modal, theater/fullscreen и `prefers-color-scheme`.
4. Лишь после стабилизации разрешить CSS Modules или другую изоляцию. Массовый
   переход на Modules в том же цикле, что и перенос файлов, запрещён.

**Готово, когда:** глобальный CSS меньше ~500 строк, стили каждой фичи лежат
рядом с ней, а визуальный regression checklist пройден.

### 5. Ужесточить типы и удалить временные мосты

1. Заменить `any` в API boundary на `unknown` + parsers/types. Приоритет:
   server routes, settings payload, video metadata, HLS/MediaSession adapters.
2. Включить `noImplicitAny: true` (сейчас конфиг явно разрешает неявный `any`)
   и постепенно добавить `noUncheckedIndexedAccess` после устранения ошибок.
3. Удалить временные re-export, старые пустые директории и dead code только
   после того, как все импорты указывают на новую структуру.
4. Ввести CI budget: новые файлы >350 строк и новые `any` — ошибка/требуют
   обоснованного suppression. Не применять лимит ретроспективно до миграции.

## Порядок PR и контрольные точки

1. Tooling + tests + CI (без переноса бизнес-кода).
2. Server composition root.
3. Video/catalog/queue server modules.
4. Settings + library scanner + transcode server modules.
5. Frontend foundation/router/API client.
6. Небольшие frontend features.
7. Player и Watch (отдельный PR с расширенным ручным прогоном).
8. Settings feature (отдельный PR).
9. CSS extraction — малыми PR, параллельно с владельцем фичи.
10. Strict types, cleanup и включение budgets.

Перед каждым PR: `typecheck`, unit/HTTP tests, production build. После PR,
который затрагивает плеер, scanner, transcoder, БД или авторизацию: Docker
smoke и ручной checklist. Для migration-содержащих изменений — копия реальной
SQLite БД и проверка upgrade/rollback strategy; schema rewrite не допускается.

## Что сознательно не делать в этом рефакторинге

- не менять Fastify, React Router, SQLite, HLS.js или Docker-стек;
- не добавлять state manager только ради структуры;
- не менять все API endpoints на REST "красивее";
- не объединять рефакторинг со сменой дизайна, локализацией или новыми фичами;
- не выполнять bulk rename CSS-классов и бизнес-логики в одном PR;
- не переписывать миграции базы и не менять existing user data без отдельного
  плана миграции и backup/restore проверки.

## Риски и как их снимать

| Риск | Защита |
| --- | --- |
| Плеер ломается только на телефоне/в fullscreen | отдельный manual matrix, не менять `Player` API, browser smoke |
| Случайно меняется авторизация/CSRF | `app.inject()` тесты 401/403/public routes до и после переноса hooks |
| Scanner или transcoder удаляет/пересоздаёт не то | чистые unit-тесты args/path, temp fixture library, Docker smoke |
| CSS меняет видимость/слои меню | переносить без переименований, visual checklist на desktop/mobile |
| Новая структура создаёт циклические импорты | ESLint import-boundary/cycle rules и однонаправленные слои |
| Рефакторинг затягивается | один домен на PR, метрики: file size, `any`, test coverage критичной логики |

## Приёмка всего рефакторинга

- Все существующие маршруты UI и API сохраняют URL и контракт.
- `web` и `server` проходят typecheck, tests и production build на Node 22.
- Docker image собирается и `/api/health` отвечает успешно.
- Нет application TS/TSX/CSS файла больше 500 строк без явного обоснования;
  целевой обычный предел — 350 строк.
- Routes не содержат SQL; `db` импортируется только repository/migration слоями.
- `app.css` больше не монолит; стили принадлежат компонентам/фичам.
- Ручной smoke пройден: setup/login/logout, library search/filter, watch/HLS,
  chapters/subtitles/fullscreen, queue/playlists, downloads, settings/admin,
  scan и graceful shutdown.
