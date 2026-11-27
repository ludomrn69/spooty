import { YoutubeService } from './youtube.service';

describe('YoutubeService', () => {
  const service = new YoutubeService({ get: () => undefined } as any);

  it('writes every tag a car radio uses', () => {
    expect(
      service.metadataOptions({
        artist: 'Philippe Katerine, Angèle',
        name: 'Etres humains',
        album: 'Robots Après Tout',
        albumArtist: 'Philippe Katerine',
        year: 2005,
        trackNumber: 1,
        trackTotal: 14,
      }),
    ).toEqual([
      '-metadata',
      'title=Etres humains',
      '-metadata',
      'artist=Philippe Katerine, Angèle',
      '-metadata',
      'album=Robots Après Tout',
      '-metadata',
      'album_artist=Philippe Katerine',
      '-metadata',
      'date=2005',
      '-metadata',
      'track=1/14',
    ]);
  });

  it('skips the tags it does not know', () => {
    expect(
      service.metadataOptions({ artist: 'A', name: 'T', trackNumber: 3 }),
    ).toEqual([
      '-metadata',
      'title=T',
      '-metadata',
      'artist=A',
      '-metadata',
      'track=3',
    ]);
  });
});
