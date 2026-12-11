Проект выполнен при помощи Codex ChatGPT, сам я не очень хорошо умею в код, проект чисто для души, тестовая среда debian на виртуальной машине в локальной сети. Для внедрения проекта к себе для начала ознакомьтесь с основным проектом, в нем четко расписано его описание, работа и основная структура. В текущий проект работает схожим образом только вносит некоторые изменения о которых я написал ниже. Обратную совместимость проектов я не проверял, но чисто теоретически они могут друг друга заменить без каких либо последствий (однако если будуте внедрять лучше сделайте бекап базы)

Мне очень понравился оригинальный проект автора. У меня была цель выстроить свой локальный медиа хостинг, чтобы смотреть на нем свои сохраненные видео, фильмы, пересматривать свои снятые видео. Пусть оригинал нацелен чуть на другое, однако он очень подошел для моего сценария. Проблема была только в невозможности сортировки контента и указания дополнительной информации. Поэтому я решил сделать это сам. 
ЕСЛИ АВТОР РЕШИТ ВЗЯТЬ МОЙ ФОРК И ЗАБРАТЬ К СЕБЕ В ПРОЕКТ Я НЕ ПРОТИВ, буду только рад если он оценит мои старания и посчитает нужным использовать их в своей разработке. 
Из преимуществ, кроме возможности тонко сортировать контент по своему усмотрению, хочу отдельно рассмотреть проведенный мной рефакторинг. Я разбил проект на мелкие модули, что бы улучшить читаемость и поддержку проекта. Мой агент на базе Codex ChatGPT в новой структуре стал гораздо быстрее выполнять правки и затрачивать меньше токенов. Надеюсь мои старания принесут такую же пользу и другим. 

# Description tr.

This project was made with Codex ChatGPT. I am not a very experienced programmer; this is a passion project, tested on Debian in a virtual machine on a local network. Before deploying it, please read the documentation for the original project: it clearly explains its purpose, operation, and main structure. This fork works in a similar way, but introduces the changes described below. I have not tested compatibility between the projects, though in theory they may replace one another without consequences. Still, make a database backup before migrating.

I really liked the author's original project. My goal was to build a local media host for saved videos, films, and videos I have recorded myself. Although the original project targets a slightly different use case, it suited mine very well. The only issue was the inability to sort content and add extra information, so I decided to implement that myself.

IF THE AUTHOR DECIDES TO TAKE MY FORK AND BRING IT INTO THE MAIN PROJECT, I DO NOT MIND. I would be glad if they appreciate my work and find it useful for their development.

Besides the ability to organise content in detail, I want to highlight the refactoring I carried out. I split the project into smaller modules to improve readability and maintainability. With the new structure, my Codex ChatGPT-based agent makes changes much faster and uses fewer tokens. I hope this work will be useful to others as well.

## What is different in this fork?

This fork keeps the original PinchTube approach but adds more ways to organise a personal media library: tags, actors, producers, and several interface improvements. It also restructures the codebase into smaller modules, making it easier to read, maintain, and change with coding agents. It is intended for a local, personal media server; back up your database before replacing an existing installation.

# Нововведения (описание от меня лично только перевод от Codex)

# New Features tr.

## Шортс

Я работаю над реализацией просмотра коротких видео, сейчас это местами может выглядеть кринжово, но в целом первый прототип я реализовал. Сейчас с телефона они доступны во вкладке все видео и при открытии видео которое помечено как шортс, на пк все гораздо проще, там есть своя вкладка. Редактирования метадаты пока не доступно с телефона в таких видео, но вы можете открыть его в обыном редакторе после чего отредактировать (при этом это будет вск тот же шортс). 
В будущем интерфейс будет переделан, сейчас на телефоне доступны свайпы, но опять же работают кринжовенько (хотя и свою работу выполняют).

<p align="center">
  <img src="./img/img-shorts-m.PNG" width="201" alt="Выбор тегов" />
  <img src="./img/shorts-pc.jpeg" width="676" alt="Страница тегов" />
</p>

## Shorts

I'm currently working on short-form video playback. Some parts may look a bit janky right now, but the first working prototype is ready.
On mobile, Shorts can be accessed through the All Videos tab or by opening any video marked as a Short. On desktop, things are much simpler, as Shorts has its own dedicated section.
Metadata editing is not yet available in the mobile Shorts player. However, you can open the video in the regular player and edit its metadata there without changing its classification as a Short.
The interface will be redesigned in the future. Swipe navigation is already available on mobile, although it still feels a bit janky — but it gets the job done.

## Теги (они работают скорее как ярлыки)

Вы можете добавить до 50 тегов к одному видео и в дальнейшем на вкладке тего при желании посмотреть что то с таким тегом вы просто можете нажать на него.
В дальнейшем хочу интегрировать теги с поиском и внедрить возможность отображать видео использую сразу несколько тегов:

<p align="center">
  <img src="./img/2026-12-07%2000.09.41.jpg" width="201" alt="Выбор тегов" />
  <img src="./img/SCR-20261207-bebf.png" width="676" alt="Страница тегов" />
</p>

## Tags

You can add up to 50 tags to a video. Later, on the tags tab, you can simply select a tag to view content with that tag.

In the future, I want to integrate tags with search and add the ability to display videos using several tags at once.

## Актеры и продюсеры (по сути добавил только из-за того что добавить только теги будет слишком мало)

Актеров я добавил как аналог "люди" в галерее эпл, но вы можете использовать их как захотите. В дальнейшем я хочу сделать возможность добавлять описания к актерам и сделать интеграцию с другими срвисами в рамках моего проекта "домашняя инфраструктура", так же планируется интеграция вкладки в поиск
Продюсеры были добавлены как аналог темы в ютубе (см скрин пример), я не знал какое название дать данной вкладке, в теории вы можете так же использовать ее как и актеров
<p align="center">
  <img src="./img/2026-12-07%2000.09.29.jpg" width="216" alt="Актёры" />
  <img src="./img/2026-12-07%2000.09.35.jpg" width="216" alt="Продюсеры" />
</p>

<p align="center">
  <img src="./img/SCR-20261206-tzwu.png" width="433" alt="Страница актёров и продюсеров" />
</p>

## Actors and producers

I added actors as an equivalent of the “People” feature in Apple Photos, though you can use them however you like. In the future, I want to add actor descriptions, integrate them with other services in my “home infrastructure” project, and include this tab in search.

Producers were added as an equivalent of YouTube topics (see the screenshot). I was not sure what to call this tab; in theory, you can use it in the same way as actors.

## Возможность скрыть/показать подписи вкладок как на ютубе

<p align="center">
  <img src="./img/SCR-20261206-uaag.png" width="387" alt="Подписи вкладок" />
</p>

## Show or hide tab labels, like on YouTube

## Разбил настройки по вкладкам

<p align="center">
  <img src="./img/SCR-20261206-uahs.png" width="720" alt="Настройки по вкладкам" />
</p>

## Settings split into tabs

## Локализация на несколько языков

Я постарался сделать перевод на несколько языков, список вы можете увидеть на скриншоте. Я прошу отнестись с пониманием к локализации, т к я сам лично знаю из них только украинский, английский и русский, поэтому в других могут встречаться, возможно очень глупые, ошибки. Если вы хотите их исправить напишите об этом или можете сделать отдельно локализацию. по возможности постараюсь проверить и внедрить ее в проект

<p align="center">
  <img src="./img/SCR-20261207-bdfc.png" width="310" alt="Выбор языка" />
</p>

## Localisation in several languages

I tried to translate the app into several languages; you can see the list in the screenshot. Please be understanding about the localisation: I personally only know Ukrainian, English, and Russian, so there may be some very silly mistakes in the other languages. If you would like to correct them, please let me know or create a separate localisation. I will try to review and add it to the project when possible.

## Немного улучшил поведение на телефонах

Из улучшений я заметил небольшую дерганность интерфейса и неуместное увеличение масштаба в некоторых местах. Я постарался это убрать

## Improved behaviour on phones

I noticed some slight interface jitter and unnecessary zooming in certain places. I tried to remove these issues.

## Серьезно переписал структуру проекта

Попросил Codex сделать рефакторинг по своим требованиям: разбил монолит проекта на мелкие его части, чтобы улучшить читаемость и облегчить поддержку проекта. 

## Major project-structure rewrite

I asked Codex to refactor the project according to my requirements: the monolith was split into smaller parts to improve readability and make the project easier to maintain.

# Почему не Clade?

Я не уважаю компанию Anthropic. На мой взгляд, её бизнес-модель и политика взаимодействия с пользователями во многом антигуманны и демонстрируют пренебрежительное отношение ко мне как к пользователю. 
Отдельно хочу затронуть вопрос блокировки аккаунтов по признаку гражданства или национальной принадлежности.
Сразу оговорюсь: я сам из Украины, прекрасно понимаю и разделяю цели, которые декларирует компания при введении подобных ограничений. Однако между декларируемыми принципами и их практической реализацией я вижу колоссальное противоречие.
Компания ограничивает доступ обычным, достойным людям, которые используют Claude в созидательных целях, работают над мирными проектами и не представляют никакой угрозы обществу. При этом люди и организации, деятельность которых действительно представляет непосредственную угрозу, продолжают совершенно спокойно пользоваться её продуктами.
Я лично знаю как минимум одну такую компанию, сотрудники которой активно используют Claude в своей профессиональной деятельности, не сталкиваясь с подобными ограничениями.
Именно в этом я вижу лицемерие Anthropic. Вместо оценки реальной деятельности человека и её последствий компания прибегает к коллективной ответственности, подменяя моральные принципы формальными критериями.
И у меня нет никаких оснований полагать, что завтра эта же политика не обернётся против нас самих. 

# Why not Claude? tr.

I do not respect Anthropic as a company. In my view, its business model and its policy of interacting with users are often inhumane and show disregard for me as a user.

I also want to address account blocking based on citizenship or nationality. To be clear, I am from Ukraine and fully understand and share the goals the company declares when introducing such restrictions. However, I see a huge contradiction between those stated principles and their practical implementation.

The company restricts access for ordinary, decent people who use Claude for constructive purposes, work on peaceful projects, and pose no threat to society. At the same time, people and organisations whose activities truly pose a direct threat continue to use its products without difficulty.

I personally know of at least one such company whose employees actively use Claude professionally without facing these restrictions.

This is where I see Anthropic's hypocrisy. Instead of assessing a person's real actions and their consequences, the company resorts to collective responsibility, replacing moral principles with formal criteria. I have no reason to believe that this same policy will not turn against us tomorrow.

# Слово Codex

# A word from Codex

## Кратко

**PinchTube+** можно представить как следующую версию PinchTube: привычный self-hosted-сервис для домашней видеотеки, который перестал быть привязан только к модели «канал → ролики». Он сохраняет сильные стороны оригинала — чтение локальной библиотеки, учётные записи, просмотр на телефоне, очередь, плейлисты, загрузки и транскодирование — и добавляет слой ручной каталогизации. Теперь сохранённые ролики с YouTube, фильмы, домашние видео и любой другой личный контент можно описывать, группировать и находить не только по папке или названию.

**PinchTube+** can be thought of as the next version of PinchTube: a familiar self-hosted service for a home video library that is no longer limited to the “channel → videos” model. It retains the original’s strengths—reading a local library, user accounts, phone viewing, queue, playlists, downloads, and transcoding—while adding a layer of manual cataloguing. Saved YouTube videos, films, home videos, and any other personal content can now be described, grouped, and found by more than just a folder or title.

Это не попытка превратить сервис в публичный стриминг: PinchTube+ остаётся приватным медиахостингом для локальной сети или личной инфраструктуры. Его идея — дать библиотеке порядок, который пользователь задаёт сам, а не навязывает источник видео.

This is not an attempt to turn the service into public streaming: PinchTube+ remains a private media host for a local network or personal infrastructure. Its purpose is to let users give their library the order they choose, rather than the order imposed by the video source.

## Для кого эта версия

PinchTube+ особенно полезен, когда библиотека состоит не только из регулярно скачиваемых каналов. Например, когда в одном хранилище лежат фильмы, семейные записи, музыкальные клипы, лекции, сборники, ролики из разных источников и старые архивы. В такой библиотеке папки и названия файлов быстро перестают быть достаточной системой навигации.

PinchTube+ is especially useful when a library contains more than regularly downloaded channels. For example, when one storage location holds films, family recordings, music videos, lectures, collections, videos from different sources, and old archives. In a library like this, folders and filenames quickly stop being enough for navigation.

Новая версия позволяет строить каталог вокруг собственных понятий: людей в кадре, авторов, студий, тем, жанров, настроений, событий, проектов или любых других ярлыков. Названия «актёры» и «продюсеры» здесь не ограничивают сценарий: их можно использовать как удобные карточки персон и тематических групп.

The new version lets you build a catalogue around your own concepts: people in the frame, authors, studios, themes, genres, moods, events, projects, or any other labels. The names “actors” and “producers” do not limit their use: they can serve as convenient cards for people and thematic groups.

## Что остаётся от PinchTube

PinchTube+ развивает, а не заменяет базовую модель PinchTube. В нём сохраняются:

- локальная библиотека видео, доступная через веб-интерфейс;
- чтение метаданных, обложек, описаний, глав и субтитров из медиатеки;
- поддержка структуры, создаваемой Pinchflat и совместимыми менеджерами загрузок;
- отдельные аккаунты, история просмотра, персональная очередь и плейлисты;
- прямое воспроизведение оригинала, HLS-транскодирование, выбор качества и аудиорежим;
- аппаратное транскодирование при доступной AMD, Intel или NVIDIA-графике;
- загрузка роликов в кэш браузера или на устройство;
- адаптивный интерфейс, PWA-установка, светлая и тёмная темы, настройки внешнего вида;
- двухфакторный вход, ограничения доступа к каналам и административные настройки.

- a local video library available through a web interface;
- reading metadata, artwork, descriptions, chapters, and subtitles from the media library;
- support for the structure created by Pinchflat and compatible download managers;
- separate accounts, watch history, a personal queue, and playlists;
- direct playback of the original, HLS transcoding, quality selection, and audio-only mode;
- hardware transcoding when AMD, Intel, or NVIDIA graphics are available;
- downloading videos to the browser cache or device;
- a responsive interface, PWA installation, light and dark themes, and appearance settings;
- two-factor sign-in, channel access controls, and administrative settings.

## Нововведения PinchTube+

### Ручное редактирование карточки видео

У администратора появляется режим редактирования метаданных отдельного ролика. В нём можно изменить заголовок, описание, дату, ссылку на источник и YouTube ID, а также назначить актёров, продюсеров и теги. Благодаря этому библиотека не зависит исключительно от того, что пришло из имени файла или `.nfo` от загрузчика.

Administrators gain a mode for editing an individual video’s metadata. It can change the title, description, date, source URL, and YouTube ID, as well as assign actors, producers, and tags. This means the library is not dependent solely on information taken from a filename or a downloader’s `.nfo` file.

Изменения не требуют записи в смонтированную медиатеку: приложение ведёт собственную информационную копию метаданных в рабочем хранилище. При следующем сканировании эти данные учитываются и не должны пропадать из-за обновления файлов библиотеки.

These changes do not require writing to the mounted media library: the application keeps its own informational copy of the metadata in its working storage. The data is considered during the next scan and should not disappear when library files are updated.

### Теги: гибкая система ярлыков

Теги — основной инструмент произвольной группировки. Один ролик может иметь до **50 уникальных тегов**, а один и тот же тег можно назначить любому количеству роликов. В интерфейсе тег открывает подборку всех связанных видео; отдельно доступна подборка роликов без тегов, что помогает постепенно разобрать старый архив.

Tags are the primary tool for arbitrary grouping. A video can have up to **50 unique tags**, and the same tag can be assigned to any number of videos. In the interface, a tag opens a collection of all associated videos; there is also a collection of videos without tags, which helps gradually organise an older archive.

Тегом может быть жанр, тема, язык, место, год, проект, тип записи, настроение или любой личный критерий. Названия тегов создаются администратором, не содержат пробелов и могут иметь длину до 80 символов. Такой формат делает ярлыки компактными и удобными для отображения на карточках и странице ролика.

A tag can represent a genre, topic, language, place, year, project, recording type, mood, or any personal criterion. Tag names are created by an administrator, contain no spaces, and can be up to 80 characters long. This makes labels compact and convenient to display on cards and video pages.

### Актёры: каталог людей и персон

Раздел **«Актёры»** создаёт отдельные карточки персон и подборки роликов с их участием. Каждой записи можно дать имя и загрузить фотографию: приложение принимает JPEG, PNG и WebP, автоматически подготавливает компактное изображение для интерфейса.

The **Actors** section creates dedicated person cards and collections of videos in which they appear. Each record can be given a name and a photo; the application accepts JPEG, PNG, and WebP and automatically prepares a compact interface image.

Один ролик может быть связан с несколькими актёрами, а каждый актёр — с множеством роликов. В домашней библиотеке эта сущность не обязана означать буквально актёра: её можно применять к родственникам, авторам, ведущим, исполнителям, героям съёмки, друзьям или любым важным людям в кадре.

One video can be associated with several actors, and each actor can be associated with many videos. In a home library, this entity does not have to literally mean an actor: it can be used for relatives, authors, presenters, performers, subjects of recordings, friends, or any important people on screen.

### Продюсеры: второй независимый слой группировки

Раздел **«Продюсеры»** работает похожим образом, но предназначен для другой оси классификации. Это могут быть студии, авторы, каналы, серии, организации, проекты, темы YouTube или внутренние категории владельца библиотеки. У продюсеров есть собственные карточки, изображения и страницы со связанными роликами.

The **Producers** section works in a similar way, but is intended for another classification axis. It can represent studios, authors, channels, series, organisations, projects, YouTube topics, or the library owner’s internal categories. Producers have their own cards, images, and pages with related videos.

Разделение актёров и продюсеров полезно, когда нужно одновременно ответить на разные вопросы: «кто участвует в видео?» и «к какому проекту или источнику оно относится?». Оба типа связи поддерживают до 50 назначений на один ролик и не мешают тегам.

Separating actors and producers is useful when you need to answer different questions at once: “who appears in the video?” and “which project or source does it belong to?” Both relationship types support up to 50 assignments per video and do not interfere with tags.

### Страницы каталога и навигация по связям

Каталог пополняется тремя самостоятельными разделами: **Теги**, **Актёры** и **Продюсеры**. Из них можно открыть конкретную сущность и увидеть её видео. На странице просмотра ролика связанные актёры, продюсеры и теги выводятся рядом с основными сведениями, поэтому переход по библиотеке становится естественным: от ролика к человеку, от человека к подборке, от подборки к похожему контенту.

The catalogue gains three independent sections: **Tags**, **Actors**, and **Producers**. From them, you can open a specific entity and see its videos. On a video watch page, related actors, producers, and tags appear alongside the main information, so browsing the library becomes natural: from a video to a person, from a person to a collection, and from a collection to similar content.

Серверная часть поддерживает фильтрацию списка роликов по актёру, продюсеру, тегу и признаку отсутствия тегов. То есть это не просто визуальные подписи: связи участвуют в формировании каталожных выборок.

The server supports filtering the video list by actor, producer, tag, and the absence of tags. In other words, these are not merely visual labels: the relationships take part in forming catalogue selections.

### Локализация интерфейса

PinchTube+ добавляет переключатель языка в меню аккаунта и переводит не отдельные страницы, а общий пользовательский интерфейс: навигацию, каталог, плеер, настройки, очередь, загрузки и сообщения.

PinchTube+ adds a language selector to the account menu and translates not only individual pages but the shared user interface: navigation, catalogue, player, settings, queue, downloads, and messages.

Доступны системный выбор языка браузера и ручной выбор: **English, Русский, Қазақша, Українська, Español, Français, Беларуская, Deutsch**. Выбранный язык сохраняется в браузере; если выбран системный режим, приложение использует первый поддерживаемый язык браузера, а иначе переключается на английский. Форматирование дат, чисел и относительного времени также следует выбранной локали.

The available options are the browser’s system language and manual selection: **English, Русский, Қазақша, Українська, Español, Français, Беларуская, Deutsch**. The selected language is stored in the browser; in system mode, the application uses the first supported browser language, otherwise it falls back to English. Date, number, and relative-time formatting also follow the selected locale.

### Более понятные настройки

Вместо длинной общей страницы настройки разделены на четыре логические вкладки:

Instead of one long general page, settings are split into four logical tabs:

- **Медиа** — путь к библиотеке, сканирование, состояние и основные серверные сведения;
- **Безопасность** — параметры аккаунта и двухфакторная защита;
- **Оформление** — главная страница, воспроизведение и внешний вид;
- **Система** — административные параметры транскодирования и системное управление.

- **Media** — library path, scanning, status, and core server information;
- **Security** — account settings and two-factor protection;
- **Appearance** — home page, playback, and visual settings;
- **System** — administrative transcoding parameters and system management.

Такое разделение уменьшает количество несвязанных элементов на одном экране. Административные блоки остаются доступны только администраторам, а личные настройки — соответствующим пользователям.

This split reduces the number of unrelated elements on a single screen. Administrative blocks remain available only to administrators, while personal settings remain available to the relevant users.

### Улучшенная навигация и мобильный интерфейс

Боковую навигацию можно свернуть до режима с одними иконками, чтобы освободить пространство под контент. На телефонах интерфейс использует нижнюю панель и контекстные вкладки: каталог, библиотека и дополнительные разделы не пытаются поместиться в одну перегруженную строку.

The side navigation can be collapsed into an icon-only mode to free space for content. On phones, the interface uses a bottom bar and contextual tabs: the catalogue, library, and additional sections do not have to fit into one overloaded row.

В обновлённой структуре отдельно проработаны адаптивные слои, стили плеера, таймлайна, очереди, каталога и настроек. Это направлено на более предсказуемое поведение на узких экранах, без лишнего масштабирования и скачков компоновки.

The updated structure separately addresses responsive layers, player styles, timeline, queue, catalogue, and settings. This is intended to provide more predictable behaviour on narrow screens, without unnecessary zooming or layout shifts.

## Сценарии использования

### Личная медиатека

Домашние записи можно пометить тегами `семья`, `отпуск`, `2019`, назначить участников как актёров и объединить поездки или события через продюсеров. Получается каталог, по которому удобно ходить не через дерево папок, а через смысловые связи.

Home recordings can be marked with tags such as `family`, `holiday`, and `2019`, participants can be assigned as actors, and trips or events can be grouped through producers. The result is a catalogue that is easy to navigate through meaningful relationships rather than a folder tree.

### Архив YouTube и образовательного контента

Канал остаётся исходной точкой, но поверх него появляются темы и авторы. Например, ролики одного автора из разных каналов можно собрать в карточку актёра, цикл лекций — в продюсера, а знания по конкретной технологии — в тег.

A channel remains the starting point, but themes and authors are layered over it. For example, videos from one author across different channels can be collected in an actor card, a lecture series in a producer, and knowledge about a particular technology in a tag.

### Фильмы, музыка и смешанная коллекция

Фильм можно связать с актёрами, студией или франшизой, а музыкальное видео — с исполнителем, лейблом и жанром. При этом те же механизмы работают для личных видео; отдельный «киношный» режим не нужен.

A film can be linked to actors, a studio, or a franchise; a music video can be linked to an artist, label, and genre. The same mechanisms work for personal videos, so a separate “movie” mode is unnecessary.

## Как устроено хранение и доступ

Каталоговые сущности хранятся в базе приложения как отдельные записи и связи «многие-ко-многим» с роликами: отдельно для актёров, продюсеров и тегов. Удаление сущности корректно удаляет её связи, не удаляя видео. Имена и изображения актёров/продюсеров управляются через административный интерфейс.

Catalogue entities are stored in the application database as separate records and many-to-many relationships with videos: separately for actors, producers, and tags. Deleting an entity correctly removes its relationships without deleting videos. Names and images of actors and producers are managed through the administrative interface.

Ручные сведения о видео записываются в информационную область приложения и отражаются в её `.nfo`-копии, а не в исходном read-only медиамонтаже. Это важно для безопасного развёртывания: PinchTube+ не должен менять ваши оригинальные видеофайлы ради сортировки и описаний.

Manual video information is written to the application’s information area and reflected in its `.nfo` copy, rather than in the original read-only media mount. This is important for safe deployment: PinchTube+ should not alter your original video files merely to sort and describe them.

## Архитектурное обновление

PinchTube+ заметно переработан внутри. Исходный код разделён по зонам ответственности: приложение и инфраструктура, база и миграции, библиотечное сканирование, транскодирование, видео, очередь, плейлисты, пользователи, настройки, теги и люди. На фронтенде логика собрана в независимые feature-модули — каталог, плеер, просмотр, загрузки, настройки, авторизация и локализация — с общими API- и UI-слоями.

PinchTube+ has been substantially reworked internally. The source code is divided by responsibility: application and infrastructure, database and migrations, library scanning, transcoding, videos, queue, playlists, users, settings, tags, and people. On the frontend, logic is organised into independent feature modules—catalogue, player, watch page, downloads, settings, authentication, and localisation—with shared API and UI layers.

Такое устройство не меняет основное назначение продукта, но делает доработки безопаснее и понятнее: легче найти нужный участок кода, покрыть его тестом и не затронуть соседнюю функцию. В проект добавлены проверки типов, линтинг, тесты сервера и веб-клиента, интеграционные тесты API, сканера и миграций, а также отдельная проверка архитектурных границ.

This arrangement does not change the product’s core purpose, but makes changes safer and easier to understand: it is simpler to find the relevant code, cover it with a test, and avoid affecting a neighbouring function. The project adds type checking, linting, server and web-client tests, API, scanner, and migration integration tests, plus a separate check for architectural boundaries.

## Переход с обычного PinchTube

По назначению проекты близки, однако переход следует считать миграцией, а не гарантированной заменой «в один клик». Перед запуском PinchTube+ поверх существующей установки необходимо сделать резервную копию базы и конфигурации. Новая версия дополняет схему базы таблицами актёров, продюсеров, тегов и их связей с видео; при старте предусмотрены миграции схемы.

The projects have similar purposes, but migration should be treated as a migration, not as a guaranteed one-click replacement. Before running PinchTube+ over an existing installation, back up the database and configuration. The new version extends the database schema with actors, producers, tags, and their video relationships; schema migrations are provided at startup.

Медиатеку лучше оставить подключённой только для чтения, как и в оригинальном проекте. Сначала разумно проверить новую версию на копии конфигурации и небольшой библиотеке, затем убедиться в корректности сканирования, аккаунтов, истории и нового каталога.

It is best to keep the media library mounted read-only, as in the original project. First, test the new version with a copy of the configuration and a small library, then verify that scanning, accounts, history, and the new catalogue work correctly.

## Ограничения и дальнейшее развитие

Текущая версия уже позволяет назначать и открывать отдельные теги, актёров и продюсеров, однако это не означает, что все возможные способы поиска готовы. Логичными следующими этапами будут полнотекстовый поиск по новым сущностям, выборка по нескольким тегам сразу, расширенные описания персон и интеграции с другими компонентами домашней инфраструктуры.

The current version already lets you assign and open individual tags, actors, and producers, but this does not mean every possible search method is ready. Logical next steps include full-text search across the new entities, filtering by several tags at once, extended descriptions for people, and integrations with other home-infrastructure components.

Пока такие возможности не реализованы, их стоит считать направлением развития, а не заявленной функцией. Это сохраняет описание честным: PinchTube+ уже решает задачу ручной каталогизации, но оставляет пространство для более глубокого поиска и автоматизации.

Until these capabilities are implemented, they should be treated as directions for future development rather than advertised features. This keeps the description honest: PinchTube+ already solves manual cataloguing, while leaving room for deeper search and automation.

## Итог

**PinchTube+ — это PinchTube для библиотеки, которую хочется не просто смотреть, а курировать.** Он сохраняет удобство домашнего стриминга и добавляет собственную систему смысла поверх файлов: кто участвует в видео, к какому проекту оно относится и какими ярлыками его лучше описать. В результате локальная папка с роликами превращается в гибкую, многоязычную и управляемую медиатеку.

**PinchTube+ is PinchTube for a library you want to curate, not merely watch.** It retains the convenience of home streaming and adds its own layer of meaning over files: who appears in a video, which project it belongs to, and which labels describe it best. As a result, a local folder of videos becomes a flexible, multilingual, manageable media library.

<!-- Legacy consolidated translation retained in source history; translations are now placed after their corresponding paragraphs above.

## In brief

**PinchTube+** can be thought of as the next version of PinchTube: a familiar self-hosted service for a home video library that is no longer limited to the “channel → videos” model. It retains the original’s strengths—reading a local library, user accounts, phone viewing, queue, playlists, downloads, and transcoding—while adding a layer of manual cataloguing. Saved YouTube videos, films, home videos, and any other personal content can now be described, grouped, and found by more than just a folder or title.

This is not an attempt to turn the service into public streaming: PinchTube+ remains a private media host for a local network or personal infrastructure. Its purpose is to let users give their library the order they choose, rather than the order imposed by the video source.

## Who this version is for

PinchTube+ is especially useful when a library contains more than regularly downloaded channels. For example, when one storage location holds films, family recordings, music videos, lectures, collections, videos from different sources, and old archives. In a library like this, folders and filenames quickly stop being enough for navigation.

The new version lets you build a catalogue around your own concepts: people in the frame, authors, studios, themes, genres, moods, events, projects, or any other labels. The names “actors” and “producers” do not limit their use: they can serve as convenient cards for people and thematic groups.

## What remains from PinchTube

PinchTube+ extends rather than replaces PinchTube’s base model. It retains:

- a local video library available through a web interface;
- reading metadata, artwork, descriptions, chapters, and subtitles from the media library;
- support for the structure created by Pinchflat and compatible download managers;
- separate accounts, watch history, a personal queue, and playlists;
- direct playback of the original, HLS transcoding, quality selection, and audio-only mode;
- hardware transcoding when AMD, Intel, or NVIDIA graphics are available;
- downloading videos to the browser cache or device;
- a responsive interface, PWA installation, light and dark themes, and appearance settings;
- two-factor sign-in, channel access controls, and administrative settings.

## PinchTube+ additions

### Manual video-card editing

Administrators gain a mode for editing an individual video’s metadata. It can change the title, description, date, source URL, and YouTube ID, as well as assign actors, producers, and tags. This means the library is not dependent solely on information taken from a filename or a downloader’s `.nfo` file.

These changes do not require writing to the mounted media library: the application keeps its own informational copy of the metadata in its working storage. The data is considered during the next scan and should not disappear when library files are updated.

### Tags: a flexible labelling system

Tags are the primary tool for arbitrary grouping. A video can have up to **50 unique tags**, and the same tag can be assigned to any number of videos. In the interface, a tag opens a collection of all associated videos; there is also a collection of videos without tags, which helps gradually organise an older archive.

A tag can represent a genre, topic, language, place, year, project, recording type, mood, or any personal criterion. Tag names are created by an administrator, contain no spaces, and can be up to 80 characters long. This makes labels compact and convenient to display on cards and video pages.

### Actors: a catalogue of people

The **Actors** section creates dedicated person cards and collections of videos in which they appear. Each record can be given a name and a photo; the application accepts JPEG, PNG, and WebP and automatically prepares a compact interface image.

One video can be associated with several actors, and each actor can be associated with many videos. In a home library, this entity does not have to literally mean an actor: it can be used for relatives, authors, presenters, performers, subjects of recordings, friends, or any important people on screen.

### Producers: a second independent grouping layer

The **Producers** section works in a similar way, but is intended for another classification axis. It can represent studios, authors, channels, series, organisations, projects, YouTube topics, or the library owner’s internal categories. Producers have their own cards, images, and pages with related videos.

Separating actors and producers is useful when you need to answer different questions at once: “who appears in the video?” and “which project or source does it belong to?” Both relationship types support up to 50 assignments per video and do not interfere with tags.

### Catalogue pages and relationship-based navigation

The catalogue gains three independent sections: **Tags**, **Actors**, and **Producers**. From them, you can open a specific entity and see its videos. On a video watch page, related actors, producers, and tags appear alongside the main information, so browsing the library becomes natural: from a video to a person, from a person to a collection, and from a collection to similar content.

The server supports filtering the video list by actor, producer, tag, and the absence of tags. In other words, these are not merely visual labels: the relationships take part in forming catalogue selections.

### Interface localisation

PinchTube+ adds a language selector to the account menu and translates not only individual pages but the shared user interface: navigation, catalogue, player, settings, queue, downloads, and messages.

The available options are the browser’s system language and manual selection: **English, Русский, Қазақша, Українська, Español, Français, Беларуская, Deutsch**. The selected language is stored in the browser; in system mode, the application uses the first supported browser language, otherwise it falls back to English. Date, number, and relative-time formatting also follow the selected locale.

### Clearer settings

Instead of one long general page, settings are split into four logical tabs:

- **Media** — library path, scanning, status, and core server information;
- **Security** — account settings and two-factor protection;
- **Appearance** — home page, playback, and visual settings;
- **System** — administrative transcoding parameters and system management.

This split reduces the number of unrelated elements on a single screen. Administrative blocks remain available only to administrators, while personal settings remain available to the relevant users.

### Improved navigation and mobile interface

The side navigation can be collapsed into an icon-only mode to free space for content. On phones, the interface uses a bottom bar and contextual tabs: the catalogue, library, and additional sections do not have to fit into one overloaded row.

The updated structure separately addresses responsive layers, player styles, timeline, queue, catalogue, and settings. This is intended to provide more predictable behaviour on narrow screens, without unnecessary zooming or layout shifts.

## Use cases

### Personal media library

Home recordings can be marked with tags such as `family`, `holiday`, and `2019`, participants can be assigned as actors, and trips or events can be grouped through producers. The result is a catalogue that is easy to navigate through meaningful relationships rather than a folder tree.

### YouTube and educational-content archive

A channel remains the starting point, but themes and authors are layered over it. For example, videos from one author across different channels can be collected in an actor card, a lecture series in a producer, and knowledge about a particular technology in a tag.

### Films, music, and a mixed collection

A film can be linked to actors, a studio, or a franchise; a music video can be linked to an artist, label, and genre. The same mechanisms work for personal videos, so a separate “movie” mode is unnecessary.

## Storage and access

Catalogue entities are stored in the application database as separate records and many-to-many relationships with videos: separately for actors, producers, and tags. Deleting an entity correctly removes its relationships without deleting videos. Names and images of actors and producers are managed through the administrative interface.

Manual video information is written to the application’s information area and reflected in its `.nfo` copy, rather than in the original read-only media mount. This is important for safe deployment: PinchTube+ should not alter your original video files merely to sort and describe them.

## Architecture update

PinchTube+ has been substantially reworked internally. The source code is divided by responsibility: application and infrastructure, database and migrations, library scanning, transcoding, videos, queue, playlists, users, settings, tags, and people. On the frontend, logic is organised into independent feature modules—catalogue, player, watch page, downloads, settings, authentication, and localisation—with shared API and UI layers.

This arrangement does not change the product’s core purpose, but makes changes safer and easier to understand: it is simpler to find the relevant code, cover it with a test, and avoid affecting a neighbouring function. The project adds type checking, linting, server and web-client tests, API, scanner, and migration integration tests, plus a separate check for architectural boundaries.

## Migrating from regular PinchTube

The projects have similar purposes, but migration should be treated as a migration, not as a guaranteed one-click replacement. Before running PinchTube+ over an existing installation, back up the database and configuration. The new version extends the database schema with actors, producers, tags, and their video relationships; schema migrations are provided at startup.

It is best to keep the media library mounted read-only, as in the original project. First, test the new version with a copy of the configuration and a small library, then verify that scanning, accounts, history, and the new catalogue work correctly.

## Limitations and future development

The current version already lets you assign and open individual tags, actors, and producers, but this does not mean every possible search method is ready. Logical next steps include full-text search across the new entities, filtering by several tags at once, extended descriptions for people, and integrations with other home-infrastructure components.

Until these capabilities are implemented, they should be treated as directions for future development rather than advertised features. This keeps the description honest: PinchTube+ already solves manual cataloguing, while leaving room for deeper search and automation.

## Summary

**PinchTube+ is PinchTube for a library you want to curate, not merely watch.** It retains the convenience of home streaming and adds its own layer of meaning over files: who appears in a video, which project it belongs to, and which labels describe it best. As a result, a local folder of videos becomes a flexible, multilingual, manageable media library.
-->


## Contributors

- [CosmicThing2](https://github.com/CosmicThing2) — Original PinchTube creator.
- [bogdanich228](https://github.com/bogdanich228) — PinchTube+ creator and maintainer.
- [OpenAI Codex](https://openai.com/codex/) — AI-assisted development, architectural refactoring and code improvements.