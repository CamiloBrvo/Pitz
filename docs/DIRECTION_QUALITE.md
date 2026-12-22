# Direction : passage en haute qualité

Demande de Camilo : tout le jeu doit devenir nettement plus beau et plus soigné, au niveau de **Sylvaile**, son autre jeu. PC seulement.
Images de référence : `docs/refs-qualite/sylvaile-*.jpg`. État de départ : `docs/refs-qualite/pitz-avant-*.jpg`. Sylvaile se lit (`../Sylvaile`), ne se modifie jamais.

## Ce que Sylvaile réussit et que Pitz n'a pas
1. **Un sujet au premier plan**, net, éclairé, avec un décor flou et profond derrière. Pitz montre un terrain vide.
2. **Des matières peintes** : variation de valeur à toutes les échelles, creux sombres, arêtes claires, usure. Pitz a de grands aplats rouges et beiges.
3. **Une lumière lisible** : ombres froides, lumières chaudes, rayons, brume par couches, feuilles traversées par le soleil. Pitz est uniformément orangé.
4. **Une végétation riche** : feuilles, lianes, herbes, fleurs. Pitz a des boules et des cônes.
5. **Une interface fondue dans l'image** : titre dessiné, peu de texte, aucun panneau posé à côté du jeu.
6. **De la vie** : vent, pollen, animaux, tissus qui bougent.

## Style de Pitz
- **Réaliste, main de peintre.** Proportions justes, matières riches, silhouettes fortes. Ni plastique, ni low-poly, ni photo.
- **Palette :** rouge hématite profond, stuc crème, bleu maya, vert jade et quetzal, noir de fumée, or du soleil. Les ombres tirent vers le bleu-vert, jamais vers le brun. La peau reste chaude et lisible.
- **Lisibilité d'abord :** pendant l'échange, la balle, les joueurs et le point de chute se détachent toujours. Les effets s'effacent devant eux.
- **Histoire :** `PROMPT.md` et `HISTOIRE.md` priment. Pas d'anneau de pierre, pas de faux maya ni de glyphes inventés présentés comme vrais, pas de sacrifice montré, pas de sang, pas de flûte « andine ». Toute hypothèse est notée.
- **Tout est original :** scripts Blender et code. Aucun modèle, texture ou son téléchargé. La base MPFB (CC0) reste permise.

## Critère de réussite
On compare les captures avant/après côte à côte, à 1920x1080. Un gros plan à 1,5 m doit tenir. Si l'amélioration ne saute pas aux yeux, le lot n'est pas fini. Chaque auteur regarde ses propres images et recommence au moins deux fois.

## Priorité (D-25)
1. **Les personnages**, joueurs et PNJ : vrais vêtements avec épaisseur, plis et trame, vrais cheveux en mèches, visages vivants. C'est là que le jeu doit progresser le plus.
2. **Des PNJ qui vivent** : ils se parlent, s'interpellent, montrent la balle, portent, servent, jouent de la musique, réagissent chacun à leur manière.
3. **Le vent partout** : tissus, plumes, cheveux, feuilles, fumée, avec les mêmes rafales. Source unique : `render/wind.ts` (lot Végétation).
4. **Une image nette en 4K** à 60 images/s, avec un lancement rapide.
5. **Le plaisir de jeu.** Rien de visuel ne doit gêner l'échange.

Rien pour téléphone ni tactile : ce code est retiré.

## Budgets PC (D-24)
| | Élevé | Moyen |
|---|---|---|
| Triangles affichés | 3 M | 1,5 M |
| Appels de dessin | 400 | 300 |
| Coût d'une image, 1080p WebGPU, M3 Pro | 11 ms | 8 ms |
60 images/s restent obligatoires dans les deux, WebGPU et WebGL 2. Premier chargement 30 Mo, total 100 Mo. Mesure : `node tools/measure.ts high webgpu 1920 1080`.
Parts en Élevé : joueurs 4 x 60k ; public et roi 700k ; terrain et temples 700k ; végétation 1 M ; reste pour les effets.
Fichiers : joueurs 5 Mo chacun au plus ; public et roi 10 Mo ; architecture et accessoires 28 Mo ; végétation 12 Mo.

## Lots et fichiers réservés
| Lot | Fichiers |
|---|---|
| Personnages | `assets/models/chars/{player_*,rival_*,king}`, `blender/scripts/chr_*` sauf PNJ, `blender/characters/`, `render/{characters,skin}.ts`, `docs/personnages/` |
| PNJ | `assets/models/chars/crowd*.glb`, `blender/scripts/chr_{crowd,people,npc*}.py`, `render/{crowd,audience,npc}.ts`, `tests/npc*` |
| Architecture | `assets/models/env/{court,buildings,macaw_head,city,props}.glb`, `blender/scripts/env_*`, `blender/environment/`, `render/{scenery,fx-geometry,fx-sight,surfaces}.ts` |
| Végétation | `assets/models/env/plants*.glb`, `blender/scripts/veg_*`, `blender/vegetation/`, `render/{landscape,foliage,fx-life,wind}.ts` |
| Rendu | `render/{stage,post,sky,fx-fire}.ts`, `tools/measure.ts` |
| Animation | `render/{rig,animate,gait,actors,effects,performance,poses-dev,cloth}.ts` |
| Cinématiques | `packages/client/src/cine/`, `app/`, `main.ts`, `render/follow-camera.ts` |
| Interface et son | `ui/`, `solo/`, `audio/`, `index.html`, `tests/ui-*`, `tests/e2e-ui.ts` |
Un changement hors de son lot se demande dans le rapport final. `game-core` et `server` ne changent pas.

## Raccords
- **Jouer un geste :** `Actors.perform(joueur, clip, options)` et `Actors.release(joueur)`, noms dans `ClipName` (`app/contracts.ts`). Animation réalise, Cinématiques appelle.
- **Bandes, titres, sous-titres :** `Ui.cine(vue)`, `null` pour finir. Interface réalise, Cinématiques appelle.
- **Mise au point et étalonnage :** `Stage.look({ focus, blur, exposure, fade })`, valeurs absentes = normales. Rendu réalise, Cinématiques et App appellent.
- Tant que l'autre moitié n'existe pas, chacun appelle avec `?.` et teste avec un remplaçant.
- Noms de nœuds, d'os et de matériaux existants conservés ; ajouts libres.

## Machine
Mac M3 Pro, 18 Go. Trois lots utilisent Blender : un seul processus Blender par lot à la fois, un seul navigateur par lot. Disque : 15 Go libres, supprimer ses fichiers provisoires. Vite tourne sur http://localhost:5180, ne pas le relancer.

## Avis de Camilo sur les cinématiques (23 décembre 2026)

- À garder : la cinématique d'ouverture explique les règles du jeu.
- À améliorer partout : plus de vie dans chaque plan, plans variés et bien mélangés, cadrages soignés.
- Contrôle de chaque plan : sujet lisible, visage dégagé, rien de coupé, au moins deux mouvements, aucun plan semblable au précédent.

## Retours de Camilo, 23 décembre 2026
- **Écran d'accueil :** nouvelle police pour le titre, balle posée dans les mains sans les traverser, vrai décor vivant derrière, image de chargement soignée.
- **Joueurs, roi et rivaux :** cheveux plus profonds, peau plus réaliste, meilleur rig (épaule quand il demande la balle). Le public, petit à l'image, passe après.
- **Caméra de jeu :** plus proche et plus immersive. Le joueur reste toujours dans l'image.
- **Endroits inaccessibles :** on n'y travaille plus, sauf s'ils se voient depuis le terrain ou dans une cinématique. Priorité au match.
- **iPhone :** donner l'adresse locale seulement quand le jeu est terminé et testé.
