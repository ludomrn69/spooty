# Spooty remis en état — guide Mac

Version de Spooty 2.0.11 (code original de Raiper34) remise en état en novembre 2026.
Les modifications sont sur la branche Git `revive` : `git diff main revive` pour tout voir.

## Installation

1. Installer les outils avec Homebrew :

   ```bash
   brew install node@22 yt-dlp ffmpeg redis
   echo 'export PATH="$(brew --prefix node@22)/bin:$PATH"' >> ~/.zshrc && source ~/.zshrc
   node -v   # doit afficher v22.x
   ```

2. Ouvrir le dossier `spooty` dans VS Code, puis un terminal intégré (Ctrl + `).

3. Créer la configuration :

   ```bash
   cp src/backend/.env.default src/backend/.env
   ```

   Les identifiants Spotify sont facultatifs (voir plus bas).

4. Installer, compiler, lancer :

   ```bash
   npm install
   npm run build
   npm run start
   ```

   Puis ouvrir http://localhost:3000. Les fichiers arrivent dans `downloads/` à la racine
   du projet (ou dans le dossier indiqué par `DOWNLOADS_PATH`, par exemple
   `/Users/<toi>/Music/Spooty`).

Pour développer avec rechargement automatique : `npm run start:be` dans un terminal et
`npm run start:fe` dans un autre, puis http://localhost:4200.

## Spotify : avec ou sans identifiants

- **Sans identifiants** : Spooty lit les pages publiques de Spotify (titre, album,
  playlist, artiste). Rien à configurer, mais les très grosses playlists peuvent être
  tronquées.
- **Avec identifiants** : créer une app sur https://developer.spotify.com/dashboard
  (API « Web API »), puis remplir `SPOTIFY_CLIENT_ID` et `SPOTIFY_CLIENT_SECRET` dans
  `src/backend/.env`. Depuis février 2026, Spotify exige un compte Premium pour les
  apps en mode développement. Si l'API refuse une requête, Spooty bascule tout seul
  sur les pages publiques.

## Entretien

- **Si les téléchargements YouTube échouent** : `brew upgrade yt-dlp`. YouTube change
  régulièrement, et c'est presque toujours la solution.
- **Message « Sign in to confirm you're not a bot »** : renseigner
  `YT_COOKIES_FROM_BROWSER=chrome` (ou `firefox`, `safari`) dans `.env`. macOS peut
  demander l'accès au trousseau ou un « accès complet au disque » pour le terminal.
- Après une modification du code : `npm run build`, puis relancer `npm run start`.

## Ce qui a été modifié

- **YouTube** : `@distube/ytdl-core` et `yt-search` (abandonnés, cassés) remplacés par
  yt-dlp pour la recherche et le téléchargement. Le runtime JavaScript exigé par yt-dlp
  est le Node.js de l'appli, rien de plus à installer. Le choix de la vidéo tient
  compte de la durée du morceau Spotify (±15 s) pour éviter les versions longues ou les
  extraits.
- **Spotify** : API officielle avec les endpoints de février 2026 (`/playlists/{id}/items`),
  repli sur l'ancien endpoint puis sur les pages publiques. Prise en charge des titres,
  albums, playlists, artistes (10 dernières sorties), des URLs `intl-xx`, `spotify:` et
  des liens courts `spotify.link`.
- **Fichiers** : tags titre, artiste et album, pochette intégrée (mp3), débit réglable
  (`AUDIO_BITRATE`), écriture dans un fichier `.part` renommé à la fin (pas de fichier
  à moitié écrit en cas d'erreur).
- **Bugs de l'original corrigés** :
  - l'abonnement aux playlists ne détectait jamais les nouveaux morceaux ;
  - `REDIS_RUN=false` lançait quand même Redis ;
  - la base et les musiques étaient effacées à chaque `npm run build` (rangées dans `dist/`) ;
  - le téléchargement depuis l'interface plantait avec les noms contenant des emojis ou
    des caractères non latins (en-tête HTTP mal encodé) ;
  - un morceau introuvable partait quand même en téléchargement ;
  - la création d'une playlist plantait si Spotify renvoyait une erreur.
- **Technique** : Node 22, Dockerfile mis à jour (yt-dlp, ffmpeg, Redis), suppression
  du workflow GitHub qui publiait sur le Docker Hub de l'auteur.

## Tests effectués

Testé de bout en bout avec un vrai Redis et un vrai ffmpeg, mais en simulant YouTube et
Spotify (non joignables depuis l'environnement de développement) : titre, album,
playlist, artiste, ancien endpoint, repli sans API, lien court, URL invalide, erreur de
téléchargement et relance, nom accentué, abonnement sans doublon. Le premier vrai
essai se fera donc sur ton Mac.
