import { UtilsService } from './utils.service';

describe('UtilsService', () => {
  const utils = new UtilsService({ get: () => '' } as any);
  const track = { artist: 'Philippe Katerine', name: "Louxor j'adore" };

  it('prefixes the file name with a 2-digit track number', () => {
    expect(utils.buildTrackFileName(track, 5, 14)).toBe(
      "05 - Philippe Katerine - Louxor j'adore",
    );
  });

  it('pads to 3 digits for lists of 100 tracks or more, so that names sort correctly', () => {
    const names = [9, 10, 100].map((n) =>
      utils.buildTrackFileName(track, n, 120),
    );
    expect(names.map((n) => n.slice(0, 3))).toEqual(['009', '010', '100']);
    expect([...names].sort()).toEqual(names);
  });

  it('removes characters forbidden on USB keys (FAT32)', () => {
    expect(
      utils.buildTrackFileName(
        { artist: 'AC/DC', name: 'What? "Yes" <No>' },
        1,
        3,
      ),
    ).toBe('01 - AC-DC - What- -Yes- -No-');
  });
});
