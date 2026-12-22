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

## API de `game-core` (prévue, étape 1)
```ts
createMatch(config: MatchConfig, seed: number): Match
match.step(inputs: readonly PlayerInput[]): void   // avance de 1/60 s
match.state: Readonly<MatchState>                  // lu par le rendu
match.events: readonly MatchEvent[]                // frappe, rebond, faute, point
match.snapshot() / match.restore(snapshot)         // réseau et tests
```
`PlayerInput` est celui de la section 12 du prompt.

## Frappe
1. L'appui est daté par le tick. L'écart avec le moment idéal donne parfait (±50 ms), bon (±110 ms) ou raté.
2. Placement, moment et orientation des hanches donnent une vitesse cible et une erreur.
3. Impulsion = masse × (vitesse cible − vitesse actuelle). La collision du corps n'intervient pas.
4. À 60 Hz un tick vaut 16,7 ms : la fenêtre parfaite fait 6 ticks.

En ligne, le serveur juge la frappe au tick déclaré par le client, dans une limite bornée. Sinon 100 ms de latence mangeraient toute la fenêtre parfaite.

## Physique
- Rapier. Commencer avec `@dimforge/rapier3d-compat` ; variante `@dimforge/rapier3d-deterministic-compat` disponible (même version 0.21.0) si les tests navigateur/serveur divergent.
- Le réseau ne repose pas sur le déterminisme : le serveur fait foi et corrige.
- Fixer explicitement la règle de combinaison de restitution et de friction : sinon la valeur réelle n'est pas 0,72.

## Rendu
- `WebGPURenderer` et TSL, bascule WebGL 2. Plan B : `WebGLRenderer`.
- Point de contrôle à l'étape 1 : mesurer les deux modes. Des utilisateurs signalent des lenteurs de `WebGPURenderer` avec des milliers d'objets séparés ; instances et lots sont donc obligatoires.

## Réseau
- Étape 2 : deux onglets sur la même machine, WebSocket simple, sans salon.
- Étape 7 : comparaison Colyseus / WebSocket, puis salons, reconnexion, compensation de latence.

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

Rien n'est encore installé. Les versions seront figées par `package-lock.json` à l'étape 1.
