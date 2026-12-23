# Décisions

Une décision = un choix, une raison, et quand le revoir.

## Prises à l'étape 0 (22/12/2026)

| N° | Choix | Raison | À revoir |
|---|---|---|---|
| D-01 | Node 24 LTS (`.nvmrc`) | La machine a Node 25.2.1 et 20.11.1. Vitest 5.1.2 accepte 22, 24 et 26+, pas 25. Vite 8 refuse 20.11 | |
| D-02 | Images et PDF de `references/` hors de Git, seul `SOURCES.md` est suivi | Droits de tiers : ne pas les redistribuer si le dépôt est publié | |
| D-03 | Commits au nom de CamiloBrvo uniquement, poussés au fil du travail, format `type(portée): sujet` | Règle déjà donnée pour Sylvaile, étendue ici | Si tu préfères autrement |
| D-04 | Scripts Python Blender sans interface, sans connecteur pour l'instant | Testé et fonctionnel. Aucun modèle avant l'étape 4 | Avant l'étape 4 |
| D-05 | `rapier3d-compat`, variante déterministe en réserve | Même version, changement possible en une ligne | Étape 2 |
| D-06 | Colyseus ou WebSocket : comparaison à l'étape 7. WebSocket simple pour les deux onglets de l'étape 2 | Un salon n'est pas nécessaire en local | Étape 7 |
| D-07 | Ligne de fond à 20 m, zone valide sous 3 m | Le prompt ne la définit pas | Étape 1 |
| D-08 | Vitesse d'échange visée : partir de 10 à 14 m/s au lieu de 8 à 12 | Hypothèse d'essai, la cible du prompt reste 8 à 12. Portée maximale en l'air, frappe à 0,9 m, sans amortissement : 7,4 m à 8 m/s, 11 m à 10 m/s, 15,5 m à 12 m/s, 27 m à 16 m/s. À 8 m/s, un renvoi direct depuis le fond du camp ne passe pas le milieu sans rebond ni relais | Étape 1, au ressenti |
| D-09 | Un bot simple dès l'étape 1 | On ne juge pas l'envie de rejouer sans adversaire | |
| D-10 | Extrémité nord en gradins, sud ouvert | Photos et FLAAR 2023, voir HISTOIRE | Avec les plans |
| D-12 | Mode Traditionnel décrit dans `rules.json` mais désactivé | Le prompt veut toutes les valeurs dans ce fichier et le mode après la version 1 | Après la version 1 |
| D-11 | Précisions de règles dans `REGLES.md` | Cas non traités par le prompt | Étapes 1 et 2 |
| D-13 | Jeu personnel, jamais vendu (réponse de Camilo, 22/12/2026) | Les ressources non commerciales deviennent utilisables, avec crédit | Si le jeu est partagé ou vendu |
| D-14 | Étapes 1 à 8 enchaînées sans validation intermédiaire | Demande de Camilo, 22/12/2026. Remplace l'arrêt après chaque étape. Toujours pas de déploiement ni de service payant | |
| D-15 | Dépôt public github.com/CamiloBrvo/Pitz | Demande de Camilo. `references/` reste hors du dépôt | |
| D-16 | Les joueurs restent dans leur moitié du terrain | Le prompt ne le précise pas ; cela évite les collisions entre équipes et clarifie les rôles |  |
| D-17 | Textures en WebP et non en KTX2 | L'outil `toktx` est absent de la machine. Conséquence : plus de mémoire graphique ; à revoir si un téléphone manque de mémoire |  |
| D-18 | Jeu en ligne avec `ws`, sans Colyseus | `game-core` fournit déjà images, retour en arrière et aléatoire à graine ; dépendance bien plus légère |  |
| D-19 | Vallée, forêt et terrain de village créés en code | Rien à télécharger, densité réglable par qualité. Formes ROUGE |  |
| D-20 | Animations calculées en code sur un squelette commun | Contact toujours à la même image, un seul jeu de postures pour tous les corps. Moins riche qu'une capture de mouvement |  |
| D-21 | Soleil d'aube placé au nord-nord-est | ROUGE : lumière rasante dans l'allée, choisie pour l'image et non d'après l'astronomie |  |
| D-22 | Deux amis peuvent choisir le même camp en salon privé | Sans cela, ils étaient toujours adversaires |  |
| D-23 | PC seulement ; le mobile est retiré du programme jusqu'à nouvel ordre | Demande de Camilo : voir ce que donne le jeu sur ordinateur et l'améliorer avant d'adapter au téléphone |  |
| D-24 | Budgets PC relevés : 3 M triangles et 400 appels en Élevé, 30 Mo au premier chargement ; 60 images/s inchangées | Demande de Camilo : qualité de Sylvaile. Une image ne coûte que 4,5 ms sur 16,7, la marge existe |  |
| D-25 | Priorité aux personnages, aux PNJ, au vent et à une image nette en 4K ; code tactile et mobile retiré | Demande de Camilo ; le mobile reviendra plus tard dans des commits à part |  |
| D-26 | Pas de faute de main ni d'avant-bras ; le jeu et ses textes n'annoncent que le pied et la tête | Le prompt (§2) la demande, mais la simulation n'a pas de bras : elle déduit la partie touchée de la hauteur de la balle, et `partAt` ne renvoie jamais la main. Mieux vaut une règle annoncée et tenue qu'une règle jamais sifflée. `hand` et `forearm` restent dans `rules.json`, sans effet | Si les bras entrent dans la simulation |
| D-27 | Ni vidéo de démonstration ni adresse pour iPhone | Demande de Camilo. L'outil de tournage reste dans `tools/`, sans être utilisé |  |
| D-28 | Essai d'un héros très détaillé, réservé à l'accueil en qualité Élevée ; aucun modèle téléchargé, 15 Mo au plus, compté à part du premier chargement | Demande de Camilo, qui a refusé le téléchargement d'une base de visage. Les autres personnages suivront seulement s'il le décide |  |
| D-29 | Accueil cadré à la taille du héros | Choix de Camilo après comparaison : le détail du visage et de la parure se voit |  |
| D-30 | Trois frappes (tendue, haute, amortie) et bonus sur une passe propre | Demande de Camilo : adapter un peu pour le plaisir de jeu, l'histoire restant prioritaire pour les règles |  |
| D-31 | Coude et épaule permis sur balle haute : 14 % moins forts, moins précis, sans point sur un ara | Demande de Camilo. Plausible, pas attesté comme frappe : voir HISTOIRE. La main et l'avant-bras ne frappent pas et ne sont pas sifflés : voir D-26 |  |
| D-32 | Le partenaire de l'humain lui laisse les balles partagées et lui passe la balle | Un joueur attendait plus de 8 s entre deux frappes |  |

## Contradictions et risques du prompt

| Sujet | Problème | Traitement |
|---|---|---|
| Taper au fond | Une frappe parfaite peut atteindre la ligne de fond en l'air et rapporter un point facile | Paramètre prévu, test à l'étape 1 |
| Ara | Depuis 9 m il faut 11 m/s, depuis 14 m 13 m/s. C'est atteignable ; la cible de 5 à 10 % dépendra de la précision | Simulations de l'étape 2 |
| 1 contre 1 | « 3 touches » et « jamais deux fois de suite » s'excluent | Une touche en duel |
| Fenêtre de ±50 ms et 100 ms de latence | Impossible sans compensation | Jugement au tick du client, borné |
| Budget mobile | 4 joueurs à 25 000 triangles prennent 100 000 des 350 000 | Niveaux de détail pour les joueurs aussi |
| `WebGPURenderer` | Lenteurs signalées avec beaucoup d'objets séparés | Mesure à l'étape 1, plan B prévu |
| Dimensions du terrain | Aucune source ouverte ne les donne | ROUGE, architecture paramétrique |
| Visages et animations de hanche | Poste le plus difficile ; le résultat fait par scripts risque d'être moyen | Essai d'un seul joueur au début de l'étape 4 |
| Scans 3D | Non commerciaux | Réglé : usage personnel (D-13) |
| Disque | 8,8 Go libres, plein à 98 % | Libérer de la place avant l'étape 4 |

## Questions ouvertes
1. Peux-tu obtenir les plans de Hohmann et Vogrin, ou de Strömsvik ? Utile avant l'étape 4.
