# Spooty — guide Mac

Spooty télécharge en MP3 les albums, playlists, titres et artistes Spotify. Il lit les
informations sur Spotify puis récupère le son sur YouTube.

C'est la version 3.0.0, tirée du Spooty 2.0.11 de Filip Gulan (Raiper34), remise en état
et améliorée en novembre 2026 sur la branche Git `revive`.

## Installation (une seule fois)

1. Installer les outils avec Homebrew :

   ```bash
   brew install node@22 yt-dlp ffmpeg
   echo 'export PATH="/opt/homebrew/opt/node@22/bin:$PATH"' >> ~/.zprofile
   ```

   Ouvrir ensuite un nouveau Terminal. `node -v` doit afficher v22.12 ou plus récent.

2. *(Recommandé)* Ajouter les identifiants Spotify dans `src/backend/.env` (voir
   [Spotify](#spotify--avec-ou-sans-identifiants)).

3. Double-cliquer sur **`Spooty.command`**, à la racine du projet. Le premier lancement
   installe et compile tout, ce qui prend quelques minutes.

   Pour avoir un raccourci sur le bureau (c'est déjà fait sur ton Mac) :

   ```bash
   ln -s "$PWD/Spooty.command" ~/Desktop/Spooty.command
   ```

   Si macOS refuse d'ouvrir le fichier : clic droit, puis **Ouvrir**.

## Utilisation

- **Lancer** : double-clic sur `Spooty.command`. Une fenêtre du Terminal s'ouvre et le
  navigateur affiche http://localhost:3000.
- **Arrêter** : fermer la fenêtre du Terminal. Les téléchargements en cours reprennent au
  lancement suivant.
- **Télécharger** : coller un lien Spotify (album, playlist, titre ou artiste), puis
  cliquer sur **Télécharger**. Pour un artiste, Spooty prend ses 10 dernières sorties
  avec des identifiants Spotify, et ses 10 titres les plus écoutés sans.
- **Fichiers** : ils arrivent dans `downloads/<Artiste - Album>/` à la racine du projet,
  numérotés dans l'ordre Spotify : `01 - Artiste - Titre.mp3`.
- **Boutons d'une playlist** :

  | Icône | Action |
  | ----- | ------ |
  | 📂 | Ouvrir le dossier dans le Finder |
  | USB | Copier sur une clé USB |
  | 🔒 | Suivre la playlist : ses nouveaux morceaux sont téléchargés automatiquement (vérification au lancement de Spooty, puis toutes les heures), et numérotés à la suite des fichiers déjà là |
  | ↻ | Relancer les morceaux en erreur |
  | ✕ | Retirer de la liste (les fichiers restent sur le disque) |

- **Déjà téléchargé** : un morceau déjà présent dans le dossier n'est pas retéléchargé,
  même si tu recolles le même lien.
- **Résultat YouTube douteux** : quand la meilleure vidéo trouvée n'a pas le bon titre,
  dure plus de 30 s de plus ou de moins que sur Spotify, ou est une version live, cover,
  remix…, Spooty ne la télécharge pas. Le morceau passe en **Erreur**, et la raison
  s'affiche en survolant l'étiquette. Écoute la vidéo avec l'icône YouTube :
  - si c'est le bon morceau, clique sur **⬇** pour la télécharger quand même ;
  - sinon, **↻** relance la recherche.

## Mettre un album sur une clé USB pour la voiture

1. **La clé doit être en FAT32.** Dans **Utilitaire de disque**, choisir la clé, puis
   **Effacer**, format « MS-DOS (FAT) ». ⚠️ Cela efface la clé.
2. **Copier.** Dans Spooty, cliquer sur l'icône USB de l'album, choisir la clé, puis
   **Copier**.
3. **Éjecter.** Cliquer sur **Éjecter la clé**, puis la débrancher.

Ce que Spooty fait pour que l'autoradio s'y retrouve :

- **Ordre des morceaux** : il les copie dans l'ordre de l'album. Certains autoradios jouent
  les fichiers dans l'ordre où ils ont été écrits, pas par ordre alphabétique.
- **Fichiers cachés** : il supprime les fichiers « `._` » créés par macOS. Certains
  autoradios les affichent comme des morceaux illisibles.
- **Tags** : il écrit titre, artiste, album, artiste de l'album, année, numéro « 3/14 » et
  pochette. Le format est ID3v2.3, plus un tag ID3v1 pour les vieux appareils, car beaucoup
  d'autoradios ne lisent pas le format ID3v2.4.

Si tu copies à la main avec le Finder, lance ensuite
`dot_clean -m "/Volumes/NOM_DE_LA_CLE"` avant d'éjecter.

## Spotify : avec ou sans identifiants

Pour créer des identifiants, crée une app sur https://developer.spotify.com/dashboard (API
« Web API »), puis remplis `SPOTIFY_CLIENT_ID` et `SPOTIFY_CLIENT_SECRET` dans
`src/backend/.env`.

- **Albums, titres et artistes** : avec identifiants, Spooty passe par l'API officielle.
  Sans identifiants, il lit les pages publiques de Spotify.
- **Playlists** : depuis 2026, l'API exige que l'utilisateur se connecte pour lire une
  playlist. Spooty lit donc la liste des morceaux sur la page publique, puis complète chaque
  morceau :
  - **avec identifiants** : album, artiste de l'album, année et pochette ;
  - **sans identifiants** : seulement la pochette et l'année.

  ⚠️ La page publique ne montre que les **100 premiers morceaux** d'une playlist. Pour une
  playlist plus longue, Spooty affiche un avertissement : les morceaux suivants ne sont pas
  téléchargés (et, pour une playlist suivie, les ajouts au-delà de la 100ᵉ place ne sont pas
  vus).

## Réglages (`src/backend/.env`)

Après une modification, relance Spooty.

| Réglage | Par défaut | Rôle |
| ------- | ---------- | ---- |
| `DOWNLOADS_PATH` | `../../downloads` | Dossier des musiques (absolu possible, ex. `/Users/moi/Music/Spooty`) |
| `FORMAT` | `mp3` | Format des fichiers (la pochette n'est intégrée qu'en mp3) |
| `AUDIO_BITRATE` | `192k` | Débit audio |
| `PORT` | `3000` | Port de la page web |
| `HOST` | `127.0.0.1` | `127.0.0.1` : accessible depuis ce Mac seulement. `0.0.0.0` : ouvert au réseau local, **sans mot de passe** |
| `ALLOWED_HOSTS` | | Autres noms par lesquels ouvrir Spooty, séparés par des virgules. `localhost`, les adresses IP et le nom de ce Mac marchent toujours |
| `DOWNLOAD_CONCURRENCY` | `3` | Nombre de morceaux téléchargés en même temps |
| `SPOTIFY_MARKET` | `FR` | Pays du catalogue Spotify |
| `SPOTIFY_ARTIST_MAX_RELEASES` | `10` | Nombre de sorties prises pour un lien d'artiste (avec identifiants) |
| `YT_COOKIES_FROM_BROWSER` | | Navigateur dont réutiliser les cookies YouTube (`safari`, `chrome`, `firefox`) |

## Entretien

- **Si les téléchargements échouent** : lance `brew upgrade yt-dlp`. YouTube change
  souvent, et c'est presque toujours la solution.
- **Message « Sign in to confirm you're not a bot »** : mets
  `YT_COOKIES_FROM_BROWSER=chrome` (ou `safari`, `firefox`) dans `.env`. macOS peut
  demander l'accès au trousseau ou un « accès complet au disque » pour le Terminal.
- **Après une modification du code** : le lanceur recompile tout seul au démarrage suivant.

Pour développer :

| Commande | Rôle |
| -------- | ---- |
| `npm run start:be` puis `npm run start:fe` | Rechargement automatique, sur http://localhost:4200 |
| `npm test -w backend` | Tests unitaires du backend |
| `npm run test:e2e -w backend` | Test de démarrage complet, sur une base temporaire |
| `npm test -w frontend` | Tests du frontend |
| `npm run lint -w backend` | Vérification du style |

Sur GitHub, tous ces tests et la compilation tournent à chaque envoi de code
([.github/workflows/ci.yml](.github/workflows/ci.yml)).

## Ce qui a changé par rapport à l'original

### Remise en état

- **YouTube** : remplacement des bibliothèques abandonnées par yt-dlp.
- **Spotify** : passage à l'API Spotify de 2026, avec repli sur les pages publiques. Les
  liens `intl-xx`, `spotify:` et `spotify.link` sont acceptés.
- **Bugs de l'original corrigés** :
  - l'abonnement aux playlists ne détectait jamais les nouveaux morceaux ;
  - la base et les musiques étaient effacées à chaque compilation ;
  - le téléchargement plantait avec les noms à emojis ;
  - un morceau introuvable partait quand même en téléchargement ;
  - un morceau supprimé restait affiché ;
  - un morceau relancé pouvait se bloquer ;
  - etc.

### Pour la voiture

- Noms de fichiers numérotés.
- Tags lisibles par les autoradios.
- Copie sur clé USB et éjection depuis l'interface.
- Bouton « Ouvrir le dossier ».

### Téléchargements

- 3 morceaux à la fois.
- Choix de la vidéo YouTube par score : durée, chaîne officielle, versions live, cover et
  remix écartées.
- Résultat douteux jamais téléchargé en silence : c'est toi qui décides.
- Pochettes et albums récupérés pour les playlists.
- Morceaux déjà présents sautés.
- Reprise automatique après un arrêt.

### Confort et sécurité

- Lancement en double-clic.
- Interface en français.
- Accès limité à ce Mac.
- Les autres sites web ne peuvent pas piloter Spooty à ta place : ni formulaire caché, ni
  « DNS rebinding ».
- L'API n'accepte que les champs attendus.

### Technique

- **Versions** : Node 22.12+, NestJS 12, Angular 22, TypeScript 6, TypeORM 1 avec
  better-sqlite3.
- **Plus de Redis** : la file d'attente est en mémoire, et la base sert de référence.
- **Plus de fluent-ffmpeg** (abandonné) : ffmpeg est appelé directement.
- **Tests** sous Vitest, lancés automatiquement sur GitHub.
- **TypeScript** : contrôle strict des valeurs nulles dans le backend.
- **npm audit** : 0 faille, contre 90 au départ.

## Tests effectués (novembre 2026, en conditions réelles sur ce Mac)

- **Album** « Robots Après Tout » de Philippe Katerine : 14 morceaux sur 14, aucune durée
  à plus de 2,5 s de Spotify.
- **Playlist publique de 5 morceaux** : albums, années et pochettes en 640 px récupérés.
- **Clé USB** : copie sur une image disque FAT, avec ordre conservé, aucun fichier `._`,
  refus d'une seconde copie simultanée, puis éjection.
- **Reprise** après un arrêt brutal en plein téléchargement.
- **Lanceur** : depuis le raccourci du bureau, avec recompilation automatique.
- **Accès** : refusé depuis le réseau local.

Non testés : l'image Docker (Docker n'est pas installé sur ce Mac) et un vrai autoradio.
