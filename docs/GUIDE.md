# PinchTube+ deployment guide

PinchTube+ is a self-hosted web application for a local video library. It reads media and
Kodi-style `.nfo` sidecars in place; it does not download or alter source media. The Docker
image and Compose file in this repository are built locally from the checked-out source.
No public prebuilt image is required or advertised.

Use a private LAN or a VPN for access whenever possible. If the service must be internet
accessible, place it behind an HTTPS reverse proxy and enable two-factor sign-in for every
account.

## Requirements

- Docker Engine with the Docker Compose plugin for the recommended installation. Docker must
  be able to read the media-library directory.
- A 64-bit Linux host is the supported Docker target. Allocate at least 1 GB of free memory
  and enough disk space for the transcode cache; its size is configured in the application.
- A media library containing video files. Pinchflat-compatible Kodi `.nfo` files and artwork
  are read when present, but are not mandatory.
- An optional AMD, Intel, or NVIDIA GPU for accelerated transcoding. CPU transcoding and
  direct playback work without one.

For a non-Docker installation, install Node.js 22, npm, FFmpeg and FFprobe. Native modules
may require a C/C++ build toolchain during `npm ci`.

## Docker Compose

Clone this repository, then create a `.env` file next to `docker-compose.yml`. Do not commit
that file.

```bash
git clone <your-fork-url> pinchtube
cd pinchtube
cat > .env <<'EOF'
MEDIA_DIR=/srv/media
PUID=1000
PGID=1000
TZ=Etc/UTC
EOF
docker compose up -d --build
```

Replace `/srv/media` with the absolute path to the library. `PUID` and `PGID` should match
the host user that owns the persistent directories and can read that library; obtain them
with `id -u` and `id -g`. The service is available at `http://<host>:8150` by default.

On first start, retrieve the one-time administrator setup code:

```bash
docker compose logs pinchtube
```

Open the displayed URL, enter the code, and create the first administrator. The initial
library scan starts automatically.

The Compose file keeps persistent data next to itself by default:

| Host setting | Container path | Contents |
| --- | --- | --- |
| `CONFIG_DIR` (default `./config`) | `/config` | SQLite database, session key, application settings, channel artwork |
| `INFO_DIR` (default `./data`) | `/data` | Editable metadata mirrors and people artwork |
| `CACHE_DIR` (default `./cache`) | `/cache` | Transcode, image, and temporary download caches |
| `MEDIA_DIR` (default `./media`) | `/media` | Source library, mounted read-only |

Set the first three settings to absolute host paths in `.env` if the repository checkout is
not an appropriate location for persistent data. Never remove `config` or `data` unless you
intend to discard accounts, settings, and editable metadata. `cache` is recreatable.

### Docker CLI

Build the image once, then run it without Compose. Create the host directories first.

```bash
docker build -t pinchtube:local .
mkdir -p /srv/pinchtube/config /srv/pinchtube/data /srv/pinchtube/cache
docker run -d --name pinchtube --restart unless-stopped \
  -p 8150:8080 \
  -e PUID="$(id -u)" -e PGID="$(id -g)" -e TZ=Etc/UTC \
  -v /srv/media:/media:ro \
  -v /srv/pinchtube/config:/config \
  -v /srv/pinchtube/data:/data \
  -v /srv/pinchtube/cache:/cache \
  pinchtube:local
```

## Build from source and run without Docker

The server serves the already-built frontend. From the repository root:

```bash
npm ci --prefix web
npm ci --prefix server
npm run build --prefix web
npm run build --prefix server
mkdir -p ./runtime/config ./runtime/data ./runtime/cache
cd server
DATA_DIR=../runtime/config CACHE_DIR=../runtime/cache INFO_DIR=../runtime/data \
MEDIA_DIR=/srv/media PUBLIC_DIR=../web/dist npm start
```

The process listens on port `8080` by default. For a development frontend, run `npm run dev`
in `web/` and run `npm run dev` in `server/` with the same directory variables; Vite proxies
API requests to port 8080.

## Environment variables

These settings are read when the server starts. Empty values use the listed default.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8080` | Listening TCP port |
| `HOST` | `0.0.0.0` | Listening address |
| `DATA_DIR` | `/config` | Database, session secret, and channel-art directory |
| `CACHE_DIR` | `/cache` | Generated image, transcode, and temporary download cache |
| `INFO_DIR` | `/data/inf` | Writable mirror of editable video metadata |
| `MEDIA_DIR` | `/media` | Default media root suggested to the application |
| `PUBLIC_DIR` | bundled `public` directory | Built frontend directory; set it for a non-Docker installation |
| `SECURE_COOKIES` | `auto` | `auto`, `true`, or `false`; `auto` uses HTTPS requests |
| `TRUST_PROXY` | `false` | Set only to `true` behind a trusted reverse proxy |
| `FFMPEG_PATH` | `ffmpeg` | FFmpeg executable path |
| `FFPROBE_PATH` | `ffprobe` | FFprobe executable path |
| `LOG_LEVEL` | `info` | Application log level |
| `PINCHTUBE_VERSION` | `dev` | Version displayed by the application; normally set by an image build |
| `PUID` / `PGID` | `1000` | Docker entrypoint runtime user and group IDs |
| `TZ` | unset | Container timezone used by system tools and log timestamps |

## Permissions

The image initially runs its entrypoint as root only to create or correct ownership of the
writable `/config`, `/cache`, and `/data/inf` mounts. It then starts the application as
`PUID:PGID`. The source media mount stays read-only.

Use IDs that can read the media and own the three writable host directories. If you set
Compose `user:` yourself, the entrypoint cannot repair ownership; create and `chown` those
directories before starting the container.

## Hardware transcoding

The application probes available encoders at startup and falls back to software encoding when
a usable GPU path is unavailable. Select the preferred mode under **Settings → Transcoding**.

For AMD or Intel VAAPI/Quick Sync with Compose, add this local override (for example in
`docker-compose.override.yml`, which is ignored by Git), replacing the group ID with the one
that owns the render node:

```yaml
services:
  pinchtube:
    devices:
      - /dev/dri:/dev/dri
    group_add:
      - "44"
```

Find the ID with `stat -c '%g' /dev/dri/renderD128`. Then rebuild and inspect the probe:

```bash
docker compose up -d --build
docker compose exec pinchtube vainfo
```

For NVIDIA, install the NVIDIA Container Toolkit on the host and grant GPU access using its
documented Docker/Compose configuration. The image does not contain host NVIDIA drivers; the
toolkit supplies them at runtime. If the available FFmpeg lacks NVENC support, use an FFmpeg
build that provides it and set `FFMPEG_PATH` and `FFPROBE_PATH`.

## Reverse proxy and HTTPS

Publish only to localhost when a proxy runs on the same host:

```yaml
ports:
  - "127.0.0.1:8150:8080"
environment:
  TRUST_PROXY: "true"
```

Use `TRUST_PROXY=true` only when every direct client path goes through a proxy you control;
otherwise a client can spoof forwarded headers. A minimal Caddy configuration is:

```caddyfile
media.example.net {
    reverse_proxy 127.0.0.1:8150
}
```

HTTPS enables secure cookies in `auto` mode and browser PWA features. Direct public exposure
is discouraged; a LAN, WireGuard, or Tailscale deployment is preferable.

## Updating

Back up first. For a source checkout using Compose:

```bash
git pull --ff-only
docker compose up -d --build
```

The application applies supported SQLite migrations during startup. Keep the previous image
until you have confirmed the upgraded instance starts and the library is visible.

## Backup and restore

Back up `/config` and `/data`. The database uses SQLite WAL mode, so make a consistent backup
with SQLite rather than copying a live `ytmedia.db` file:

```bash
sqlite3 /srv/pinchtube/config/ytmedia.db \
  ".backup '/srv/backups/ytmedia-$(date +%F).db'"
tar -C /srv/pinchtube -czf /srv/backups/pinchtube-files-$(date +%F).tgz config data
```

To restore, stop the application, restore the database to the configured `DATA_DIR` and the
metadata files to `INFO_DIR`, ensure ownership matches `PUID:PGID`, then start it again.
Do not restore only the main database file while leaving a live `-wal` file beside it.

## Migrating from original PinchTube

1. Stop the original container and make a SQLite backup plus copies of its configuration and
   editable metadata directories.
2. Keep the source media mounted at `/media:ro` and configure this fork to use copies of the
   original `/config` and `/data` directories.
3. Start PinchTube+ and examine the startup log before exposing it to users. Supported known
   schema layouts are migrated automatically; an unknown, pre-release, or newer schema is
   refused without an automatic overwrite.
4. Verify accounts, channel visibility, editable metadata, and playback before retiring the
   original installation. Keep the backup until verification is complete.

Do not run the old and new installations against the same writable config or metadata paths.

## Troubleshooting

- **No setup code:** use `docker compose logs pinchtube`; a code is printed on each start
  until the first account exists.
- **Media folder is missing:** the application sees the container path `/media`, not the host
  path. Check `MEDIA_DIR` and the mount, then use the Library settings check action.
- **New files are not detected on NFS/SMB:** enable polling in Library settings or rely on the
  scheduled scan.
- **Playback stays buffering:** inspect `docker compose logs pinchtube`, then select software
  transcoding in Settings to isolate a GPU/driver issue.
- **Permission denied:** confirm the library is readable by `PUID:PGID`; correct ownership of
  the writable host directories if an explicit Compose `user:` bypasses the entrypoint.
- **A browser download disappeared:** browser-cache downloads are per browser and account and
  can be cleared by browser storage management. Use “Save to device” for durable copies.
- **Container does not stop cleanly:** use `docker compose stop`; the entrypoint forwards
  `SIGTERM` to Node, which stops Fastify and its background services before closing SQLite.
