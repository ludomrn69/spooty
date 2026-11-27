import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { EnvironmentEnum } from '../environmentEnum';
import { TrackEntity } from '../track/track.entity';
import { pickBestCandidate, YoutubeCandidate } from './youtube-match';

const execFileAsync = promisify(execFile);
const SEARCH_RESULTS = 8;
const SEARCH_TIMEOUT_MS = 2 * 60_000;
const DOWNLOAD_TIMEOUT_MS = 15 * 60_000;

@Injectable()
export class YoutubeService implements OnModuleInit {
  private readonly logger = new Logger(YoutubeService.name);

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit(): Promise<void> {
    try {
      const { stdout } = await execFileAsync(this.ytDlpPath(), ['--version']);
      this.logger.log(`yt-dlp ${stdout.trim()} detected`);
    } catch {
      this.logger.error(
        `yt-dlp not found ("${this.ytDlpPath()}"). Install it (macOS: brew install yt-dlp) or set YT_DLP_PATH.`,
      );
    }
    try {
      await execFileAsync('ffmpeg', ['-version']);
    } catch {
      this.logger.error(
        'ffmpeg not found. Install it (macOS: brew install ffmpeg).',
      );
    }
  }

  /** Searches YouTube and returns the best matching video URL. */
  async findOnYoutubeOne(
    artist: string,
    name: string,
    durationMs?: number,
  ): Promise<string> {
    const query = `${artist} - ${name}`;
    this.logger.debug(`Searching "${query}" on YT`);
    const { stdout } = await this.runYtDlp([
      '--flat-playlist',
      '--dump-json',
      '--',
      `ytsearch${SEARCH_RESULTS}:${query}`,
    ]);
    const results: YoutubeCandidate[] = stdout
      .split('\n')
      .filter((line) => line.trim().startsWith('{'))
      .map((line) => JSON.parse(line))
      .filter((e) => e.id && e.live_status !== 'is_live')
      .map((e) => ({
        url: e.url?.startsWith('http')
          ? e.url
          : `https://www.youtube.com/watch?v=${e.id}`,
        title: e.title,
        duration: e.duration ?? undefined,
        channel: e.channel ?? e.uploader ?? undefined,
        viewCount: e.view_count ?? undefined,
      }));
    const best = pickBestCandidate(results, { artist, name, durationMs });
    if (!best) {
      throw new Error(`Aucun résultat YouTube pour « ${query} »`);
    }
    this.logger.debug(`Found "${query}" -> ${best.title} (${best.url})`);
    return best.url;
  }

  /** Downloads the audio of a YouTube video, converts it and tags it into `filePath`. */
  async downloadAndFormat(track: TrackEntity, filePath: string): Promise<void> {
    if (!track.youtubeUrl) {
      throw new Error('Aucune vidéo YouTube trouvée pour ce morceau');
    }
    const youtubeUrl = track.youtubeUrl;
    this.logger.debug(
      `Downloading ${track.artist} - ${track.name} (${track.youtubeUrl})`,
    );
    const format =
      this.configService.get<string>(EnvironmentEnum.FORMAT) || 'mp3';
    const workDir = await fs.promises.mkdtemp(join(tmpdir(), 'spooty-'));
    // Unique per track: the same album added twice must not write into the same file
    const tmpFile = `${filePath}.${track.id ?? process.pid}.part`;
    try {
      // The playlist folder may have been removed by hand since the playlist was added
      await fs.promises.mkdir(dirname(filePath), { recursive: true });
      // 1. yt-dlp downloads the best audio stream into a temporary folder
      const { stdout } = await this.runYtDlp(
        [
          '-f',
          'bestaudio/best',
          '--no-playlist',
          '-o',
          join(workDir, 'source.%(ext)s'),
          '--print',
          'after_move:filepath',
          '--',
          youtubeUrl,
        ],
        DOWNLOAD_TIMEOUT_MS,
      );
      const printed = stdout.trim().split('\n').pop();
      const source =
        printed && fs.existsSync(printed)
          ? printed
          : (await fs.promises.readdir(workDir)).map((f) =>
              join(workDir, f),
            )[0];
      if (!source) {
        throw new Error("yt-dlp n'a produit aucun fichier");
      }
      // 2. ffmpeg converts it, adds tags and the cover
      const cover =
        format === 'mp3'
          ? await this.fetchCover(track.coverUrl, workDir)
          : undefined;
      await this.convert(source, tmpFile, track, format, cover);
      await fs.promises.rename(tmpFile, filePath);
      this.logger.debug(
        `Downloaded ${track.artist} - ${track.name} to ${filePath}`,
      );
    } catch (err) {
      await fs.promises.rm(tmpFile, { force: true });
      throw err;
    } finally {
      await fs.promises.rm(workDir, { recursive: true, force: true });
    }
  }

  /** Converts `source` into `target`, with the tags and the cover (mp3 only). */
  private async convert(
    source: string,
    target: string,
    track: TrackEntity,
    format: string,
    cover?: string,
  ): Promise<void> {
    const bitrate = this.configService
      .get<string>(EnvironmentEnum.AUDIO_BITRATE)
      ?.trim();
    // Arguments are passed one by one (no shell): titles with spaces, quotes or
    // accents need no escaping
    const args = ['-y', '-nostdin', '-loglevel', 'error', '-i', source];
    if (cover) args.push('-i', cover);
    args.push('-map_metadata', '-1', ...this.metadataOptions(track));
    if (format === 'mp3') {
      // ID3v2.4 (ffmpeg's default) is unreadable by many car radios: write v2.3,
      // plus an ID3v1 tag for the oldest ones
      args.push('-id3v2_version', '3', '-write_id3v1', '1');
    }
    if (cover) {
      args.push(
        '-map',
        '0:a',
        '-map',
        '1:v',
        '-c:v',
        'copy',
        '-metadata:s:v',
        'title=Album cover',
        '-metadata:s:v',
        'comment=Cover (front)',
      );
    } else {
      args.push('-map', '0:a');
    }
    if (bitrate) args.push('-b:a', bitrate);
    args.push('-f', format, target);
    try {
      await execFileAsync('ffmpeg', args, {
        maxBuffer: 10 * 1024 * 1024,
        timeout: DOWNLOAD_TIMEOUT_MS,
      });
    } catch (err: any) {
      throw new Error(
        `ffmpeg failed: ${this.lastLines(err.stderr || err.message)}`,
      );
    }
  }

  /** ffmpeg options writing the tags: title, artist, album, album artist, year, "3/14" */
  metadataOptions(track: TrackEntity): string[] {
    const tags: [string, string | number | undefined][] = [
      ['title', track.name],
      ['artist', track.artist],
      ['album', track.album],
      ['album_artist', track.albumArtist],
      ['date', track.year],
      [
        'track',
        track.trackNumber &&
          (track.trackTotal
            ? `${track.trackNumber}/${track.trackTotal}`
            : track.trackNumber),
      ],
    ];
    return tags
      .filter(
        ([, value]) => value !== undefined && value !== null && value !== '',
      )
      .flatMap(([key, value]) => ['-metadata', `${key}=${value}`]);
  }

  private async runYtDlp(
    args: string[],
    timeout = SEARCH_TIMEOUT_MS,
  ): Promise<{ stdout: string; stderr: string }> {
    try {
      return await execFileAsync(
        this.ytDlpPath(),
        [...this.baseArgs(), ...args],
        {
          maxBuffer: 20 * 1024 * 1024,
          timeout,
        },
      );
    } catch (err: any) {
      throw new Error(
        `yt-dlp failed: ${this.lastLines(err.stderr || err.message)}`,
      );
    }
  }

  private baseArgs(): string[] {
    const get = (key: EnvironmentEnum) =>
      this.configService.get<string>(key)?.trim();
    const args = ['--no-warnings', '--no-progress'];
    // YouTube needs a JavaScript runtime: reuse the Node.js running this app by default
    const runtimes =
      get(EnvironmentEnum.YT_DLP_JS_RUNTIMES) || `node:${process.execPath}`;
    runtimes
      .split(',')
      .filter(Boolean)
      .forEach((r) => args.push('--js-runtimes', r.trim()));
    const remote =
      get(EnvironmentEnum.YT_DLP_REMOTE_COMPONENTS) ?? 'ejs:github';
    remote
      .split(',')
      .filter(Boolean)
      .forEach((c) => args.push('--remote-components', c.trim()));
    const cookiesFile = get(EnvironmentEnum.YT_COOKIES_FILE);
    if (cookiesFile) args.push('--cookies', cookiesFile);
    const cookiesBrowser = get(EnvironmentEnum.YT_COOKIES_FROM_BROWSER);
    if (cookiesBrowser) args.push('--cookies-from-browser', cookiesBrowser);
    return args;
  }

  private ytDlpPath(): string {
    return (
      this.configService.get<string>(EnvironmentEnum.YT_DLP_PATH)?.trim() ||
      'yt-dlp'
    );
  }

  private async fetchCover(
    url: string | undefined,
    dir: string,
  ): Promise<string | undefined> {
    if (!url) return undefined;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || !type.startsWith('image/jpeg')) return undefined;
      const file = join(dir, 'cover.jpg');
      await fs.promises.writeFile(file, Buffer.from(await res.arrayBuffer()));
      return file;
    } catch (err) {
      this.logger.warn(`Unable to fetch cover ${url}: ${err}`);
      return undefined;
    }
  }

  private lastLines(text: string, count = 3): string {
    return String(text ?? '')
      .trim()
      .split('\n')
      .slice(-count)
      .join(' | ');
  }
}
