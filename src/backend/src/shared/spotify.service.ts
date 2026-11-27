import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvironmentEnum } from '../environmentEnum';
import type { SpotifyUrlInfoModule } from 'spotify-url-info';

// Fallback without credentials: parses public Spotify embed pages (exported for the tests).
// CommonJS package whose typings wrongly declare the default export as a type only
export const spotifyEmbed = (
  require('spotify-url-info') as SpotifyUrlInfoModule
)((input, init) => fetch(input, init));

const API = 'https://api.spotify.com/v1';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const MAX_PAGES = 40;
/** Spotify's public pages list the first 100 tracks only (no total is given) */
export const EMBED_MAX_TRACKS = 100;

export type SpotifyType = 'track' | 'album' | 'playlist' | 'artist';

export interface SpotifyRef {
  type: SpotifyType;
  id: string;
}

export interface SpotifyTrack {
  name: string;
  artist: string;
  album?: string;
  albumArtist?: string;
  year?: number;
  spotifyUrl?: string;
  durationMs?: number;
  coverUrl?: string;
}

export interface SpotifyCollection {
  name: string;
  type: SpotifyType;
  tracks: SpotifyTrack[];
  /** Read from a public page that stops at EMBED_MAX_TRACKS: tracks may be missing */
  truncated?: boolean;
}

class SpotifyApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

@Injectable()
export class SpotifyService {
  private readonly logger = new Logger(SpotifyService.name);
  private token?: { value: string; expiresAt: number };

  constructor(private readonly configService: ConfigService) {}

  /** Fetches the name and the tracks behind any Spotify track/album/playlist/artist URL. */
  async getCollection(url: string): Promise<SpotifyCollection> {
    const ref = await this.parseUrl(url);
    let collection: SpotifyCollection;
    if (this.hasCredentials()) {
      try {
        collection = await this.fromApi(ref);
      } catch (err) {
        this.logger.warn(
          `Spotify API failed for ${ref.type} ${ref.id} (${err}), falling back to public embed page`,
        );
      }
    }
    collection ??= await this.fromEmbed(ref);
    return { ...collection, tracks: this.dedupe(collection.tracks) };
  }

  /**
   * Details of a single track. Playlists read from the public embed page come without
   * album nor cover: this fills the gaps, one track at a time.
   */
  async getTrackDetails(spotifyUrl: string): Promise<Partial<SpotifyTrack>> {
    const ref = await this.parseUrl(spotifyUrl);
    if (ref.type !== 'track') {
      throw new Error(`Not a track URL: ${spotifyUrl}`);
    }
    if (this.hasCredentials()) {
      try {
        const track = await this.apiGet(
          `/tracks/${ref.id}`,
          this.marketParam(),
        );
        return this.mapApiTrack(track, track.album);
      } catch (err) {
        this.logger.warn(
          `Spotify API failed for track ${ref.id} (${err}), using the embed page`,
        );
      }
    }
    // The embed page has the cover and the release date, but not the album name
    const data: any = await spotifyEmbed.getData(
      `https://open.spotify.com/track/${ref.id}`,
    );
    const images = data?.visualIdentity?.image ?? data?.coverArt?.sources ?? [];
    const cover = [...images].sort(
      (a, b) => (b.maxWidth ?? b.width ?? 0) - (a.maxWidth ?? a.width ?? 0),
    )[0]?.url;
    return {
      durationMs: data?.duration,
      year: this.parseYear(data?.releaseDate?.isoString),
      coverUrl: this.biggestCoverVariant(cover),
    };
  }

  async parseUrl(input: string): Promise<SpotifyRef> {
    let url = (input ?? '').trim();
    // Short share links (spotify.link / spotify.app.link) redirect to open.spotify.com
    if (/^https?:\/\/(spotify\.link|spotify\.app\.link)\//i.test(url)) {
      const res = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(10_000),
      });
      url = res.url;
    }
    const match =
      url.match(
        /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|artist)\/([A-Za-z0-9]+)/i,
      ) ?? url.match(/^spotify:(track|album|playlist|artist):([A-Za-z0-9]+)$/i);
    if (!match) {
      throw new Error(
        `Lien Spotify non reconnu : « ${input} ». Colle le lien d'un album, d'une playlist, d'un titre ou d'un artiste.`,
      );
    }
    return { type: match[1].toLowerCase() as SpotifyType, id: match[2] };
  }

  // ---------------------------------------------------------------- Web API

  private hasCredentials(): boolean {
    return !!(
      this.configService.get<string>(EnvironmentEnum.SPOTIFY_CLIENT_ID) &&
      this.configService.get<string>(EnvironmentEnum.SPOTIFY_CLIENT_SECRET)
    );
  }

  private async fromApi(ref: SpotifyRef): Promise<SpotifyCollection> {
    switch (ref.type) {
      case 'track':
        return this.apiTrack(ref.id);
      case 'album':
        return this.apiAlbum(ref.id);
      case 'playlist':
        return this.apiPlaylist(ref.id);
      case 'artist':
        return this.apiArtist(ref.id);
    }
  }

  private async apiTrack(id: string): Promise<SpotifyCollection> {
    const track = await this.apiGet(`/tracks/${id}`, this.marketParam());
    const mapped = this.mapApiTrack(track, track.album);
    return {
      name: `${mapped.artist} - ${mapped.name}`,
      type: 'track',
      tracks: [mapped],
    };
  }

  private async apiAlbum(id: string): Promise<SpotifyCollection> {
    const album = await this.apiGet(`/albums/${id}`, this.marketParam());
    const items = [...(album.tracks?.items ?? [])];
    if (album.tracks?.next) {
      items.push(...(await this.apiPaginate(album.tracks.next)));
    }
    return {
      name: `${this.joinArtists(album.artists)} - ${album.name}`,
      type: 'album',
      tracks: items.filter(Boolean).map((t) => this.mapApiTrack(t, album)),
    };
  }

  private async apiPlaylist(id: string): Promise<SpotifyCollection> {
    const playlist = await this.apiGet(`/playlists/${id}`, { fields: 'name' });
    const params = {
      limit: '50',
      additional_types: 'track',
      ...this.marketParam(),
    };
    let entries: any[];
    try {
      // Endpoint introduced by the February 2026 Web API changes
      entries = await this.apiPaginate(
        this.buildUrl(`/playlists/${id}/items`, params),
      );
    } catch (err) {
      if (
        !(err instanceof SpotifyApiError) ||
        ![403, 404].includes(err.status)
      ) {
        throw err;
      }
      // Older apps (extended quota) may still use the legacy endpoint
      entries = await this.apiPaginate(
        this.buildUrl(`/playlists/${id}/tracks`, params),
      );
    }
    const tracks = entries
      .map((entry) => entry?.item ?? entry?.track)
      .filter(
        (t) => t && (t.type === undefined || t.type === 'track') && !t.is_local,
      )
      .map((t) => this.mapApiTrack(t, t.album));
    return { name: playlist.name, type: 'playlist', tracks };
  }

  private async apiArtist(id: string): Promise<SpotifyCollection> {
    const artist = await this.apiGet(`/artists/${id}`);
    const releases = await this.apiPaginate(
      this.buildUrl(`/artists/${id}/albums`, {
        include_groups: 'album,single',
        limit: '10',
        ...this.marketParam(),
      }),
    );
    const max = Number(
      this.configService.get<string>(
        EnvironmentEnum.SPOTIFY_ARTIST_MAX_RELEASES,
      ) || 10,
    );
    const latest = releases
      .filter(Boolean)
      .sort((a, b) =>
        String(b.release_date).localeCompare(String(a.release_date)),
      )
      .slice(0, max);
    const tracks: SpotifyTrack[] = [];
    for (const release of latest) {
      const items = await this.apiPaginate(
        this.buildUrl(`/albums/${release.id}/tracks`, {
          limit: '50',
          ...this.marketParam(),
        }),
      );
      tracks.push(
        ...items.filter(Boolean).map((t) => this.mapApiTrack(t, release)),
      );
    }
    return { name: artist.name, type: 'artist', tracks };
  }

  private mapApiTrack(track: any, album?: any): SpotifyTrack {
    return {
      name: track.name,
      artist: this.joinArtists(track.artists),
      album: album?.name,
      albumArtist: this.joinArtists(album?.artists) || undefined,
      year: this.parseYear(album?.release_date),
      spotifyUrl:
        track.external_urls?.spotify ??
        (track.id ? `https://open.spotify.com/track/${track.id}` : undefined),
      durationMs: track.duration_ms,
      coverUrl: this.biggestImage(album?.images),
    };
  }

  private async apiPaginate(firstUrl: string): Promise<any[]> {
    const items: any[] = [];
    let next: string | null = firstUrl;
    for (let page = 0; next && page < MAX_PAGES; page++) {
      const data = await this.apiGet(next);
      items.push(...(data.items ?? []));
      next = data.next ?? null;
    }
    return items;
  }

  private async apiGet(
    pathOrUrl: string,
    params?: Record<string, string>,
    retry = 0,
  ): Promise<any> {
    const url = pathOrUrl.startsWith('http')
      ? pathOrUrl
      : this.buildUrl(pathOrUrl, params);
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${await this.getToken()}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 429 && retry < 3) {
      const wait = Number(res.headers.get('retry-after') ?? 2) * 1000;
      await new Promise((r) => setTimeout(r, Math.min(wait, 30_000)));
      return this.apiGet(pathOrUrl, params, retry + 1);
    }
    if (res.status === 401 && retry < 1) {
      this.token = undefined;
      return this.apiGet(pathOrUrl, params, retry + 1);
    }
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300);
      throw new SpotifyApiError(
        res.status,
        `Spotify API ${res.status} on ${new URL(url).pathname}: ${body}`,
      );
    }
    return res.json();
  }

  private async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) {
      return this.token.value;
    }
    const id = this.configService.get<string>(
      EnvironmentEnum.SPOTIFY_CLIENT_ID,
    );
    const secret = this.configService.get<string>(
      EnvironmentEnum.SPOTIFY_CLIENT_SECRET,
    );
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      throw new SpotifyApiError(
        res.status,
        `Spotify token request failed (${res.status}): ${(await res.text()).slice(0, 200)}`,
      );
    }
    const data = await res.json();
    this.token = {
      value: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    };
    return this.token.value;
  }

  private buildUrl(path: string, params: Record<string, string> = {}): string {
    const url = new URL(`${API}${path}`);
    Object.entries(params).forEach(([k, v]) => v && url.searchParams.set(k, v));
    return url.toString();
  }

  private marketParam(): Record<string, string> {
    const market = this.configService.get<string>(
      EnvironmentEnum.SPOTIFY_MARKET,
    );
    return market ? { market } : {};
  }

  // ----------------------------------------------------- Embed page fallback

  private async fromEmbed(ref: SpotifyRef): Promise<SpotifyCollection> {
    const url = `https://open.spotify.com/${ref.type}/${ref.id}`;
    const { preview, tracks } = await spotifyEmbed.getDetails(url);
    const listed = tracks ?? [];
    const truncated = listed.length >= EMBED_MAX_TRACKS;
    if (truncated) {
      this.logger.warn(
        `The public page of ${ref.type} ${ref.id} only lists its first ${EMBED_MAX_TRACKS} tracks`,
      );
    }
    const isAlbumLike = ref.type === 'album' || ref.type === 'track';
    const mapped: SpotifyTrack[] = listed.map((t: any) => ({
      name: t.name,
      artist: t.artist,
      album: ref.type === 'album' ? preview?.title : undefined,
      albumArtist: ref.type === 'album' ? preview?.artist : undefined,
      spotifyUrl: t.uri
        ? `https://open.spotify.com/track/${String(t.uri).split(':').pop()}`
        : undefined,
      durationMs: t.duration,
      coverUrl: isAlbumLike ? preview?.image : undefined,
    }));
    let name = preview?.title ?? ref.id;
    if (ref.type === 'album' && preview?.artist)
      name = `${preview.artist} - ${name}`;
    if (ref.type === 'track' && mapped[0])
      name = `${mapped[0].artist} - ${mapped[0].name}`;
    return { name, type: ref.type, tracks: mapped, truncated };
  }

  // ------------------------------------------------------------------ utils

  private joinArtists(artists: { name: string }[] = []): string {
    return artists
      .map((a) => a.name)
      .filter(Boolean)
      .join(', ');
  }

  /** "2005-01-01", "2005-01" or "2005" -> 2005 */
  private parseYear(date?: string): number | undefined {
    const year = Number(String(date ?? '').slice(0, 4));
    return year > 1000 ? year : undefined;
  }

  /** Spotify serves each cover in 64, 300 and 640 px: ask for the 640 px one */
  private biggestCoverVariant(url?: string): string | undefined {
    const id = url?.match(
      /\/image\/ab67616d0000(?:1e02|4851|b273)([0-9a-f]+)$/,
    )?.[1];
    return id ? `https://i.scdn.co/image/ab67616d0000b273${id}` : url;
  }

  private biggestImage(
    images: { url: string; width?: number }[] = [],
  ): string | undefined {
    return [...(images ?? [])].sort(
      (a, b) => (b.width ?? 0) - (a.width ?? 0),
    )[0]?.url;
  }

  private dedupe(tracks: SpotifyTrack[]): SpotifyTrack[] {
    const seen = new Set<string>();
    return tracks.filter((t) => {
      if (!t?.name) return false;
      const key = t.spotifyUrl ?? `${t.artist}|${t.name}`.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
}
