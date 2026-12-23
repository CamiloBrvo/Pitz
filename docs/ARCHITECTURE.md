# Architecture

## Principe
`game-core` contient toute la vérité du match. Le client l'affiche, le serveur l'arbitre, les tests le font tourner sans écran.

```
clavier / manette / tactile ─┐
bot ─────────────────────────┼─> PlayerInput ─> game-core (60 Hz) ─> état + événements ─> rendu, son, interface
joueur distant ──────────────┘
```

| Paquet | Contenu | Interdit |
|---|---|---|
| `game-core` | règles, physique Rapier, frappe, bots | Three.js, DOM, horloge réelle, `Math.random()` |
| `client` | rendu, caméra, contrôles, interface, son, prédiction | décider d'un point |
| `server` | salons, arbitrage, validation des entrées | logique de jeu propre |

## API de `game-core`
```ts
createMatch(config: MatchConfig, seed: number): Match
match.step(inputs: readonly PlayerInput[]): void   // avance de 1/60 s
match.state: Readonly<MatchState>                  // lu par le rendu
match.events: readonly MatchEvent[]                // frappe, rebond, faute, point
match.snapshot() / match.restore(snapshot)         // réseau et tests
```
`state` contient toute la vérité : restaurer un instantané puis rejouer les mêmes commandes redonne les mêmes pas au bit près, contacts compris. Rapier repart donc de `state` à chaque pas (`physics.ts`) ; rien ne doit dépendre du passé du monde. Un champ ajouté à `MatchState` doit l'être aussi dans `protocol.ts` : un test échoue sinon.
Les commandes non finies ou absentes valent neutre.

`PlayerInput` est celui de la section 12 du prompt, plus `shot: 'flat' | 'high' | 'soft'` (`types.ts`).

## Frappe
1. L'appui est daté par le tick. L'écart avec le moment idéal donne parfait (±50 ms), bon (±110 ms) ou raté.
2. Placement, moment et orientation des hanches donnent une vitesse cible et une erreur.
3. La balle prend la vitesse cible, ce qui équivaut à l'impulsion masse × (vitesse cible − vitesse actuelle). La collision du corps n'intervient pas.
4. À 60 Hz un tick vaut 16,7 ms : la fenêtre parfaite fait 6 ticks.
5. La vitesse et la hauteur de départ viennent de `shots` dans `players.json`, lus par `shotLaunch` pour les joueurs comme pour les bots.
6. La hauteur de la balle choisit la partie du corps. Coude et épaule (`upper`) sont moins forts et mettent `direct` à faux : pas de point sur un ara.
7. `MatchState.setUp` retient une passe propre ; la frappe suivante d'un partenaire en profite.

En ligne, le serveur juge la frappe au tick déclaré par le client, dans une limite bornée. Sinon 100 ms de latence mangeraient toute la fenêtre parfaite.

## Physique
- Rapier. Commencer avec `@dimforge/rapier3d-compat` ; variante `@dimforge/rapier3d-deterministic-compat` disponible (même version 0.21.0) si les tests navigateur/serveur divergent.
- Le réseau ne repose pas sur le déterminisme : le serveur fait foi et corrige.
- Fixer explicitement la règle de combinaison de restitution et de friction : sinon la valeur réelle n'est pas 0,72.

## Rendu
- `WebGPURenderer` et TSL, bascule WebGL 2. Plan B : `WebGLRenderer`.
- Point de contrôle à l'étape 1 : mesurer les deux modes. Des utilisateurs signalent des lenteurs de `WebGPURenderer` avec des milliers d'objets séparés ; instances et lots sont donc obligatoires.

## Cinématiques (`packages/client/src/cine/`)
- `Director` joue une `Scene` : des plans (`Shot`), chacun une fonction qui remplit une `View` (caméra, point visé, focale, mise au point), et des repères datés (`Cue`) pour gestes, sons et textes. Rien n'est alloué par image. Une scène `hold` garde son dernier plan (menu, écran de fin).
- `Cinema` choisit la scène selon les réglages et rend la main. Il ne modifie jamais la partie : entrée et fin utilisent des **doublures** (`Puppets`), un `Match` jamais simulé que `Actors` affiche à la place du vrai. En local l'entrée retient la partie (`Cinema.holds`) ; en ligne il n'y a pas d'entrée et aucun ralenti.
- Avant une scène, `App` attend les corps des joueurs et prépare les programmes graphiques sous l'écran de chargement (`stage.warm`) ; l'ouverture attend aussi le lointain et le public (`gather`). En ligne, aucune attente.
- À chaque coupe franche, `Actors.settle()` rend pagnes et cheveux à leur équilibre. Quand un ara est touché, l'approche de la balle est rejouée depuis 48 positions gardées en mémoire ; effets et sons attendent l'image du choc (`onImpact`).
- L'ouverture montre les règles par de vrais échanges : `plays.ts` écrit places, balle et frappes, `Conductor` les fait jouer par un `Match` à part, au pas de 1/60 s. `Puppets.rate` ralentit l'image sans changer le résultat. Changer la physique ou `rules.json` impose de revoir ces cinq échanges.
- Menu et ouverture demandent la lumière `rise` ; `App.start` remet celle du match. Avant chaque image, `crowd.see(camera)` trie le public avec la caméra du moment : sans cela, les gradins sont vides une image à chaque coupe.
- Cadrage : à l'aube et au crépuscule le soleil est au nord. Les plans posés regardent donc le nord (caméra au sud, `yaw: SOUTH`) : contre-jour, contour lumineux, gradins et montagnes en profondeur. `Set.facing` donne l'exposition de ces plans selon l'heure.
- Accueil (`menu.ts`) : joueur de trois quarts à droite, balle au premier plan, partenaire et rival au second, public au fond ; la gauche reste sombre pour le texte. Mise au point entre la balle et le visage. `torch.ts` pose une vraie torche et ses trois lumières (contour, joue, visage) ; `Cinema.leave` les éteint.
- Tant que les doublures sont là, écran de fin compris, `Cinema.holds` arrête la partie : elle ramènerait sinon les corps à ses propres places. En ligne, la partie continue d'écouter le serveur sans toucher aux corps ; la fin tient en un plan puis le plan tenu, et l'écran de fin s'affiche par-dessus après 0,9 s, donc revanche et sortie n'attendent pas. À chaque coupe, `Puppets` oublie le point joué dans la scène, sans quoi les joueurs quittent le cadre pour la remise en jeu.
- `moves.ts` : `rail`, `around` (cadre un sujet vivant à une place donnée de l'image), `pair`. À l'aube le soleil vient du nord : un visage tourné vers le nord est éclairé.
- `FollowCamera` suit la course (pas le bassin) par des ressorts à amortissement critique, avec une légère avance ; la souris agit à l'image suivante. `push` donne du poids à une frappe, `shake` est réservé à l'ara.
- `FollowCamera.blend` et `arrive` raccordent les plans au jeu. Au-delà de 9 m, la coupe est franche.
- Réglage `cinematics` : `full`, `short`, `off`. Mouvements réduits : plans fixes, entrées brèves.
- Accueil : en qualité Élevée et Moyenne, `hero_hd.glb` remplace `player_a` pour le seul héros de l'affiche s'il existe. Il arrive sous l'image de chargement et sa mémoire est rendue au départ d'un match. Le plan le cadre à la taille ; sans lui (qualité Basse), il reste large ; `assets/ui/accueil.webp` reprend ce premier cadre.
- Adresse : `?cine=0` coupe tout, `?cine=full` force tout, `?cine=menu|opening|entrance|short|point|matchpoint|macaw|victory|defeat` montre une scène, avec `&amb=noon`, `&venue=village`, `&mode=duel`, `&rival=`. `?auto` coupe les scènes, sauf avec `cine=full`.

## Réseau
- WebSocket simple (`ws`), sans Colyseus (D-18). `Hub` gère les salons sans connaître ni sockets ni horloge, `Arbiter` le match, `protocol.ts` les messages.
- Le client simule en avance. Une commande en retard de 250 ms au plus est rejugée à son propre pas : le serveur revient à l'état d'alors et rejoue. Un point n'est annoncé qu'une fois définitif.
- Coupure : un bot joue, la place attend 30 s. `start.game` numérote les parties, pour distinguer une reprise d'une revanche ; la fin d'une partie est renvoyée à celui qui l'a manquée.
- Changer le format d'une image ou d'un message impose d'augmenter `PROTOCOL`.

## Versions relevées sur npm le 22/12/2026

| Paquet | Version | Licence |
|---|---|---|
| three | 0.188.0 | MIT |
| @dimforge/rapier3d-compat | 0.21.0 | Apache-2.0 |
| vite | 8.4.5 | MIT |
| typescript | 7.1.2 | Apache-2.0 |
| vitest | 5.1.2 | MIT |
| @playwright/test | 1.66.1 | Apache-2.0 |
| ws | 8.23.4 | MIT |
| @gltf-transform/cli | 4.5.1 | MIT |

Versions figées par `package-lock.json`.

## Bande-annonce

`tools/trailer.ts` filme le vrai jeu image par image, à pas fixe : l'horloge de la page (images, minuteries, animations, hasard) n'avance que sur ordre. `tools/trailer-shots.ts` tient le découpage (120 battements par minute, chaque coupe sur un temps) ; `packages/client/src/cine/trailer.ts` tient les plans, la partition et le mixage, et n'entre pas dans la version construite. Les plans de jeu sont de vraies parties entre bots, retrouvées par graine (`find`), avec un score affiché harmonisé d'un extrait à l'autre. Étapes : `film`, `sound`, `cut`.
