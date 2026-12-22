![Un match sur le grand terrain de Copán](docs/captures/match.jpg)

# Pitz : Les Seigneurs de Copán

**Le jeu de balle maya en 3D, à deux contre deux, dans le navigateur. Copán, 755 apr. J.-C.**

La cité se relève de la mort de son roi. Sur le terrain sacré, on frappe une lourde balle de caoutchouc avec la hanche, on la fait rebondir sur les talus et on vise les têtes d'ara sculptées.

| | |
|---|---|
| ![Le menu principal](docs/captures/menu.jpg) | ![Un joueur aux couleurs des deux équipes](docs/captures/joueur-equipes.jpg) |

![Le grand terrain avant et après la montée en qualité](docs/captures/rendu-avant-apres.jpg)

## Le jeu

- **Deux contre deux**, ou en duel, contre des bots de quatre niveaux
- **La frappe à la hanche** : tout se joue sur le placement et le moment
- **Les têtes d'ara** : les toucher directement change une partie
- **Un didacticiel** en six leçons, avec un ancien champion
- **Trois rivaux** et leurs paris en fèves de cacao
- **Deux terrains** : le grand terrain de Copán, avec son roi et son public, et celui d'un village
- **Des cinématiques** jouées dans le décor : entrée des joueurs, ara touché, victoire et défaite. Une touche les passe
- **Des célébrations** entre coéquipiers après chaque point
- **En ligne** : partie rapide ou salon privé, sur une machine ou un réseau local
- **Des choix historiques expliqués** : ce qui est attesté, supposé ou inventé est noté dans [HISTOIRE.md](docs/HISTOIRE.md)

> **En cours :** une grande montée en qualité des personnages, du décor, de la lumière, des animations, des cinématiques et de l'interface. Suivi dans [TACHES.md](docs/TACHES.md).

## Jouer

Il faut [Node.js](https://nodejs.org) 24, un ordinateur avec clavier et souris (ou une manette), et un navigateur récent.

**Sur Mac**, double-clique sur `Jouer à Pitz.command`. Le premier lancement installe et construit le jeu.

**Sur tous les systèmes :**

```bash
git clone https://github.com/CamiloBrvo/Pitz.git
cd Pitz
npm install
npm run build
npm run server
```

Ouvre ensuite http://localhost:5185. Pour jouer entre machines d'un même réseau, lance plutôt `HOST=0.0.0.0 npm run server` et ouvre l'adresse de cette machine sur le port 5185.

## Commandes

| Touche | Action |
|---|---|
| Souris | Viser |
| `Z` `Q` `S` `D` / `W` `A` `S` `D` / flèches | Se déplacer |
| Clic gauche | Maintenir pour armer, relâcher pour frapper. Au service : un clic lance, le suivant frappe |
| `Espace` | Plonger |
| `Maj` | Courir |
| `E` | Demander la balle |
| `Échap` | Pause |

Toutes les touches se changent dans les réglages.

## Sous le capot

[Three.js](https://threejs.org) (WebGPU, avec repli sur WebGL 2), physique [Rapier](https://rapier.rs), TypeScript. Décor, textures, sons et musique sont fabriqués par les scripts du projet ; les corps partent de la base libre MPFB. Détails dans [CREDITS.md](docs/CREDITS.md).

| Dossier | Contenu |
|---|---|
| `packages/game-core/` | Règles, physique et bots, sans affichage |
| `packages/client/` | Rendu, animation, interface et son |
| `packages/server/` | Arbitre des parties en ligne |
| `blender/` | Scripts de modélisation |
| `assets/` | Modèles et textures exportés |
| `tests/`, `tools/` | Tests, captures et mesures |

### Développement

| Commande | Effet |
|---|---|
| `npm run dev` | Serveur de développement sur http://localhost:5180 (`npm run server` en plus pour le jeu en ligne) |
| `npm test` | Tests des règles, de l'interface et du réseau |
| `npm run build` | Version finale dans `dist/`, échoue si un budget de taille est dépassé |
| `npm run sim` | Matchs de bots simulés |
| `node tools/measure.ts high` | Fluidité dans Chrome (`low`, `medium`, `high`, puis `webgl`) |
| `node tests/e2e-play.ts` | Un échange joué au clavier et à la souris |
| `node tests/e2e-online.ts` | Deux navigateurs dans un salon, après `npm run build` |

`?stats=1` affiche les mesures, `?auto=1` fait jouer un bot à ta place, `/poses.html` montre les postures. Blender 5.3 sert à régénérer les modèles.

**Documents :** [brief](docs/PROMPT.md) · [règles](docs/REGLES.md) · [histoire](docs/HISTOIRE.md) · [technique](docs/ARCHITECTURE.md) · [décisions](docs/DECISIONS.md) · [direction artistique](docs/DIRECTION_QUALITE.md) · [sources](references/SOURCES.md)
