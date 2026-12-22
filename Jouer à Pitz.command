#!/bin/zsh
# Double-clic pour jouer : installe si besoin, construit, puis ouvre le jeu dans le navigateur.
cd "$(dirname "$0")" || exit 1
command -v npm >/dev/null || source ~/.zshrc 2>/dev/null
[ -s ~/.nvm/nvm.sh ] && source ~/.nvm/nvm.sh && nvm use >/dev/null 2>&1
command -v npm >/dev/null || { echo "Node.js 24 est requis : https://nodejs.org"; read -r; exit 1; }
[ -d node_modules ] || npm install || exit 1
npx vite build packages/client || exit 1
echo "Pitz est lancé. Ferme cette fenêtre pour arrêter le jeu."
(sleep 2; open http://localhost:5185) &
npm run server
