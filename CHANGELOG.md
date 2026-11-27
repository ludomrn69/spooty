### Changelog

All notable changes to this project will be documented in this file.

#### 3.0.0

> November 2026: fork revived on the `revive` branch

Breaking:

- Node.js 22.12 or later is required.
- Redis is no longer used: jobs run in memory, and unfinished tracks resume at startup.
- Files are named `01 - Artist - Title.mp3`, in Spotify order.

Downloads:

- yt-dlp replaces the abandoned YouTube libraries, and ffmpeg is called directly.
- YouTube Music is searched first: album audio with the right artist and duration.
- YouTube results are scored on duration, channel and title. Live, cover and remix
  versions are rejected.
- A doubtful best result is no longer downloaded silently. The track shows an error with
  the video found, to check and download anyway.
- Spotify Web API (February 2026 changes), with public pages as a fallback. A warning is
  shown when a playlist may be cut at 100 tracks.
- Playlists get the album, cover and year of every track.
- Several tracks are downloaded at once (`DOWNLOAD_CONCURRENCY`), and files already on
  disk are skipped.
- Followed playlists are checked at startup, then every hour.

Car radios and USB keys (macOS):

- ID3v2.3 + ID3v1 tags: title, artist, album, album artist, year, track `n/total`, cover.
- MP3 files at 44.1 kHz.
- Copy an album to a USB key in album order, without macOS `._` files, then eject it.

Security:

- Listens on `127.0.0.1` by default (`HOST`).
- Requests from other websites and DNS rebinding are refused (`ALLOWED_HOSTS`).
- The API only accepts the expected fields, and no action runs on a GET.

Other:

- French interface, double-click launcher (`Spooty.command`), French Mac guide.
- NestJS 12, Angular 22, TypeScript 6, TypeORM 1 + better-sqlite3, tests under Vitest,
  CI on GitHub Actions, 0 npm vulnerability.
- Docker image without secrets in its build context. No published image.

#### Original project (Raiper34/spooty)

Dates are displayed in UTC.

#### [2.0.11](https://github.com/Raiper34/spooty/compare/2.0.10...2.0.11)

- fix(ytdl): Upgrade ytdl package (automated) [`fe79302`](https://github.com/Raiper34/spooty/commit/fe79302c2a747093df39405e42c06c08957acc3c)

#### [2.0.10](https://github.com/Raiper34/spooty/compare/2.0.9...2.0.10)

> 4 June 2025

#### [2.0.9](https://github.com/Raiper34/spooty/compare/2.0.8...2.0.9)

> 8 May 2025

- fix(ytdl): Upgrade ytdl package (automated) [`cc6a201`](https://github.com/Raiper34/spooty/commit/cc6a20196d474152eecaeb9862edfb3505ed3106)

#### [2.0.8](https://github.com/Raiper34/spooty/compare/2.0.7...2.0.8)

> 27 April 2025

- docs(readme): remove docs, netlify and docsify, keep only readme docs for now [`bc9482c`](https://github.com/Raiper34/spooty/commit/bc9482c6cb9a47aa0d96fa34866546ec552d1e3c)
- fix(ytdl): Upgrade ytdl package (automated) [`17b875e`](https://github.com/Raiper34/spooty/commit/17b875e2825cb739767565be5d86aba3a48a9208)

#### [2.0.7](https://github.com/Raiper34/spooty/compare/2.0.6...2.0.7)

> 5 April 2025

- fix(ytdl): Upgrade ytdl package (automated) [`9653db5`](https://github.com/Raiper34/spooty/commit/9653db54ea48e93526f2124b11b8012d987b7bcc)

#### [2.0.6](https://github.com/Raiper34/spooty/compare/2.0.5...2.0.6)

> 1 April 2025

- ci(netlify): remove netlify cli from deps [`e4cde85`](https://github.com/Raiper34/spooty/commit/e4cde8585ba0dfc422cec89360612947ebe92ff1)
- fix(ytdl): Upgrade ytdl package (automated) [`5f30f31`](https://github.com/Raiper34/spooty/commit/5f30f3116f34ceb48d00e3abd5c606e8f9b7caba)
- feat(names): strip special characters from file and folder names [`6f39c1e`](https://github.com/Raiper34/spooty/commit/6f39c1e5dc4b8f87917a18d2a23cec6b5cd9ca60)
- ci(github-actions): fix github actions update ytdl script [`04d8987`](https://github.com/Raiper34/spooty/commit/04d8987aa51a8887bf1b8b41e8680c2db9530bef)

#### [2.0.5](https://github.com/Raiper34/spooty/compare/2.0.4...2.0.5)

> 20 March 2025

- ci(docker): fix docker buildx in release-it for github actions [`db65823`](https://github.com/Raiper34/spooty/commit/db65823ce0794280cb373a4381e24ad704a4db56)
- fix(ytdl): Upgrade ytdl package (automated) [`16c57aa`](https://github.com/Raiper34/spooty/commit/16c57aaefd599f04b0a88723d55751f4ba27383a)

#### [2.0.4](https://github.com/Raiper34/spooty/compare/2.0.3...2.0.4)

> 15 March 2025

- fix(ytdl): Upgrade ytdl package (automated) [`b960dc8`](https://github.com/Raiper34/spooty/commit/b960dc88db2a44c5865cb5c6f5964e4b4ffedc3f)

#### [2.0.3](https://github.com/Raiper34/spooty/compare/2.0.2...2.0.3)

> 15 March 2025

- fix(ytdl): Upgrade ytdl package (automated) [`844d026`](https://github.com/Raiper34/spooty/commit/844d02668512cb8446f27f5629412fb5331b1298)

#### [2.0.2](https://github.com/Raiper34/spooty/compare/2.0.1...2.0.2)

> 15 March 2025

- fix(ytdl): Upgrade ytdl package (automated) [`cf559eb`](https://github.com/Raiper34/spooty/commit/cf559eb41a2eb84cd29d4a732d68885f4ebcf348)

#### [2.0.1](https://github.com/Raiper34/spooty/compare/2.0.0...2.0.1)

> 23 February 2025

- build(ytdl): Upgrade ytdl package (automated) [`#20`](https://github.com/Raiper34/spooty/pull/20)
- refactor(backend): queue system presented [`#5`](https://github.com/Raiper34/spooty/issues/5)
- fix(utdl): upgrade ytdl package [`66b55b3`](https://github.com/Raiper34/spooty/commit/66b55b39432f2da71bd401fd65af6c0a207dd6c2)
- ci(github-actions): add automatic ytdl update into github actions [`2ca165b`](https://github.com/Raiper34/spooty/commit/2ca165b59a76147439d4d00055b84102cf7a7317)
- ci(github-actions): add automatic ytdl update into github actions [`9baf3b9`](https://github.com/Raiper34/spooty/commit/9baf3b9eb7b093029300614bc9c1a913a73fb003)
- ci(github-actions): add automatic ytdl update into github actions [`b2fbb01`](https://github.com/Raiper34/spooty/commit/b2fbb01a7415c4027aa50dd2a1773d0b1e0dde3a)
- docs(website): change default environment variable for REDIS_RUN var [`f539a22`](https://github.com/Raiper34/spooty/commit/f539a227575569ce5641f5dfec6fcf50598a491d)
- ci(github-actions): add automatic ytdl update into github actions [`cbe2c9f`](https://github.com/Raiper34/spooty/commit/cbe2c9fbdc8322881b6ae3fd90586b7656d155ec)
- ci(github-actions): add automatic ytdl update into github actions [`a55ebf6`](https://github.com/Raiper34/spooty/commit/a55ebf659974137f96a465b74a8a0c8b649b3399)
- ci(github-actions): add automatic ytdl update into github actions [`66516e6`](https://github.com/Raiper34/spooty/commit/66516e6916af1b1e29df13d870f775f5c7ce43c2)

<!-- auto-changelog-above -->

### 2.0.0
- refactor(backend): queue system presented

### 1.0.0
- initial release