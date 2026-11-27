import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { EnvironmentEnum } from '../environmentEnum';
import { TrackEntity } from '../track/track.entity';
import {
  CandidateChoice,
  chooseCandidate,
  isSameSong,
  titleMatches,
  VideoDetails,
  YoutubeCandidate,
} from './youtube-match';

const execFileAsync = promisify(execFile);
const SEARCH_RESULTS = 8;
/** YouTube Music songs named like the track whose artist and duration are checked */
const MUSIC_CANDIDATES = 3;
/**
 * yt-dlp errors an account solves: "Sign in to confirm your age", "Sign in to confirm
 * you're not a bot"… yt-dlp then advises "--cookies-from-browser or --cookies"
 */
const NEEDS_ACCOUNT = /sign in to confirm|--cookies/i;
const SEARCH_TIMEOUT_MS = 2 * 60_000;
const DOWNLOAD_TIMEOUT_MS = 15 * 60_000;

/**
 * The best YouTube result may not be the Spotify track (another title, another length, a
 * live version…): it is not downloaded, the user checks it and decides.
 */
export class UncertainMatchError extends Error {
  constructor(
    /** The doubtful video, kept for the user to check it */
    readonly url: string,
    message: string,
  ) {
    super(message);
  }
}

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
    // 1. YouTube Music has the audio of the album itself, without a clip's intro or a
    // fan's cut
    try {
      const official = await this.findOnYoutubeMusic(artist, name, durationMs);
      if (official) {
        this.logger.debug(`Found "${query}" on YouTube Music (${official})`);
        return official;
      }
    } catch (err) {
      this.logger.warn(`YouTube Music search failed for "${query}": ${err}`);
    }
    // 2. Otherwise the best YouTube video. YouTube sometimes answers a search with ads
    // only (seen in November 2026 with "PNL - Naha"), or with other songs: "audio"
    // brings the songs back
    let doubtful: CandidateChoice | undefined;
    for (const search of [query, `${query} audio`]) {
      const choice = chooseCandidate(
        await this.search(`ytsearch${SEARCH_RESULTS}:${search}`),
        { artist, name, durationMs },
      );
      if (!choice) {
        continue;
      }
      const { candidate, doubts } = choice;
      if (!doubts.length) {
        this.logger.debug(
          `Found "${query}" -> ${candidate.title} (${candidate.url})`,
        );
        return candidate.url;
      }
      if (!doubtful || doubts.length < doubtful.doubts.length) {
        doubtful = choice;
      }
    }
    if (doubtful) {
      const { candidate, doubts } = doubtful;
      throw new UncertainMatchError(
        candidate.url,
        `Résultat YouTube douteux pour « ${query} » : « ${candidate.title} » ` +
          `(${doubts.join(', ')}). Écoute-le avec l'icône YouTube, puis ` +
          `télécharge-le quand même s'il convient.`,
      );
    }
    throw new Error(`Aucun résultat YouTube pour « ${query} »`);
  }

  /** The song on YouTube Music, if its artist and duration match Spotify's */
  private async findOnYoutubeMusic(
    artist: string,
    name: string,
    durationMs?: number,
  ): Promise<string | undefined> {
    const query = encodeURIComponent(`${artist} ${name}`);
    const songs = await this.search(
      `https://music.youtube.com/search?q=${query}#songs`,
    );
    // Its search gives the titles only: namesakes (the original of a cover, a song of
    // another artist) are told apart with the details of each video
    const namesakes = songs
      .filter((song) => titleMatches(song.title, name))
      .slice(0, MUSIC_CANDIDATES);
    for (const song of namesakes) {
      let details: VideoDetails;
      try {
        details = await this.videoDetails(song.url);
      } catch (err) {
        // Age restricted without cookies, removed…: the next namesake may do
        this.logger.warn(`Unable to read ${song.url}: ${err}`);
        continue;
      }
      if (isSameSong(details, { artist, name, durationMs })) {
        return song.url;
      }
    }
    return undefined;
  }

  private async videoDetails(url: string): Promise<VideoDetails> {
    const { stdout } = await this.runYtDlp([
      '--print',
      '%(.{duration,artists,artist,channel})j',
      '--',
      url,
    ]);
    const info = JSON.parse(stdout.trim().split('\n').pop() || '{}');
    return {
      duration: info.duration ?? undefined,
      artists: [...(info.artists ?? []), info.artist, info.channel].filter(
        (a): a is string => typeof a === 'string' && !!a,
      ),
    };
  }

  /** `target`: a "ytsearchN:" query or a search page URL */
  private async search(target: string): Promise<YoutubeCandidate[]> {
    this.logger.debug(`Searching "${target}" on YT`);
    const { stdout } = await this.runYtDlp([
      '--flat-playlist',
      '--playlist-end',
      String(SEARCH_RESULTS),
      '--dump-json',
      '--',
      target,
    ]);
    return stdout
      .split('\n')
      .filter((line) => line.trim().startsWith('{'))
      .map((line) => JSON.parse(line))
      .filter((e) => e.id && e.live_status !== 'is_live')
      .map((e) => ({
        // Same URL for YouTube and YouTube Music results
        url: `https://www.youtube.com/watch?v=${e.id}`,
        title: e.title,
        duration: e.duration ?? undefined,
        channel: e.channel ?? e.uploader ?? undefined,
        viewCount: e.view_count ?? undefined,
      }));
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
    const args = this.conversionArgs(source, target, track, format, cover);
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

  /** ffmpeg arguments converting `source` into `target`, tagged */
  conversionArgs(
    source: string,
    target: string,
    track: TrackEntity,
    format: string,
    cover?: string,
  ): string[] {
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
      // YouTube's audio is 48 kHz (Opus always is). 44.1 kHz, the rate of CDs and of
      // most masters, is the one every car radio reads
      args.push('-ar', '44100');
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
    return args;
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

  /**
   * Runs yt-dlp without the YouTube account first: an account used for every search and
   * download risks a ban (see the yt-dlp wiki). Its cookies are only sent when YouTube
   * asks for them: age restricted video, "confirm you're not a bot".
   */
  private async runYtDlp(
    args: string[],
    timeout = SEARCH_TIMEOUT_MS,
  ): Promise<{ stdout: string; stderr: string }> {
    try {
      return await this.execYtDlp(args, timeout, false);
    } catch (err) {
      if (!this.hasCookies() || !NEEDS_ACCOUNT.test(String(err))) {
        throw err;
      }
      this.logger.log(
        `YouTube asks for an account: retrying with the cookies (${args.at(-1)})`,
      );
      return this.execYtDlp(args, timeout, true);
    }
  }

  private async execYtDlp(
    args: string[],
    timeout: number,
    withCookies: boolean,
  ): Promise<{ stdout: string; stderr: string }> {
    try {
      return await execFileAsync(
        this.ytDlpPath(),
        [...this.baseArgs(withCookies), ...args],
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

  private hasCookies(): boolean {
    return [
      EnvironmentEnum.YT_COOKIES_FILE,
      EnvironmentEnum.YT_COOKIES_FROM_BROWSER,
    ].some((key) => !!this.configService.get<string>(key)?.trim());
  }

  private baseArgs(withCookies: boolean): string[] {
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
    if (withCookies) {
      const cookiesFile = get(EnvironmentEnum.YT_COOKIES_FILE);
      if (cookiesFile) args.push('--cookies', cookiesFile);
      const cookiesBrowser = get(EnvironmentEnum.YT_COOKIES_FROM_BROWSER);
      if (cookiesBrowser) args.push('--cookies-from-browser', cookiesBrowser);
    }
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
