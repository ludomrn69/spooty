import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import { basename, join } from 'path';
import { pipeline } from 'stream/promises';

const execFileAsync = promisify(execFile);
const VOLUMES_DIR = '/Volumes';

export interface UsbVolume {
  /** Mount point, e.g. /Volumes/MA CLE */
  path: string;
  name: string;
  /** "msdos", "exfat", "apfs", "hfs"… */
  filesystem: string;
  /** "MS-DOS (FAT32)", "ExFAT"… as shown by macOS */
  filesystemName: string;
  freeBytes?: number;
  totalBytes?: number;
  /** FAT32 is the only format every car radio reads */
  carFriendly: boolean;
}

export interface CopyProgress {
  copiedFiles: number;
  totalFiles: number;
  copiedBytes: number;
  totalBytes: number;
}

export interface CopyResult {
  destination: string;
  copiedFiles: number;
  skippedFiles: number;
}

/** Copies downloaded folders to USB keys (macOS only: uses diskutil and dot_clean). */
@Injectable()
export class UsbService {
  private readonly logger = new Logger(UsbService.name);

  isSupported(): boolean {
    return process.platform === 'darwin';
  }

  /** External, writable volumes: USB keys, SD cards, external drives. */
  async listVolumes(): Promise<UsbVolume[]> {
    if (!this.isSupported()) {
      return [];
    }
    let names: string[];
    try {
      names = await fs.promises.readdir(VOLUMES_DIR);
    } catch {
      return [];
    }
    const volumes: UsbVolume[] = [];
    for (const name of names) {
      const path = join(VOLUMES_DIR, name);
      try {
        // The startup disk is a symlink to "/"
        if ((await fs.promises.realpath(path)) === '/') continue;
        const { stdout } = await execFileAsync(
          'diskutil',
          ['info', '-plist', path],
          {
            timeout: 15_000,
          },
        );
        const info = parsePlist(stdout);
        const external =
          info.Internal === false ||
          info.Ejectable === true ||
          info.RemovableMedia === true;
        if (!external || info.WritableVolume === false) continue;
        const filesystem = String(info.FilesystemType ?? '').toLowerCase();
        volumes.push({
          path,
          name: String(info.VolumeName ?? name),
          filesystem,
          filesystemName: String(
            info.FilesystemUserVisibleName ?? info.FilesystemName ?? filesystem,
          ),
          freeBytes: num(
            info.FreeSpace ?? info.APFSContainerFree ?? info.VolumeFreeSpace,
          ),
          totalBytes: num(info.TotalSize ?? info.Size),
          carFriendly: filesystem === 'msdos',
        });
      } catch (err) {
        this.logger.debug(`Ignoring volume ${path}: ${err}`);
      }
    }
    return volumes.sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Copies the audio files of `sourceFolder` into a folder of the same name on the key, one
   * after the other in name order: some car radios play files in the order they were
   * written, not in alphabetical order. Files already there with the same size are skipped.
   */
  async copyFolder(
    sourceFolder: string,
    volumePath: string,
    onProgress: (progress: CopyProgress) => void = () => undefined,
  ): Promise<CopyResult> {
    const volume = await this.findVolume(volumePath);
    const files = (
      await fs.promises.readdir(sourceFolder, { withFileTypes: true })
    )
      .filter(
        (f) =>
          f.isFile() && !f.name.startsWith('.') && !f.name.endsWith('.part'),
      )
      .map((f) => f.name)
      .sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
    if (!files.length) {
      throw new BadRequestException('Aucun morceau téléchargé à copier');
    }
    const destination = join(volume.path, basename(sourceFolder));
    await fs.promises.mkdir(destination, { recursive: true });

    const toCopy: { name: string; size: number }[] = [];
    let skippedFiles = 0;
    for (const name of files) {
      const { size } = await fs.promises.stat(join(sourceFolder, name));
      const existing = await fs.promises
        .stat(join(destination, name))
        .catch(() => undefined);
      if (existing?.size === size) {
        skippedFiles++;
      } else {
        toCopy.push({ name, size });
      }
    }
    const totalBytes = toCopy.reduce((sum, f) => sum + f.size, 0);
    if (volume.freeBytes !== undefined && totalBytes > volume.freeBytes) {
      throw new BadRequestException(
        `Pas assez de place sur « ${volume.name} » : il faut ${formatBytes(totalBytes)}, ` +
          `il reste ${formatBytes(volume.freeBytes)}`,
      );
    }

    const progress: CopyProgress = {
      copiedFiles: 0,
      totalFiles: toCopy.length,
      copiedBytes: 0,
      totalBytes,
    };
    onProgress({ ...progress });
    for (const { name, size } of toCopy) {
      const target = join(destination, name);
      try {
        // Written straight under its final name: on FAT32, renaming a temporary file moves
        // its directory entry and the car radio would no longer play the album in order.
        // A plain stream copy also carries no Mac metadata.
        await pipeline(
          fs.createReadStream(join(sourceFolder, name)),
          fs.createWriteStream(target),
        );
      } catch (err) {
        await fs.promises.rm(target, { force: true });
        throw err;
      }
      progress.copiedFiles++;
      progress.copiedBytes += size;
      onProgress({ ...progress });
    }
    await this.cleanMacFiles(volume.path, destination);
    this.logger.log(
      `Copied ${toCopy.length} file(s) to ${destination} (${skippedFiles} already there)`,
    );
    return { destination, copiedFiles: toCopy.length, skippedFiles };
  }

  async eject(volumePath: string): Promise<void> {
    const volume = await this.findVolume(volumePath);
    try {
      await execFileAsync('diskutil', ['eject', volume.path], {
        timeout: 60_000,
      });
    } catch (err: any) {
      throw new BadRequestException(
        `Impossible d'éjecter « ${volume.name} » : ${String(err.stderr || err.message).trim()}`,
      );
    }
  }

  /** Opens a folder in the Finder (or the file manager of the computer running Spooty). */
  async openFolder(path: string): Promise<void> {
    await fs.promises.mkdir(path, { recursive: true });
    const command =
      process.platform === 'darwin'
        ? 'open'
        : process.platform === 'win32'
          ? 'explorer'
          : 'xdg-open';
    await execFileAsync(command, [path], { timeout: 15_000 });
  }

  /** Only volumes listed by listVolumes() can be written to or ejected. */
  private async findVolume(volumePath: string): Promise<UsbVolume> {
    if (!this.isSupported()) {
      throw new BadRequestException(
        'La copie sur clé USB ne fonctionne que sur Mac',
      );
    }
    const volume = (await this.listVolumes()).find(
      (v) => v.path === volumePath,
    );
    if (!volume) {
      throw new BadRequestException(
        `Clé USB introuvable : ${volumePath}. Est-elle toujours branchée ?`,
      );
    }
    return volume;
  }

  /**
   * macOS writes its metadata as "._name" files on FAT keys, and some car radios show them
   * as broken tracks: remove those of the copied files and of the folder itself.
   */
  private async cleanMacFiles(
    volumePath: string,
    folder: string,
  ): Promise<void> {
    try {
      await execFileAsync('dot_clean', ['-m', folder], { timeout: 60_000 });
    } catch (err) {
      this.logger.warn(`dot_clean failed on ${folder}: ${err}`);
    }
    // The "._" file of the folder sits next to it, at the root of the key
    await fs.promises.rm(join(volumePath, `._${basename(folder)}`), {
      force: true,
    });
  }
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} Go`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} Mo`;
}

/** Reads the top-level keys of a flat XML property list (output of diskutil -plist). */
export function parsePlist(
  xml: string,
): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  const dict = xml.slice(xml.indexOf('<dict>') + 6);
  const pattern =
    /<key>([^<]+)<\/key>\s*(?:<(true|false)\/>|<(string|integer|real)>([^<]*)<\/\3>|<(array|dict)\/>|<(array|dict)>)/g;
  let depth = 0;
  let match: RegExpExecArray | null;
  // Nested dicts/arrays are skipped: only the top-level keys are needed
  const tokens = /<dict>|<\/dict>|<array>|<\/array>/g;
  const nesting: { index: number; delta: number }[] = [];
  let t: RegExpExecArray | null;
  while ((t = tokens.exec(dict))) {
    nesting.push({ index: t.index, delta: t[0].startsWith('</') ? -1 : 1 });
  }
  let n = 0;
  while ((match = pattern.exec(dict))) {
    while (n < nesting.length && nesting[n].index < match.index) {
      depth += nesting[n++].delta;
    }
    if (depth !== 0) continue;
    const [, key, bool, type, value] = match;
    if (bool) result[key] = bool === 'true';
    else if (type === 'integer' || type === 'real') result[key] = Number(value);
    else if (type === 'string') result[key] = decodeXml(value);
  }
  return result;
}

function decodeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}
