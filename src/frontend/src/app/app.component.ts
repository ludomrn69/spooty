import { Component, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import {
  PlaylistService,
  PlaylistStatusEnum,
} from './services/playlist.service';
import { PlaylistBoxComponent } from './components/playlist-box/playlist-box.component';
import { UsbDialogComponent } from './components/usb-dialog/usb-dialog.component';

@Component({
  selector: 'app-root',
  imports: [
    CommonModule,
    FormsModule,
    PlaylistBoxComponent,
    UsbDialogComponent,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
})
export class AppComponent {
  url = '';
  createLoading$ = this.playlistService.createLoading$;
  playlists$ = this.playlistService.all$;

  constructor(private readonly playlistService: PlaylistService) {
    this.fetchPlaylists();
  }

  fetchPlaylists(): void {
    this.playlistService.fetch();
  }

  download(): void {
    const url = this.url.trim();
    url && this.playlistService.create(url);
    this.url = '';
  }

  deleteCompleted(): void {
    this.playlistService.deleteAllByStatus(PlaylistStatusEnum.Completed);
  }

  deleteFailed(): void {
    this.playlistService.deleteAllByStatus(PlaylistStatusEnum.Error);
  }
}
