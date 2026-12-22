# Pitz

Jeu de balle maya (Three.js + Rapier + Blender). `docs/PROMPT.md` fait autorité ; `docs/DECISIONS.md` le précise. Réponds en français.

## Règles de travail
- Étapes dans l’ordre (`docs/TACHES.md`). Fin d’étape : lancer, tester, regarder des captures.
- Ne jamais dire qu'une chose marche sans l'avoir exécutée.
- La sensation de frappe passe avant le décor.
- Étapes enchaînées sans validation (D-14). Pousser sur `origin` au fil du travail. Rien n’est déployé ou payé sans accord.

## Code
- `packages/game-core` ne dépend ni de Three.js ni du DOM. Il tourne dans le navigateur, sur le serveur et dans les tests.
- Aucune valeur de règle en dur : tout vient de `packages/game-core/config/rules.json`.
- Humain, bot et joueur distant passent par la même interface `PlayerInput`.
- Pas fixe de 1/60 s. Aucune allocation dans la boucle de jeu. Aléatoire à graine dans `game-core`, jamais `Math.random()`.
- TypeScript strict. Node 24 (`nvm use`).

## Histoire
- Marquer VERT (Copán), JAUNE (autre cité maya, 600-800) ou ROUGE (hypothèse). Source introuvable : écrire `SOURCE MANQUANTE`.
- Interdits : anneaux de pierre, Rosalila visible, Autel Q, ruines, métal, roues, faux glyphes, faux maya, « pok-ta-pok ».
- Fiche `docs/personnages/<nom>.md` validée avant toute modélisation.
- `references/` sert à observer. Rien n'en sort vers `assets/` sans licence compatible, notée dans `docs/CREDITS.md`.

## Blender
- Binaire : `/Applications/Blender.app/Contents/MacOS/Blender --background --python script.py`
- 1 unité = 1 m, export glTF Y vers le haut. Préfixes `BLD_ PRP_ CHR_ COL_ HYP_`, suffixes `_LOD0..2`.
- Un seul agent pilote Blender à la fois.
