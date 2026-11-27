import {
  Component,
  computed,
  effect,
  signal,
  untracked,
  ChangeDetectionStrategy,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { UsbService, UsbVolume } from '../../services/usb.service';

@Component({
  selector: 'app-usb-dialog',
  templateUrl: './usb-dialog.component.html',
  styleUrl: './usb-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
})
export class UsbDialogComponent {
  readonly playlist = this.usbService.dialogPlaylist;
  readonly volumes = signal<UsbVolume[]>([]);
  readonly supported = signal(true);
  readonly loading = signal(false);
  readonly selected = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly ejecting = signal(false);
  readonly ejected = signal<string | null>(null);

  readonly copy = computed(() => {
    const playlist = this.playlist();
    return playlist ? this.usbService.copies()[playlist.id] : undefined;
  });
  readonly copying = computed(() => !!this.copy() && !this.copy()!.done);
  readonly percent = computed(() => {
    const copy = this.copy();
    if (!copy?.totalBytes) return copy?.done ? 100 : 0;
    return Math.round((copy.copiedBytes / copy.totalBytes) * 100);
  });
  readonly selectedVolume = computed(() =>
    this.volumes().find((v) => v.path === this.selected()),
  );

  constructor(private readonly usbService: UsbService) {
    // Every time the dialog opens: fresh list of keys, previous result forgotten
    effect(() => {
      const playlist = this.playlist();
      // Only the opening of the dialog must trigger this, not the copy progress
      untracked(() => {
        if (playlist) {
          this.error.set(null);
          this.ejected.set(null);
          if (this.usbService.copies()[playlist.id]?.done) {
            this.usbService.forget(playlist.id);
          }
          this.refresh();
        }
      });
    });
  }

  refresh(): void {
    this.loading.set(true);
    this.usbService.volumes$().subscribe({
      next: ({ supported, volumes }) => {
        this.supported.set(supported);
        this.volumes.set(volumes);
        // Keep the selection if the key is still there, otherwise pick the only one
        if (!volumes.some((v) => v.path === this.selected())) {
          this.selected.set(volumes.length === 1 ? volumes[0].path : null);
        }
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(this.message(err));
        this.loading.set(false);
      },
    });
  }

  select(path: string): void {
    this.selected.set(path);
  }

  start(): void {
    const playlist = this.playlist();
    const volume = this.selected();
    if (!playlist || !volume) return;
    this.error.set(null);
    this.ejected.set(null);
    this.usbService.copy$(playlist.id, volume).subscribe({
      error: (err) => {
        this.usbService.forget(playlist.id);
        this.error.set(this.message(err));
      },
    });
  }

  eject(): void {
    const volume = this.selectedVolume();
    if (!volume) return;
    this.ejecting.set(true);
    this.usbService.eject$(volume.path).subscribe({
      next: () => {
        this.ejecting.set(false);
        this.ejected.set(volume.name);
        this.selected.set(null);
        this.refresh();
      },
      error: (err) => {
        this.ejecting.set(false);
        this.error.set(this.message(err));
      },
    });
  }

  close(): void {
    this.usbService.closeDialog();
  }

  size(bytes?: number): string {
    if (bytes === undefined) return '?';
    if (bytes >= 1024 ** 3)
      return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} Go`;
    return `${Math.max(1, Math.round(bytes / 1024 ** 2))} Mo`;
  }

  private message(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      return err.error?.message ?? err.message;
    }
    return String(err);
  }
}
