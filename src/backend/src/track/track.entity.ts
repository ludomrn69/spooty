import { Entity, Column, PrimaryGeneratedColumn, ManyToOne } from 'typeorm';
import { PlaylistEntity } from '../playlist/playlist.entity';

export enum TrackStatusEnum {
  New,
  Searching,
  Queued,
  Downloading,
  Completed,
  Error,
}

@Entity()
export class TrackEntity {
  @PrimaryGeneratedColumn()
  id?: number;

  @Column()
  artist: string;

  @Column()
  name: string;

  @Column({ nullable: true })
  spotifyUrl?: string;

  @Column({ nullable: true })
  album?: string;

  /** Main artist(s) of the album: lets car radios keep an album together despite featurings */
  @Column({ nullable: true })
  albumArtist?: string;

  /** Release year of the album */
  @Column({ nullable: true })
  year?: number;

  @Column({ nullable: true })
  coverUrl?: string;

  @Column({ nullable: true })
  durationMs?: number;

  /** Position in the Spotify album/playlist (1-based), written in the file name and tags */
  @Column({ nullable: true })
  trackNumber?: number;

  /** Number of tracks in the album/playlist, written as "3/14" in the tags */
  @Column({ nullable: true })
  trackTotal?: number;

  /** File name without extension, fixed at creation so the file can always be found again */
  @Column({ nullable: true })
  fileName?: string;

  @Column({ nullable: true })
  youtubeUrl?: string;

  @Column({ default: TrackStatusEnum.New })
  status?: TrackStatusEnum;

  // Type spelled out: TypeORM must not depend on how the compiler describes "string | null"
  @Column({ type: 'varchar', nullable: true })
  error?: string | null;

  @Column({ default: 0 })
  createdAt?: number;

  @ManyToOne(() => PlaylistEntity, (playlist) => playlist.tracks, {
    onDelete: 'CASCADE',
  })
  playlist?: PlaylistEntity;
}

/** A track read from or saved to the database, hence with its id */
export type SavedTrack = TrackEntity & { id: number };
