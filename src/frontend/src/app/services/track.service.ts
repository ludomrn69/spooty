import { Injectable } from '@angular/core';
import {createStore} from "@ngneat/elf";
import {deleteEntities, selectManyByPredicate, setEntities, upsertEntities, withEntities} from "@ngneat/elf-entities";
import {Socket} from "ngx-socket-io";
import {map, Observable} from "rxjs";
import {HttpClient} from "@angular/common/http";
import {Track, TrackStatusEnum} from "../models/track";

const STORE_NAME = 'track';
const ENDPOINT = '/api/track';
enum WsTrackOperation {
  New = 'trackNew',
  Update = 'trackUpdate',
  Delete = 'trackDelete',
}

@Injectable({
  providedIn: 'root'
})
export class TrackService {

  private store = createStore(
    { name: STORE_NAME },
    withEntities<Track>(),
  );

  getAllByPlaylist(id: number, status?: TrackStatusEnum): Observable<Track[]> {
    return this.store.pipe(
      selectManyByPredicate((track) => track?.playlistId === id),
      map(data => data.filter(item => status === undefined || item.status === status)),
    );
  }

  getCompletedByPlaylist(id: number): Observable<Track[]> {
    return this.getAllByPlaylist(id, TrackStatusEnum.Completed);
  }

  getErrorByPlaylist(id: number): Observable<Track[]> {
    return this.getAllByPlaylist(id, TrackStatusEnum.Error);
  }

  constructor(
    private readonly http: HttpClient,
    private readonly socket: Socket,
  ) {
    this.initWsConnection();
  }

  /** Replaces every track: they come with the playlists (see PlaylistService.fetch) */
  setAll(tracks: Track[]): void {
    this.store.update(setEntities(tracks));
  }

  delete(id: number): void {
    this.http.delete(`${ENDPOINT}/${id}`).subscribe();
  }

  retry(id: number): void {
    this.http.post<void>(`${ENDPOINT}/${id}/retry`, {}).subscribe();
  }

  /** Downloads the YouTube video found for a track in error, once the user checked it */
  downloadAnyway(id: number): void {
    this.http.post<void>(`${ENDPOINT}/${id}/download-anyway`, {}).subscribe();
  }

  private initWsConnection(): void {
    this.socket.on(WsTrackOperation.Update, (track: Track) => this.store.update(upsertEntities(track)));
    this.socket.on(WsTrackOperation.Delete, ({id}: {id: number}) => this.store.update(deleteEntities(Number(id))));
    this.socket.on(WsTrackOperation.New, ({track, playlistId}: {track: Track, playlistId: number}) =>
      this.store.update(upsertEntities([{...track, playlistId}]))
    );
  }
}
