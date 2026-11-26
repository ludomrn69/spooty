[![npm version](https://img.shields.io/docker/pulls/raiper34/spooty)](https://hub.docker.com/r/raiper34/spooty)
[![npm version](https://img.shields.io/docker/image-size/raiper34/spooty)](https://hub.docker.com/r/raiper34/spooty)
[![npm version](https://img.shields.io/docker/stars/raiper34/spooty)](https://hub.docker.com/r/raiper34/spooty)
[![GitHub License](https://img.shields.io/github/license/raiper34/spooty)](https://github.com/Raiper34/spooty)
[![GitHub Repo stars](https://img.shields.io/github/stars/raiper34/spooty)](https://github.com/Raiper34/spooty)

![spooty logo](assets/logo.svg)
# Spooty - selfhosted Spotify downloader
Spooty is a self-hosted Spotify downloader.
It allows download track/playlist/album from the Spotify url.
It can also subscribe to a playlist or author page and download new songs upon release.
Spooty basically downloads nothing from Spotify, it only gets information from spotify and then finds relevant and downloadeds music on Youtube. 
The project is based on NestJS and Angular.

> [!IMPORTANT]
> Please do not use this tool for piracy! Download only music you own rights! Use this tool only on your responsibility.

![demo](assets/demo.gif)

### Content
- [🚀 Installation](#-installation)
  - [Docker](#docker)
    - [Docker command](#docker-command)
    - [Docker compose](#docker-compose)
  - [Build from source](#build-from-source)
    - [Process](#requirements)
    - [Requirements](#process)
  - [Environment variables](#environment-variables)
- [⚖️ License](#-license)

## 🚀 Installation
Recommended and the easiest way how to start to use of Spooty is using docker.

### Docker

Just run docker command or use docker compose configuration.
For detailed configuration, see available [environment variables](#environment-variables).

#### Docker command
```shell
docker run -d -p 3000:3000 -v /path/to/downloads:/spooty/backend/downloads raiper34/spooty:latest
```

#### Docker compose
```yaml
services:
  spooty:
    image: raiper34/spooty:latest
    container_name: spooty
    restart: unless-stopped
    ports:
      - "3000:3000"
    volumes:
      - /path/to/downloads:/spooty/backend/downloads
```

### Build from source

Spooty can be also build from source files on your own.

#### Requirements
- Node 22 (see `.nvmrc`)
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) (keep it up to date, YouTube changes often)
- ffmpeg
- Redis in memory cache (started automatically by Spooty when `REDIS_RUN=true`)

#### Process
- install Node 22 using `nvm install` and use that node version `nvm use`
- from project root install all dependencies using `npm install`
- copy `.env.default` as `.env` in `src/backend` folder and modify desired environment properties (see [environment variables](#environment-variables))
- build source files `npm run build`
    - built project will be stored in `dist` folder
- start server `npm run start`

### Environment variables

Some behaviour and settings of Spooty can be configured using environment variables and `.env` file.

| Name | Default | Description |
| ---- | ------- | ----------- |
| DB_PATH | `../../data/db.sqlite` | SQLite database (relative to `dist/backend`, or absolute) |
| FE_PATH | `../frontend/browser` | Frontend build (relative to `dist/backend`) |
| DOWNLOADS_PATH | `../../downloads` | Where files are stored (relative to `dist/backend`, or absolute) |
| FORMAT | `mp3` | Output format (any [ffmpeg muxer](https://ffmpeg.org/ffmpeg-formats.html#Muxers); cover art only for `mp3`) |
| AUDIO_BITRATE | `192k` | Output audio bitrate (empty = ffmpeg default) |
| PORT | `3000` | Port of Spooty server |
| REDIS_HOST / REDIS_PORT | `localhost` / `6379` | Redis server |
| REDIS_RUN | `true` | Start `redis-server` from the backend |
| SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET | | Spotify app credentials (optional). Without them, public embed pages are parsed instead |
| SPOTIFY_MARKET | `FR` | Market used for Spotify API calls |
| SPOTIFY_ARTIST_MAX_RELEASES | `10` | Number of latest releases fetched for an artist URL |
| YT_DLP_PATH | `yt-dlp` | yt-dlp binary |
| YT_DLP_JS_RUNTIMES | `node:<current node>` | JavaScript runtime(s) given to yt-dlp (`--js-runtimes`) |
| YT_DLP_REMOTE_COMPONENTS | `ejs:github` | `--remote-components` passed to yt-dlp (empty to disable) |
| YT_COOKIES_FILE | | Netscape cookies.txt for YouTube |
| YT_COOKIES_FROM_BROWSER | | Browser to read YouTube cookies from (`safari`, `chrome`, `firefox`…) |

# ⚖️ License
[MIT](https://choosealicense.com/licenses/mit/)
