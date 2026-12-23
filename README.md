![Le menu de Pitz : un joueur tient la balle de caoutchouc, à contre-jour sur le grand terrain de Copán](docs/captures/menu.jpg)

# Pitz : Les Seigneurs de Copán

**Le jeu de balle maya en 3D, à deux contre deux, dans le navigateur. Copán, 755 apr. J.-C.**

La cité se relève de la mort de son roi. Sur le grand terrain, on frappe une lourde balle de caoutchouc avec la hanche, on la fait rebondir sur les talus et on vise les têtes d'ara sculptées, sous les yeux du nouveau roi.

| | |
|---|---|
| ![Un match à midi sur le grand terrain de Copán](docs/captures/match.jpg) | ![Une frappe parfaite sur le terrain du village](docs/captures/village.jpg) |
| ![Ton joueur entre sur le terrain, peint en rouge](docs/captures/joueur.jpg) | ![Le Benjamin, adversaire de l'équipe bleue](docs/captures/benjamin.jpg) |
| ![La balle file vers une tête d'ara](docs/captures/ara.jpg) | ![Le roi lève la main sous son dais](docs/captures/roi.jpg) |
| ![Les deux équipes face à face avant le match](docs/captures/face-a-face.jpg) | ![Les joueurs saluent le roi](docs/captures/salut-au-roi.jpg) |
| ![Le public se lève et acclame](docs/captures/public.jpg) | ![Un joueur célèbre la victoire](docs/captures/victoire.jpg) |

## Le jeu

- **La hanche avant tout** : bien se placer, armer, frapper au bon moment. Le coude et l'épaule dépannent sur une balle haute, sans marquer sur un ara
- **Trois frappes** : tendue pour attaquer, haute pour passer, amortie pour surprendre. Une belle passe rend la frappe suivante plus forte
- **Deux contre deux ou duel**, contre des bots de quatre niveaux, du villageois au champion
- **Trois rivaux** à défier en misant du cacao, du tissu ou du jade : le Fils du Conseil, la Tisseuse et le Revenant de Quiriguá
- **Deux terrains** : le grand terrain de Copán et celui d'un village, à l'aube, à midi ou au crépuscule
- **Un public vivant** : il suit la balle, se tend sur les échanges longs et explose quand un ara est touché
- **Un roi qui juge** : il suit la balle des yeux et réagit aux points
- **Des cinématiques** jouées dans le décor : l'ouverture explique les règles, puis viennent l'entrée des joueurs, les aras touchés, la victoire et la défaite
- **Un son fabriqué en direct** : les tambours montent avec la tension du match
- **Un didacticiel** en sept leçons, avec un ancien champion
- **En ligne** : partie rapide ou salon privé, sur une machine ou un réseau local
- **En français et en anglais**, au clavier et à la souris ou à la manette

## Les règles en bref

| Situation | Effet |
|---|---|
| La balle rebondit deux fois dans ton camp | 1 point pour eux |
| Tu touches la balle du pied ou de la tête | 1 point pour eux |
| Ta balle atteint leur ligne de fond | 1 point pour toi |
| Ta frappe à la hanche touche directement une tête d'ara centrale ou adverse | **2 points pour toi** |

À deux contre deux, une équipe a trois touches pour renvoyer la balle, et un joueur ne la touche jamais deux fois de suite. En duel, une seule touche. Un match complet se joue en 8 points ou 15 minutes, un match rapide en 5 points ou 8 minutes. Tous les cas sont dans [REGLES.md](docs/REGLES.md).

## Vrai, supposé ou inventé ?

Personne ne connaît les règles exactes du jeu de balle maya : celles de Pitz sont une proposition. Le jeu le dit clairement. Chaque choix est classé **attesté à Copán**, **attesté ailleurs** ou **supposé**, dans le menu Histoire et dans [HISTOIRE.md](docs/HISTOIRE.md).

Pas d'anneau de pierre, par exemple : aucun n'est connu sur ce terrain. Les têtes d'ara, elles, sont bien celles de Copán.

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
| Clic droit | La même chose, mais la balle part haut : passer, ou te replacer |
| F | La même chose, mais la balle retombe tout près |
| `Espace` | Plonger |
| `Maj` | Courir |
| `E` | Demander la balle |
| `Échap` | Pause |

Toutes les touches se changent dans les réglages.

## Performances

Trois qualités au choix dans les réglages : basse, moyenne et élevée. La netteté s'adapte seule pour garder un jeu fluide. Sur le Mac de développement, un match tourne à environ 60 images par seconde en qualité élevée. Le jeu utilise WebGPU quand le navigateur le propose, sinon WebGL 2.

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
| `npm run build` | Version finale dans `dist/` |
| `npm run budgets` | Taille de la version finale, comparée aux limites du projet |
| `npm run sim` | Matchs de bots simulés |
| `node tools/measure.ts high` | Fluidité dans Chrome (`low`, `medium`, `high`, puis `webgl`) |
| `node tests/e2e-play.ts` | Un échange joué au clavier et à la souris |
| `node tests/e2e-online.ts` | Deux navigateurs dans un salon, après `npm run build` |

`?stats=1` affiche les mesures, `?auto=1` fait jouer un bot à ta place, `/poses.html` montre les postures. Blender 5.3 sert à régénérer les modèles.

**Suivi :** ce qui est fait et ce qui reste est dans [TACHES.md](docs/TACHES.md).

**Documents :** [brief](docs/PROMPT.md) · [règles](docs/REGLES.md) · [histoire](docs/HISTOIRE.md) · [technique](docs/ARCHITECTURE.md) · [décisions](docs/DECISIONS.md) · [direction artistique](docs/DIRECTION_QUALITE.md) · [sources](references/SOURCES.md)

---

Projet personnel et non commercial.
