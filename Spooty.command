#!/bin/zsh
# Spooty : double-cliquer sur ce fichier pour lancer Spooty.
# Pour l'arrêter : fermer cette fenêtre du Terminal (ou Ctrl+C).

# Dossier du projet, même quand on lance un raccourci (lien symbolique) posé sur le bureau
PROJECT_DIR="${0:A:h}"
cd "$PROJECT_DIR" || exit 1

export PATH="/opt/homebrew/opt/node@22/bin:/opt/homebrew/bin:/usr/local/opt/node@22/bin:/usr/local/bin:$PATH"

pause_and_exit() {
  echo
  read -k 1 "?Appuie sur une touche pour fermer cette fenêtre."
  exit 1
}

echo "🎵 Spooty"
echo

# 1. Les outils nécessaires
missing=()
for tool in node npm yt-dlp ffmpeg; do
  command -v "$tool" >/dev/null 2>&1 || missing+=("$tool")
done
if (( ${#missing} )); then
  echo "❌ Il manque : ${missing[*]}"
  echo "   Installe-les avec :  brew install node@22 yt-dlp ffmpeg"
  pause_and_exit
fi
if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)'; then
  echo "❌ Spooty a besoin de Node.js 22.12 ou plus récent (installé : $(node -v))."
  echo "   Mets-le à jour avec :  brew upgrade node@22"
  pause_and_exit
fi

# 2. La configuration
if [[ ! -f src/backend/.env ]]; then
  cp src/backend/.env.default src/backend/.env
  echo "ℹ️  Configuration créée : src/backend/.env (identifiants Spotify à y ajouter si besoin)"
fi
PORT="${PORT:-$(grep -E '^PORT=' src/backend/.env | tail -1 | cut -d= -f2 | tr -d '[:space:]')}"
PORT="${PORT:-3000}"
URL="http://localhost:$PORT"

open_browser() {
  [[ -n "$SPOOTY_NO_BROWSER" ]] || open "$URL"
}

# 3. Déjà lancé ? On ouvre simplement la page
if [[ "$(curl -s -m 2 "http://127.0.0.1:$PORT/api")" == "ONLINE" ]]; then
  echo "✅ Spooty tourne déjà : ouverture de $URL"
  open_browser
  exit 0
fi

# 4. Installation et compilation, seulement quand c'est nécessaire
if [[ ! -d node_modules ]]; then
  echo "📦 Première installation (quelques minutes)…"
  npm ci --no-audit --no-fund || pause_and_exit
fi
if [[ ! -f dist/backend/main.js || ! -f dist/frontend/browser/index.html ]] ||
   [[ -n "$(find src package.json package-lock.json -newer dist/backend/main.js \
              \( -name '*.ts' -o -name '*.html' -o -name '*.scss' -o -name '*.json' \) \
              -not -path '*/node_modules/*' -not -name '*spec.ts' -print -quit 2>/dev/null)" ]]; then
  echo "🔧 Compilation de Spooty…"
  npm run build >/tmp/spooty-build.log 2>&1 || {
    echo "❌ La compilation a échoué. Détails : /tmp/spooty-build.log"
    tail -20 /tmp/spooty-build.log
    pause_and_exit
  }
  # Marque la compilation comme à jour même si le backend n'a pas changé
  touch dist/backend/main.js
fi

# 5. Lancement
cd src/backend || exit 1
node ../../dist/backend/main.js &
SERVER_PID=$!
stop_server() {
  kill "$SERVER_PID" 2>/dev/null
  wait "$SERVER_PID" 2>/dev/null
  exit 0
}
# Fermer la fenêtre (HUP) ou Ctrl+C (INT) arrête aussi Spooty
trap stop_server INT TERM HUP

for _ in {1..60}; do
  if [[ "$(curl -s -m 1 "http://127.0.0.1:$PORT/api")" == "ONLINE" ]]; then
    echo
    echo "✅ Spooty est prêt : $URL"
    echo "   Laisse cette fenêtre ouverte pendant les téléchargements. La fermer arrête Spooty."
    echo
    open_browser
    break
  fi
  kill -0 "$SERVER_PID" 2>/dev/null || { echo "❌ Spooty n'a pas pu démarrer (voir les messages ci-dessus)."; pause_and_exit; }
  sleep 0.5
done

wait "$SERVER_PID"
