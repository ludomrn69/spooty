import { Entity, Column, PrimaryGeneratedColumn, OneToMany } from 'typeorm';
import { TrackEntity } from '../track/track.entity';

@Entity()
export class PlaylistEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: true })
  name?: string;

  @Column()
  spotifyUrl: string;

  // Type spelled out: TypeORM must not depend on how the compiler describes "string | null"
  @Column({ type: 'varchar', nullable: true })
  error?: string | null;

  /** Something the user should know, the playlist being usable anyway */
  @Column({ type: 'varchar', nullable: true })
  warning?: string | null;

  @Column({ default: false })
  active?: boolean;

  @Column({ default: 0 })
  createdAt?: number;

  @OneToMany(() => TrackEntity, (track) => track.playlist)
  tracks?: TrackEntity[];
}
