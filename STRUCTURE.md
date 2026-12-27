# PinchTube+ — repository index

Use only relevant rows to locate code; verify against current sources. Paths below are relative to `server/src/` (S) or `web/src/` (W). This is a navigation index, not architecture policy.

## Entry points

| Area | Path |
|---|---|
| Server startup/config | S `index.ts`, `config.ts` |
| HTTP setup/security | S `app/` |
| HTTP endpoints | S `routes/` |
| Business logic/SQL | S `modules/` (`*.service.ts`, `*.repository.ts`) |
| SQLite/schema/migrations | S `db/` |
| React bootstrap/routes | W `app/main.tsx`, `app/router.tsx`, `app/providers.tsx` |
| App shell/navigation | W `app/shell/AppShell.tsx` |
| API transport/contracts | W `shared/api/client.ts`, `types.ts` (same directory) |

## Feature lookup

Frontend paths in this table are relative to `web/src/features/`; backend paths to `server/src/`.

| Feature | Frontend | Backend |
|---|---|---|
| Home | `library/Home.tsx`, W `styles/library.css` | `modules/video/`, `routes/library.ts` |
| Regular and Shorts catalogs/search/filter | `library/Videos.tsx`, `VideoBrowser.tsx` | `modules/video/`, `routes/library.ts` |
| Video cards | `library/VideoCard.tsx` | `modules/video/video.mapper.ts` |
| Metadata editing | `library/VideoMetadataDialog.tsx`, `watch/components/WatchVideoDetails.tsx` | `modules/video/video-metadata.service.ts` |
| Shorts player/feed | `shorts/Shorts.tsx` | `modules/video/`, `routes/library.ts` |
| Shorts classification | `settings/ShortsSettings.tsx` | `modules/video/video.mapper.ts`, `video.service.ts`, `modules/settings/` |
| Watch page/recommendations | `watch/Watch.tsx`, `watch/components/WatchSidebar.tsx`, `watch/hooks/` | `modules/video/`, `routes/library.ts` |
| Player/controls | `player/Player.tsx`, `player/components/`, `player/hooks/` | `routes/stream.ts`, `media/`, `modules/transcode/` |
| History/progress | `library/History.tsx`, `player/hooks/usePlaybackProgress.ts` | `modules/video/` |
| Channels | `catalog/Channels.tsx`, `ChannelEditDialog.tsx` | `routes/channels.ts`, `modules/catalog/` |
| Actors/producers | `catalog/Actors.tsx`, `Producers.tsx` | `routes/actors.ts`, `routes/producers.ts`, `modules/people/` |
| Tags | `catalog/Tags.tsx` | `routes/tags.ts`, `modules/tag/` |
| Playlists | `playlists/` | `routes/playlists.ts`, `modules/playlist/` |
| Queue | `queue/` | `routes/queue.ts`, `modules/queue/` |
| Downloads/offline | `downloads/` | `routes/downloads.ts`, `media/downloads.ts` |
| Settings | `settings/SettingsPage.tsx`, `useSettingsForm.ts`, section components | `routes/settings.ts`, `modules/settings/` |
| Appearance/visibility | `settings/AppearanceSettings.tsx`, `auth/useVisibleSections.ts`, `auth/app-context.tsx` | `modules/settings/` |
| Auth/accounts/users | `auth/`, `settings/SecuritySettings.tsx` | `routes/auth.ts`, `routes/users.ts`, `modules/auth/`, `modules/user/`, `auth.ts`, `totp.ts` |

Unqualified filenames in a table cell share the preceding file's directory.

## Infrastructure

| Area | Path |
|---|---|
| Scanner | S `modules/library/scanner/` (`scan-runner.ts`, `scan-files.ts`, `scan-persistence.ts`, `scan-state.ts`) |
| Index diagnostics | S `routes/channels.ts`, `modules/library/index-diagnostics.service.ts`, `modules/library/scanner/scan-issues.repository.ts`; W `features/settings/ChannelIndexDialog.tsx` |
| Library management | S `library/manager.ts`, `modules/library/` |
| Media metadata | S `library/ffprobe.ts`, `nfo.ts`, `chapters.ts` |
| Anonymous video diagnostics | S `routes/library.ts`, `library/ffprobe.ts`; W `shared/diagnostics/playback.ts`, `features/library/VideoCard.tsx` |
| Images/thumbnails | S `routes/images.ts`, `media/images.ts`, `media/poster.ts`, `modules/video/preview-generation.service.ts`; W `features/settings/ChannelRowsEditor.tsx`, `features/settings/usePreviewGeneration.ts` |
| Transcoding/HLS/cache | S `modules/transcode/` (MPEG-TS `transport-stream.ts`), `media/hls.ts`, `cache.ts`, `hwaccel.ts`, `renditions.ts` |
| Settings schema/defaults | S `modules/settings/settings.schema.ts`, `settings.defaults.ts`, `settings.types.ts` |
| Localization | W `shared/i18n/messages.ts`, `locales.ts`, `index.tsx` |
| Styles | W `styles/app.css` (entry), `shorts.css`, `watch.css`, `library.css`, `settings.css`, `layout-*.css`, `player-*.css`, `tokens.css` |
| Deployment | Root `Dockerfile`, `docker-compose.yml`, `docker-entrypoint.sh` |
| Checks | Root `package.json`, `scripts/check-architecture.mjs`; colocated `*.test.ts` / `*.integration.test.ts` |

Snapshot: supplied source archive; update affected rows when paths change.
