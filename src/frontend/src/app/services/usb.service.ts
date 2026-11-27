import {Injectable, signal} from '@angular/core';
import {HttpClient} from "@angular/common/http";
import {Socket} from "ngx-socket-io";
import {Observable, map} from "rxjs";
import {Playlist} from "../models/playlist";

export interface UsbVolume {
  path: string;
  name: string;
  filesystem: string;
  filesystemName: string;
  freeBytes?: number;
  totalBytes?: number;
  carFriendly: boolean;
}

export interface UsbCopyState {
  playlistId: number;
  copiedFiles: number;
  totalFiles: number;
  copiedBytes: number;
  totalBytes: number;
  done: boolean;
  error?: string;
  destination?: string;
  skippedFiles?: number;
}

enum WsUsbOperation {
  Progress = 'usbCopyProgress',
  Done = 'usbCopyDone',
}

@Injectable({
  providedIn: 'root'
})
export class UsbService {

  /** Playlist whose "copy to USB key" dialog is open */
  readonly dialogPlaylist = signal<Playlist | null>(null);
  /** Last known copy state, per playlist */
  readonly copies = signal<Record<number, UsbCopyState>>({});

  constructor(private readonly http: HttpClient,
              private readonly socket: Socket,
  ) {
    this.initWsConnection();
  }

  openDialog(playlist: Playlist): void {
    this.dialogPlaylist.set(playlist);
  }

  closeDialog(): void {
    this.dialogPlaylist.set(null);
  }

  volumes$(): Observable<{supported: boolean, volumes: UsbVolume[]}> {
    return this.http.get<{supported: boolean, volumes: UsbVolume[]}>('/api/usb/volumes');
  }

  copy$(playlistId: number, volume: string): Observable<void> {
    this.setCopy(playlistId, {copiedFiles: 0, totalFiles: 0, copiedBytes: 0, totalBytes: 0, done: false});
    return this.http.post<void>(`/api/playlist/${playlistId}/copy-to-usb`, {volume});
  }

  eject$(volume: string): Observable<void> {
    return this.http.post<void>('/api/usb/eject', {volume}).pipe(map(() => undefined));
  }

  openFolder(playlistId: number): void {
    this.http.post<void>(`/api/playlist/${playlistId}/open-folder`, {}).subscribe();
  }

  forget(playlistId: number): void {
    this.copies.update(copies => {
      const {[playlistId]: _, ...others} = copies;
      return others;
    });
  }

  private setCopy(playlistId: number, state: Omit<UsbCopyState, 'playlistId'>): void {
    this.copies.update(copies => ({...copies, [playlistId]: {...state, playlistId}}));
  }

  private initWsConnection(): void {
    this.socket.on(WsUsbOperation.Progress, (progress: Omit<UsbCopyState, 'done'>) =>
      this.setCopy(progress.playlistId, {...progress, done: false})
    );
    this.socket.on(WsUsbOperation.Done, (result: Partial<UsbCopyState> & {playlistId: number}) => {
      const previous = this.copies()[result.playlistId];
      this.setCopy(result.playlistId, {
        copiedFiles: result.error ? (previous?.copiedFiles ?? 0) : (result.copiedFiles ?? 0),
        totalFiles: previous?.totalFiles ?? result.copiedFiles ?? 0,
        copiedBytes: previous?.copiedBytes ?? 0,
        totalBytes: previous?.totalBytes ?? 0,
        ...result,
        done: true,
      });
    });
  }
}
