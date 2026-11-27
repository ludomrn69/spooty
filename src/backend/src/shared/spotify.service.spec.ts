import {
  EMBED_MAX_TRACKS,
  SpotifyService,
  spotifyEmbed,
} from './spotify.service';

describe('SpotifyService', () => {
  // No credentials: the public pages are used
  const service = new SpotifyService({ get: () => undefined } as any);

  afterEach(() => vi.restoreAllMocks());

  describe('parseUrl', () => {
    it.each([
      ['https://open.spotify.com/album/abc123', 'album', 'abc123'],
      ['https://open.spotify.com/intl-fr/track/T1?si=x', 'track', 'T1'],
      ['https://open.spotify.com/embed/playlist/P1', 'playlist', 'P1'],
      ['  spotify:artist:A1  ', 'artist', 'A1'],
    ])('reads %s', async (url, type, id) => {
      expect(await service.parseUrl(url)).toEqual({ type, id });
    });

    it('explains what is expected for anything else', async () => {
      await expect(service.parseUrl('https://example.com')).rejects.toThrow(
        /Lien Spotify non reconnu/,
      );
    });
  });

  describe('public page', () => {
    const page = (count: number) => ({
      preview: { title: 'Big playlist' },
      tracks: Array.from({ length: count }, (_, i) => ({
        name: `T${i}`,
        artist: 'A',
        uri: `spotify:track:id${i}`,
      })),
    });

    it(`warns that a playlist of ${EMBED_MAX_TRACKS} tracks may be cut`, async () => {
      vi.spyOn(spotifyEmbed, 'getDetails').mockResolvedValue(
        page(EMBED_MAX_TRACKS) as any,
      );
      const collection = await service.getCollection(
        'https://open.spotify.com/playlist/P1',
      );
      expect(collection.tracks).toHaveLength(EMBED_MAX_TRACKS);
      expect(collection.truncated).toBe(true);
    });

    it('does not warn for a smaller playlist', async () => {
      vi.spyOn(spotifyEmbed, 'getDetails').mockResolvedValue(page(42) as any);
      const collection = await service.getCollection(
        'https://open.spotify.com/playlist/P1',
      );
      expect(collection.truncated).toBe(false);
    });
  });
});
