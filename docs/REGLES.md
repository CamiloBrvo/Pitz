# Règles du jeu

Les règles mayas exactes sont inconnues. L'ensemble est **ROUGE** : inspiré de l'*ulama* de hanche encore joué au Mexique, des sources mésoaméricaines et de choix de jeu. Le menu « Histoire » le dira au joueur.

Les valeurs sont dans [`rules.json`](../packages/game-core/config/rules.json). Ce document explique, le fichier décide.

## Déroulement
1. L'équipe qui vient de perdre le point sert. Premier service : tirage au sort.
2. Le serveur lance la balle à la main, puis la frappe à la hanche. Ce lancer ne compte pas comme une touche. La frappe de service compte comme la première touche. Lancer et frapper demandent deux appuis : celui du lancer doit être relâché avant d'armer la frappe. Tant que la balle n'est pas frappée, seul le serveur peut la toucher, et la balle qui monte devant lui ne compte pas comme un contact.
3. L'équipe a 3 touches au plus pour renvoyer. Un joueur ne touche pas deux fois de suite.
4. La balle peut rebondir une fois au sol dans le camp de l'équipe. Pentes, murs et têtes d'ara ne comptent pas comme le sol.

## Points

| Événement | Points |
|---|---|
| Deuxième rebond dans le camp adverse | 1 |
| Balle qui atteint la ligne de fond adverse dans la zone valide | 1 |
| Faute, 4e touche ou balle hors du terrain, côté adverse | 1 |
| Ara du côté adverse ou central touché directement après une frappe de hanche | 2, fin de l'échange |

## Précisions ajoutées (le prompt ne tranche pas)

| Question | Choix | À revoir |
|---|---|---|
| Où est la ligne de fond ? | Au bord extérieur de la zone de fond, à 20 m du centre | Étape 1 |
| Qu'est-ce que la « zone valide » ? | Toute la largeur de la zone de fond, sous 3 m de haut. Au-dessus : balle hors du terrain, point pour l'adversaire | Étape 1 |
| Le compteur de rebonds repart-il à chaque touche ? | Non : un seul rebond par possession. Il repart quand la balle change de camp | Étape 1 |
| Cuisse, torse ou bras : est-ce une touche ? | Oui. Si le même joueur frappe à la hanche dans les 250 ms, c'est une seule touche | Étape 2 |
| Combien de touches en 1 contre 1 ? | Une seule, car un joueur ne touche pas deux fois de suite | Étape 1 |
| Ara de son propre côté ? | Rien, le jeu continue | Étape 2 |
| « Directement » pour un ara ? | Aucun contact entre la hanche et l'ara, ni sol, ni pente, ni joueur | Étape 2 |
| Un ara à 7 points ? | Le match est gagné, score affiché 9 | |
| Balle immobile ou coincée 3 s ? | Point rejoué, même serveur | |
| Pied ou tête ? | Faute, jugée à la hauteur de la balle au contact du corps : au ras du sol, le pied ; au-dessus de l'épaule, la tête | |
| Main ou avant-bras ? | Pas de faute : le jeu ne distingue pas les bras du torse. Le prompt la demandait, voir D-26 | Si les bras entrent un jour dans la simulation |
| Coude ou épaule ? | Frappes de secours, sur une balle entre 1,2 et 1,6 m : 14 % moins fortes, moins précises, sans point sur un ara. ROUGE, voir D-31 | |
| Balle au-dessus de 1,6 m ? | Frappe de hanche sautée, jusqu'à 2,05 m. Elle peut marquer sur un ara | |
| Quelles frappes ? | Tendue pour attaquer, haute pour passer ou se replacer, amortie pour surprendre. Seule la tendue vise un ara. Au service, l'amortie devient une tendue. ROUGE, voir D-30 | |
| Une passe propre ? | La frappe suivante du partenaire est plus précise et, tendue, plus rapide. ROUGE, voir D-30 | |
| Genou, tibia, fesses, dos, épaule touchés sans frapper ? | Tolérés : le prompt ne les classe pas, et la frappe basse et le plongeon les exposent | Étape 2 |
| Balle reprise au-dessus de la ligne médiane, dans l'autre camp (60 cm au plus) ? | Nouvelle possession : touches et rebonds repartent | |
| Le corps en 1 contre 1 ? | N'use pas la touche unique, mais la balle vient alors de ce joueur : si elle sort, il perd le point | |
| Balle qui sort par le côté après un rebond valable en face ? | Point pour le frappeur : le défenseur n'a pas renvoyé | |
| Balle qui roule ? | Un quart de seconde au sol vaut un nouveau rebond | |
| Deux fautes au même instant ? | La première compte, l'échange est fini | |
| Limite de temps pendant un échange ? | L'échange se termine, puis l'équipe en tête gagne ; à égalité, point en or | |
| Temps pour servir ? | 10 s, puis faute | Étape 2 |

## Risque d'équilibrage à tester dès l'étape 1
Une frappe parfaite (16 m/s) porte jusqu'à 27 m sans rebond. Depuis 5 m derrière la ligne médiane, elle peut atteindre directement la ligne de fond. Si « taper fort au fond » domine, activer `backLine.requiresBounceInOpponentHalf`.

## Fin de match
- Normal : 8 points, 15 minutes, point en or si égalité.
- Rapide : 5 points, 8 minutes.
- Traditionnel, après la version 1 : 8 points ; à partir de 3-3, toute égalité remet les deux équipes à zéro ; sans limite en solo, 30 minutes en ligne. Désactivé dans `rules.json`.
