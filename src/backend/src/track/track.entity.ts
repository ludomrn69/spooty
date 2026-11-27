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

  @Column({ nullable: true })
  coverUrl?: string;

  @Column({ nullable: true })
  durationMs?: number;

  /** Position in the Spotify album/playlist (1-based), written in the file name and tags */
  @Column({ nullable: true })
  trackNumber?: number;

  /** File name without extension, fixed at creation so the file can always be found again */
  @Column({ nullable: true })
  fileName?: string;

  @Column({ nullable: true })
  youtubeUrl?: string;

  @Column({ default: TrackStatusEnum.New })
  status?: TrackStatusEnum;

  @Column({ nullable: true })
  error?: string;

  @Column({ default: 0 })
  createdAt?: number;

  @ManyToOne(() => PlaylistEntity, (playlist) => playlist.tracks, {
    onDelete: 'CASCADE',
  })
  playlist?: PlaylistEntity;
}
