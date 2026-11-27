![spooty logo](assets/logo.svg)
# Spooty - self-hosted Spotify downloader

Spooty downloads tracks, albums, playlists and artists from a Spotify URL. It can also
follow a playlist and download its new songs.

Spooty downloads nothing from Spotify. It only reads track information there, then finds
and downloads the music on YouTube with [yt-dlp](https://github.com/yt-dlp/yt-dlp).

The project is built with NestJS and Angular. It is a fork of
[Raiper34/spooty](https://github.com/Raiper34/spooty), revived in November 2026.

> [!IMPORTANT]
> Please do not use this tool for piracy! Download only music you own the rights to. You
> use this tool at your own risk.

French-speaking Mac users: see [LISEZ-MOI-MAC.md](LISEZ-MOI-MAC.md).

![demo](assets/demo.gif)

## Features

- **Spotify links**: tracks, albums, playlists and artists (latest releases with Spotify
  credentials, the 10 most popular tracks without).
  `open.spotify.com` (including `intl-xx`), `spotify:` and `spotify.link` URLs are all
  accepted.
- **File names**: numbered in Spotify order, as `01 - Artist - Title.mp3`.
- **Tags**: title, artist, album, album artist, year, track `n/total` and cover art. They
  are written as ID3v2.3 plus ID3v1, which car radios can read.
- **Playlists**: the album, cover and year are fetched for every track, because Spotify's
  API no longer lists playlist items without a user login. Spotify's public page only lists
  the first 100 tracks of a playlist: Spooty shows a warning when one may be cut.
- **YouTube matching**: each result is scored on duration, official/Topic channel and
  title, and live, cover and remix versions are rejected. A doubtful best result (other
  title, more than 30 s off, unwanted version) is not downloaded: the track shows an
  error with that video, to check and download anyway from the UI.
- **Downloads**:
  - parallel downloads;
  - files already on disk are skipped;
  - unfinished tracks resume when the app restarts.
- **USB keys (macOS)**:
  - copy an album to a USB key from the UI;
  - files are written in album order and macOS `._` files are removed;
  - the key can be ejected from the UI.
- **Subscriptions**: subscribe to a playlist to download its new tracks, checked when
  Spooty starts and then every hour. They are numbered after the files already there,
  so a number is never used twice.
- **Interface**: in French.

## 🚀 Installation

### macOS (double-click)

```shell
brew install node@22 yt-dlp ffmpeg
```

Then double-click `Spooty.command`. It installs dependencies, builds the project when the
sources changed, starts the server and opens http://localhost:3000. Closing the Terminal
window stops Spooty.

### From source

Requirements:

- Node.js 22.12 or later (see `.nvmrc`)
- [yt-dlp](https://github.com/yt-dlp/yt-dlp), kept up to date because YouTube changes often
- ffmpeg

```shell
npm install
cp src/backend/.env.default src/backend/.env   # then edit it
npm run build                                  # output in dist/
npm run start
```

### Docker

There is no published image: build it yourself.

```shell
docker build -t spooty .
docker run -d -p 3000:3000 \
  -v /path/to/downloads:/spooty/backend/downloads \
  -v /path/to/config:/spooty/backend/config \
  spooty
```

`config` holds the database (playlists, subscriptions): without this volume, recreating the
container forgets them. To reach Spooty by a name rather than an IP address, add
`-e ALLOWED_HOSTS=that.name`.

Spooty has no authentication. Do not expose it on an untrusted network. It only obeys its
own page: requests made by other websites through your browser (hidden forms, DNS
rebinding) are refused.

## Environment variables

Configure Spooty in `src/backend/.env`, or with environment variables.

| Name | Default | Description |
| ---- | ------- | ----------- |
| DB_PATH | `../../data/db.sqlite` | SQLite database (relative to `dist/backend`, or absolute) |
| FE_PATH | `../frontend/browser` | Frontend build (relative to `dist/backend`) |
| DOWNLOADS_PATH | `../../downloads` | Where files are stored (relative to `dist/backend`, or absolute) |
| FORMAT | `mp3` | Output format (any [ffmpeg muxer](https://ffmpeg.org/ffmpeg-formats.html#Muxers); cover art only for `mp3`) |
| AUDIO_BITRATE | `192k` | Output audio bitrate (empty = ffmpeg default) |
| PORT | `3000` | Port of the Spooty server |
| HOST | `127.0.0.1` | Listening address. `127.0.0.1` = this computer only, `0.0.0.0` = whole network (the Docker image uses `0.0.0.0`) |
| ALLOWED_HOSTS | | Extra names Spooty may be reached by, comma separated (`localhost`, IP addresses and this computer's name are always accepted) |
| DOWNLOAD_CONCURRENCY | `3` | Number of tracks downloaded at the same time |
| SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET | | Spotify app credentials (optional, recommended). Without them, public embed pages are parsed instead |
| SPOTIFY_MARKET | `FR` | Market used for Spotify API calls |
| SPOTIFY_ARTIST_MAX_RELEASES | `10` | Number of latest releases fetched for an artist URL (with credentials) |
| YT_DLP_PATH | `yt-dlp` | yt-dlp binary |
| YT_DLP_JS_RUNTIMES | `node:<current node>` | JavaScript runtime(s) given to yt-dlp (`--js-runtimes`) |
| YT_DLP_REMOTE_COMPONENTS | `ejs:github` | `--remote-components` passed to yt-dlp (empty to disable) |
| YT_COOKIES_FILE | | Netscape cookies.txt for YouTube |
| YT_COOKIES_FROM_BROWSER | | Browser to read YouTube cookies from (`safari`, `chrome`, `firefox`…) |

## Development

| Command | Description |
| ------- | ----------- |
| `npm run start:be` + `npm run start:fe` | Live reload on http://localhost:4200 |
| `npm test -w backend` | Backend unit tests (Vitest) |
| `npm run test:e2e -w backend` | Boots the whole app on a temporary database |
| `npm test -w frontend` | Frontend tests (Vitest) |
| `npm run lint -w backend` | ESLint + Prettier |

GitHub Actions runs the lint, all the tests and the build on every push
([.github/workflows/ci.yml](.github/workflows/ci.yml)).

Stack: NestJS 12 (CommonJS build, Node 22.12+ `require(esm)`), Angular 22, TypeScript 6,
TypeORM 1 + better-sqlite3, yt-dlp + ffmpeg. There is no external queue: jobs run in
memory, and the database is the source of truth.

# ⚖️ License
[MIT](LICENSE.md). Original work © 2024 Filip Gulan.
