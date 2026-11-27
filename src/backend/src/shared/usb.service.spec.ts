import { formatBytes, parsePlist } from './usb.service';

describe('UsbService helpers', () => {
  it('reads the top-level keys of a diskutil plist, ignoring nested ones', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Ejectable</key>
	<true/>
	<key>FilesystemType</key>
	<string>msdos</string>
	<key>FilesystemUserVisibleName</key>
	<string>MS-DOS (FAT32)</string>
	<key>FreeSpace</key>
	<integer>15873687552</integer>
	<key>Internal</key>
	<false/>
	<key>Nested</key>
	<dict>
		<key>Internal</key>
		<true/>
	</dict>
	<key>Partitions</key>
	<array/>
	<key>VolumeName</key>
	<string>CLE &amp; CO</string>
</dict>
</plist>`;

    expect(parsePlist(xml)).toEqual({
      Ejectable: true,
      FilesystemType: 'msdos',
      FilesystemUserVisibleName: 'MS-DOS (FAT32)',
      FreeSpace: 15873687552,
      Internal: false,
      VolumeName: 'CLE & CO',
    });
  });

  it('formats sizes in French units', () => {
    expect(formatBytes(68 * 1024 ** 2)).toBe('68 Mo');
    expect(formatBytes(15.4 * 1024 ** 3)).toBe('15.4 Go');
  });
});
