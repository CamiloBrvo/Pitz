# Pitz : Les Seigneurs de Copán

Jeu de balle maya en 3D, 2 contre 2, dans le navigateur. Copán, 755 apr. J.-C.

**État : jouable en solo et en ligne sur sa propre machine.** Suivi : [docs/TACHES.md](docs/TACHES.md).

- Le brief qui fait autorité : [docs/PROMPT.md](docs/PROMPT.md)
- Où on en est : [docs/TACHES.md](docs/TACHES.md)
- Choix et points ouverts : [docs/DECISIONS.md](docs/DECISIONS.md)
- Règles : [docs/REGLES.md](docs/REGLES.md) · Histoire : [docs/HISTOIRE.md](docs/HISTOIRE.md) · Technique : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Sources : [references/SOURCES.md](references/SOURCES.md) · Crédits : [docs/CREDITS.md](docs/CREDITS.md)

## Prérequis

- Node.js 24 LTS (`.nvmrc`)
- Blender 5.3 pour régénérer les modèles

## Jouer

```bash
npm install
```
```bash
npm run dev
```
Puis ouvrir http://localhost:5180. Pour le jeu en ligne, lancer aussi le serveur dans un second terminal :
```bash
npm run server
```
Pour jouer entre machines d'un même réseau : `npm run build`, puis `HOST=0.0.0.0 npm run server`, et ouvrir l'adresse de la machine sur le port 5185.

## Commandes

| Commande | Rôle |
|---|---|
| `npm test` | Tests des règles, de l'interface et du réseau |
| `npm run build` | Version finale dans `dist/`, échoue si un budget de taille est dépassé |
| `npm run sim` | Matchs de bots simulés |
| `node tools/measure.ts high` | Fluidité dans Chrome (`low`, `medium`, `high`, puis `webgl`) |
| `node tests/e2e-play.ts` | Un échange joué au clavier et à la souris |
| `node tests/e2e-online.ts` | Deux navigateurs dans un salon, après `npm run build` |

Adresses utiles : `?stats=1` affiche les mesures, `?auto=1` fait jouer un bot à ta place, `/poses.html` montre toutes les postures.
