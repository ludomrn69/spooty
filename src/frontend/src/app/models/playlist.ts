export interface Playlist {
  id: number;
  name?: string;
  spotifyUrl: string;
  error?: string | null;
  /** Something to know, the playlist being downloaded anyway */
  warning?: string | null;
  active: boolean;
  createdAt: number;
}
