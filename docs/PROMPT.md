# PITZ : Les Seigneurs de Copán — Prompt de développement complet

Tu es le directeur technique et l'orchestrateur de ce projet. Tu vas concevoir et développer **Pitz**, un jeu de balle maya en 3D, réaliste et immersif, avec **Blender** (modèles) et **Three.js** (jeu dans le navigateur), jouable en solo contre des bots et en ligne.

Lis tout ce document avant d'agir. Il fait autorité. Réponds-moi en français.

---

## 0. Comment travailler

1. Crée un dossier **`Pitz/`** dans le dossier courant. Tout le projet y reste. S'il existe déjà, lis son contenu et continue sans rien écraser.
2. Vérifie les outils disponibles : Node.js, npm, Git, Blender, connecteur Blender, navigateur de test. Signale ce qui manque avec la commande d'installation, puis avance sur ce qui n'en dépend pas.
3. Copie ce prompt dans `Pitz/docs/PROMPT.md`.
4. Suis les étapes de la section 15 **dans l'ordre**. À la fin de chacune, lance le jeu, teste-le, montre-moi des captures, puis **arrête-toi et attends ma validation**.
5. Ne pose une question que si la réponse change vraiment le résultat. Sinon, fais le choix le plus raisonnable et note-le dans `docs/DECISIONS.md`.
6. Ne dis jamais qu'une chose fonctionne sans l'avoir exécutée. Si un résultat est faible ou incomplet, dis-le.
7. **Priorité absolue : que la balle soit agréable à frapper.** Un match en formes grises amusant passe avant un beau décor.

### Trois niveaux de certitude historique

| Marque | Sens |
|---|---|
| **VERT** | Attesté à Copán même |
| **JAUNE** | Attesté dans une autre cité maya, vers 600-800 apr. J.-C. |
| **ROUGE** | Hypothèse ou invention pour le jeu |

Ne présente jamais du ROUGE comme un fait. N'invente jamais une source : écris `SOURCE MANQUANTE`.

---

## 1. Vision

- **Titre :** Pitz. **Sous-titre :** Les Seigneurs de Copán (EN : *Lords of Copán*).
- **Nom technique :** `pitz`.
- **Lieu et date :** cité maya de Copán (Honduras actuel), **755 apr. J.-C.**
- **Genre :** sport réaliste en 2 contre 2, avec une progression solo.
- **Ressenti :** une balle lourde, des corps qui encaissent, une foule qui gronde. Tension et adresse, sans superpouvoirs.
- **Ce que le jeu n'est pas :** un jeu d'arcade, un cartoon, un jeu gore, un décor de ruines.
- **Public visé :** adolescents et adultes, sans connaissance préalable des Mayas.

### Vocabulaire

- *Pitz* est le mot maya classique lié au jeu de balle.
- *Aj pitzal* : titre associé aux joueurs.
- N'emploie **jamais** « pok-ta-pok » dans l'univers du jeu : c'est un nom moderne.
- *Oxwitik* : nom ancien probable de Copán.

### Contexte dramatique

En 738, le grand roi Waxaklajuun Ubaah K'awiil est capturé et décapité par Quiriguá, son ancienne cité vassale. En 755, le roi **K'ahk' Yipyaj Chan K'awiil** (règne 749-763) restaure le prestige de la cité et achève le grand escalier hiéroglyphique. Le joueur grandit dans cette cité blessée qui veut retrouver sa grandeur.

---

## 2. Règles du jeu

Les règles mayas exactes sont inconnues. Celles-ci s'inspirent de l'*ulama* encore joué au Mexique, des sources mésoaméricaines et de choix de jeu (**ROUGE**). Explique-le dans le menu « Histoire ».

### Match normal

- **2 contre 2.** Mode 1 contre 1 pour l'entraînement et le prototype.
- Chaque équipe défend une moitié du terrain (nord ou sud).
- **Frappe volontaire :** à la hanche.
- **Contacts tolérés, sans frappe puissante :** cuisse, torse, haut du bras.
- **Faute :** toucher la balle avec la main, l'avant-bras, le pied ou la tête.
- **Rebond :** un seul rebond au sol autorisé dans son camp. Les pentes et les murs ne comptent pas comme le sol.
- **Touches :** 3 au maximum par équipe avant de renvoyer. Un même joueur ne touche pas deux fois de suite.
- **Service :** le serveur lance la balle et la frappe à la hanche. L'équipe qui vient de perdre le point sert.

### Points

| Événement | Résultat |
|---|---|
| Deuxième rebond dans le camp adverse | 1 point |
| Balle qui atteint la ligne de fond adverse, dans la zone valide | 1 point |
| Faute adverse, 4e touche ou balle envoyée hors du terrain | 1 point |
| Tête d'ara touchée directement par une frappe à la hanche | 2 points, fin de l'échange |

- Il y a **6 têtes d'ara**. Une équipe marque sur les 2 têtes du côté adverse et sur les 2 têtes centrales, jamais sur les 2 de son propre côté.
- Un ara doit rester un exploit : vise **5 à 10 % des points**, puis règle la difficulté en test.

### Fin de match

- Première équipe à **8 points**.
- Limite : 15 minutes. L'équipe en tête gagne.
- Égalité à la limite : **point en or**.
- Partie rapide : 5 points, 8 minutes.

### Mode Traditionnel (après la version 1)

- 8 points. À partir de 3-3, toute égalité remet les deux équipes à zéro.
- Sans limite en solo, 30 minutes en ligne.

Toutes ces valeurs vivent dans `packages/game-core/config/rules.json`. **Aucune valeur de règle en dur dans le code.**

---

## 3. Contrôles et caméra

| Action | Clavier et souris | Manette | Tactile |
|---|---|---|---|
| Se déplacer | ZQSD / WASD (touches physiques) | Stick gauche | Joystick virtuel à gauche |
| Viser | Souris | Stick droit | Glisser à droite |
| Frapper | Clic gauche (maintenir pour charger) | Gâchette droite | Gros bouton |
| Plonger | Espace | A / Croix | Bouton secondaire |
| Sprinter | Maj | Stick gauche enfoncé | Joystick poussé à fond |
| Appeler le coéquipier | E | X / Carré | Petit bouton |
| Pause | Échap | Start | Icône |

- Touches reconfigurables. Détecte la disposition AZERTY grâce à `KeyboardEvent.code`.
- **Caméra à l'épaule**, basse et proche. Elle suit le joueur, anticipe la balle, ne traverse jamais les pentes et recule légèrement quand la balle monte.
- Option « caméra large » pour le confort et l'accessibilité.
- La balle doit **toujours** être lisible : ombre au sol, léger contour optionnel, marqueur de point de chute réglable (complet dans le tutoriel, discret ensuite, désactivable).

### La frappe, cœur du jeu

- **Trois facteurs :** placement, moment, orientation des hanches.
- Fenêtres de départ, à régler : parfait ±50 ms, bon ±110 ms, raté au-delà.
- Une frappe parfaite donne vitesse et précision. Une mauvaise donne une balle molle ou déviée.
- Aide au placement : le personnage corrige de 0,4 m au maximum. Réglable et désactivable.
- **Retour sensoriel :** son sourd et grave, poussière, secousse de caméra très légère, vibration de manette, ralenti de 60 ms sur les frappes parfaites. En ligne, le ralenti est uniquement visuel.
- **Endurance :** sprint, plongeon et chocs la consomment. La fatigue ralentit et élargit l'erreur, sans jamais bloquer le joueur.

---

## 4. Physique

- Moteur **Rapier** (`@dimforge/rapier3d-compat`), pas fixe de 1/60 s, interpolation à l'affichage.
- Unités : mètres, kilogrammes, secondes. Gravité 9,81.
- **Balle :** diamètre 0,20 m, masse 3,5 kg, détection continue des collisions activée.
- Valeurs de départ : restitution 0,72 sur le stuc, friction 0,55, amortissement linéaire 0,05.
- Vitesses visées : échange 8 à 12 m/s, frappe parfaite jusqu'à 16 m/s.
- Colliders simples (boîtes, plans inclinés, capsules), jamais les maillages visibles.
- La frappe calcule une vitesse cible puis applique une impulsion. Ne compte pas sur la collision brute du corps : elle serait imprévisible.
- Toute la simulation vit dans `game-core`, **sans aucune dépendance à Three.js**, pour tourner à l'identique dans le navigateur, sur le serveur et dans les tests.

---

## 5. Le terrain de Copán (Jeu de balle A-III)

![Terrain de balle de Copán](https://www.worldhistory.org/uploads/images/1430.jpg)

*Photo : Adalberto Hernandez Vega, CC BY. Page : https://www.worldhistory.org/image/1430/ball-court-copan/*

### Attesté (VERT)

- Inauguré en **janvier 738**, sous Waxaklajuun Ubaah K'awiil.
- Orientation **nord-sud**.
- Plan en **I** : allée étroite et zones de fond plus larges, avec des marches autour.
- Deux banquettes **inclinées**, est et ouest.
- **6 têtes d'ara** en haut des pentes : une au centre et une à chaque extrémité, de chaque côté.
- Une surface surélevée portant une **inscription hiéroglyphique** traverse les banquettes.
- Deux bâtiments à plusieurs portes surplombent le terrain, avec des voûtes à encorbellement.
- **16 grands aras en mosaïque de pierre** sur les façades : par bâtiment, 4 aux angles et 4 sur les piliers entre les portes.
- Détails des aras : bec ouvert, collier de perles, serres, ailes à têtes de serpent, longue queue. Motifs de maïs répétés 32 fois, volutes végétales sur les gargouilles.
- **AUCUN anneau de pierre.**

### Dimensions de travail (à corriger sur les plans, ROUGE tant que non vérifié)

| Élément | Valeur |
|---|---|
| Allée centrale | 28 × 7 m |
| Zones de fond | 14 × 6 m environ, au nord et au sud |
| Bordure basse de la banquette | 0,5 m de haut |
| Pente | 5,5 m de profondeur, monte à environ 3,5 m |
| Têtes d'ara | 0,8 m de haut, en saillie |
| Bâtiments est et ouest | 26 × 7 m, environ 6 m de haut au-dessus de la plateforme |

### Surfaces

- Tuf volcanique local, gris-vert, recouvert de stuc.
- Stuc rouge dominant, avec crème, ocre, noir et bleu-vert. La polychromie est attestée dans la cité, mais la répartition exacte ici est **ROUGE**.
- Sol crème, poli au centre, traces de balle, poussière, petites réparations visibles.

---

## 6. La cité

![Plan de Copán](https://www.worldhistory.org/uploads/images/3513.jpg)

*Plan : Arjuno3, CC BY-SA. Page : https://www.worldhistory.org/image/3513/copan-site-plan/ — il peut montrer des bâtiments postérieurs à 755 : filtre avec le tableau ci-dessous.*

### Disposition, du nord au sud

1. **Grande Place :** vaste sol en stuc, stèles et autels, gradins.
2. **Terrain de balle A-III.**
3. **Cour de l'escalier hiéroglyphique**, au sud-est du terrain. Structure 26 : plus de 60 marches couvertes de glyphes, souverains assis au milieu.
4. **Acropole :** plateforme massive de plus de 30 m, cour Ouest et cour Est.
5. **Cour Est :** Temple 22 (masques empilés aux angles, porte intérieure sculptée) et maison du conseil 22A (motifs de nattes tressées).
6. **Las Sepulturas**, au nord-est : maisons nobles autour de cours, reliées par une chaussée en stuc.
7. **El Bosque**, au sud-ouest : habitat dense.
8. **Vallée :** environ 600 m d'altitude, rivière, champs de maïs, collines de pins et de feuillus.

L'érosion de l'acropole par la rivière est postérieure : en 755, son flanc est intact.

### Ce qui existe en 755

| Élément | Date | Dans le jeu ? |
|---|---|---|
| Temple 22 | 715 | Oui |
| Stèles de la Grande Place (A, B, C, D, F, H, 4) | avant 738 | Oui, liste à vérifier |
| Terrain A-III | 738 | Oui |
| Maison du conseil 22A | 746 | Oui |
| Escalier hiéroglyphique, dernière phase | 755 | Oui, tout neuf, échafaudages en cours de retrait |
| Stèle M | 756 | Non terminée : bloc en cours de sculpture |
| Stèle N | 761 | Non |
| Temple 11, version finale | vers 773 | Non : version antérieure, simple |
| Autel Q et Temple 16 final | vers 776 | Non : version antérieure |
| Maison du Scribe (9N-82) | vers 780 | Non |
| Rosalila | VIe siècle | **Enfoui, donc invisible** |

Rosalila sert uniquement de **référence de couleur** :

![Réplique de Rosalila](https://www.worldhistory.org/uploads/images/4066.jpg)

*Photo : talk2winik. Page : https://www.worldhistory.org/image/4066/rosalila-temple-copan/*

### Niveaux de détail

- **Zone A, jouable :** terrain et abords immédiats, détail maximal.
- **Zone B, visible :** place, escalier, acropole. Détail moyen, silhouettes exactes.
- **Zone C, lointaine :** quartiers et collines. 10 maisons modulaires en instances, puis imposteurs.
- La vallée compte plus de 3 700 structures recensées : **ne modélise pas tout**, suggère-la.

### Vie de la cité

Maisons en torchis et toits de palme, cuisines séparées, greniers, potagers, fumée de copal, dindons, chiens, aras rouges. Une cité **habitée et entretenue**.

### Ambiances

1. **Aube :** brume basse, soleil doré rasant (ambiance principale).
2. **Midi :** ciel dur, ombres courtes.
3. **Nuit :** torches en bois, braises, ciel étoilé. Après la version 1.

---

## 7. Personnages

### Références visuelles

![Joueur sur le vase de Dallas](https://commons.wikimedia.org/wiki/Special:FilePath/Maya_Vase_Ballplayer.png)

*Vase maya, 650-800, Dallas Museum of Art. https://commons.wikimedia.org/wiki/File:Maya_Vase_Ballplayer.png*

![Musiciens de Bonampak](https://commons.wikimedia.org/wiki/Special:FilePath/Bonampak,_Temple_of_the_Murals,_musicians.jpg)

*Peintures de Bonampak, vers 790. https://commons.wikimedia.org/wiki/File:Bonampak,_Temple_of_the_Murals,_musicians.jpg*

### Traits communs

- Hommes autour de 1,60 m, femmes autour de 1,48 m (estimations). Peau brune, yeux et cheveux noirs.
- Front allongé vers l'arrière (modelage crânien) chez une partie des personnages, surtout l'élite.
- Cheveux longs attachés avec du coton, ornements d'oreilles.
- Visages variés, individualisés et dignes. Aucune caricature.

### Les six modèles de la version 1

**1. Joueur (JAUNE)**
- Corps sec, cuisses et hanches puissantes, bleus, genoux éraflés, poussière.
- Pagne en coton écru à bordure rouge.
- **Large ceinture rembourrée**, des hanches au bas des côtes : cuir, bois, fibres et coton, tenue par des cordes.
- Protection de hanches en peau de cerf.
- Genouillère d'un seul côté, bandes à l'avant-bras.
- Pieds nus ou sandales. Peinture corporelle d'équipe : rouge ou bleu maya, avec un motif différent pour les daltoniens.
- Coiffe de cerf ou à plumes **pour l'entrée seulement**, retirée pour jouer (choix ROUGE).

**2. Roi K'ahk' Yipyaj Chan K'awiil (VERT pour le portrait)**
- Références : stèles M et N.
- Haute coiffe, plumes vertes de quetzal, pectoral et bijoux de jade, peau de jaguar, sandales ornées.
- Tenue d'apparat plus légère que sur les stèles, car il est spectateur (ROUGE).

**3. Noble (JAUNE)**
- Homme : longue cape blanche fermée par trois coquilles rouges de spondyle.
- Femme : robe ou blouse ample à motifs, long collier, coiffure haute, ornements d'oreilles.

**4. Serviteur (JAUNE)**
- Pagne simple. Porte plateaux, parasols, chasse-mouches, cadeaux.

**5. Villageois (JAUNE)**
- Référence : peintures de Calakmul. Hommes et femmes, chapeaux à large bord, colliers, visages peints chez certaines femmes.
- Porteur avec bandeau frontal, vendeuse de tamales, vendeur de sel, buveur de bouillie de maïs.
- Enfants : vêtements simples, toujours couverts (ROUGE).

**6. Musicien (JAUNE)**
- Longues trompettes, tambour vertical à hauteur de poitrine, carapace de tortue, hochets.

**Plus tard :** scribe, prêtre, guerrier, captif, nain de cour (conseiller respecté, jamais comique), artisan, sculpteur de l'escalier.

### Fiche obligatoire avant modélisation

Crée `docs/personnages/<nom>.md` :

```
Nom :
Niveau de preuve : VERT / JAUNE / ROUGE
Sources : objet, musée ou site, date, lien
Visible sur la source :
Inventé pour le jeu :
Couleurs et matières :
Validé par l'Historien : oui / non
```

### Fabrication des humains

- Les visages réalistes sont le point le plus difficile. Pars d'une **base humaine libre** (par exemple MPFB / MakeHuman ou les Human Base Meshes de Blender Studio, **licences à vérifier**), puis sculpte les traits et ajoute les vêtements.
- Squelette unique pour tous. 65 os au maximum, 4 influences par sommet.
- Vêtements : os secondaires et mouvement procédural léger. Pas de simulation de tissu en temps réel.

### Animations nécessaires

Attente, course (8 directions), sprint, arrêt, pas de côté, frappe hanche droite et gauche, frappe basse un genou au sol, frappe sautée, plongeon, relevé, contact au torse, service, déséquilibre, fatigue, joie, déception, salut. Foule : 6 boucles. Musiciens : 4 boucles.

- Les frappes à la hanche sont **créées à la main** à partir de vidéos d'*ulama*. Une bibliothèque générique convient pour la course.
- L'image de contact doit tomber au même instant dans toutes les frappes.

---

## 8. Le public

Placement **ROUGE**, cohérent avec l'architecture.

- **Est et ouest, en hauteur devant les bâtiments :** nobles et invités.
- **Centre du côté est :** le roi, sous un dais en tissu, avec sa cour.
- **Nord :** le peuple, serré sur les gradins et au bord de la place.
- **Sud :** prêtres, guerriers et musiciens.
- **Interdits au public :** allée, pentes, escalier hiéroglyphique.

**Nombre :** 300 à 500 sur ordinateur, 80 à 150 sur mobile. Environ 30 personnages détaillés au premier plan, le reste en instances animées par texture, puis imposteurs.

**Réactions :** murmure de fond, montée pendant les longs échanges, silence avant une balle de match, explosion sur un ara, tambours qui accélèrent avec le score.

**Matchs de village :** 20 à 40 personnes debout autour d'un terrain en terre.

---

## 9. Les bots

Un bot **ne triche jamais** : mêmes commandes, même vitesse et mêmes règles que le joueur. Il se trompe comme un humain.

| Niveau | Réaction | Erreur de visée | Comportement |
|---|---|---|---|
| Villageois | 500 ms | 12° | Renvoie au centre |
| Guerrier | 350 ms | 7° | Utilise les pentes |
| Noble | 250 ms | 4° | Vise les espaces vides |
| Champion | 200 ms | 2° | Feinte, vise le joueur fatigué, tente l'ara |

- Architecture : perception retardée → prédiction de trajectoire bruitée → choix par score d'utilité → commandes.
- Rôles en 2 contre 2 : un joueur sur la balle, un en couverture. Ils ne courent jamais tous les deux sur la même balle.
- Le coéquipier bot privilégie la passe utile et répond à l'appel du joueur.
- En ligne, un bot remplace un joueur déconnecté.
- Difficulté adaptative **optionnelle et annoncée** au joueur.
- Teste par simulation sans affichage : 200 matchs entre chaque niveau. Un niveau supérieur doit gagner 65 à 85 % de ses matchs contre le niveau juste en dessous.

---

## 10. Le didacticiel

Lancé à la première partie, environ 5 minutes, sur un terrain de village. Un ancien champion entraîne le joueur. **Une phrase maximum à l'écran**, on apprend en jouant.

1. **Bouger :** rejoindre la balle.
2. **Frapper :** 3 renvois, d'abord ralentis à 60 %.
3. **Plonger :** sauver une balle basse.
4. **Utiliser la pente :** contourner le maître.
5. **Marquer :** atteindre le fond, puis essayer l'ara.
6. **Mini-match** en 3 points contre un Villageois.

- On peut le passer, le quitter et le rejouer. La progression est sauvegardée.
- Après 3 échecs, une aide visuelle apparaît et la fenêtre de frappe s'élargit.
- Les consignes s'adaptent au clavier, à la manette ou au tactile.
- **Test de réussite :** une personne qui n'a jamais joué termine sans aide extérieure.

---

## 11. Solo et progression

### Version 1

- **Match rapide** contre des bots.
- **Trois rivaux récurrents** qui se souviennent du résultat et changent de tactique :
  - *Le Fils du Conseil* : noble précis et arrogant.
  - *La Tisseuse* : défenseuse patiente qui use l'adversaire. Des figurines mésoaméricaines suggèrent que des femmes jouaient (JAUNE, prudence).
  - *Le Revenant de Quiriguá* : ancien captif, puissant et imprévisible.
- **Paris :** cacao, tissus, jade. Monnaie **fictive uniquement**, jamais achetable avec de l'argent réel, jamais convertible.
- **Défaite :** perte de réputation ou de biens misés. Jamais de mort systématique.

### Plus tard

Carrière complète du village au match royal, alliances entre familles, atelier de caoutchouc, météo, visite libre de Copán avec notices, Chichén Itzá (époque plus tardive, murs verticaux, anneaux), matchs classés, ralentis.

Prévois leur place dans l'architecture. **Ne les code pas maintenant.**

### Le sacrifice

Il a existé dans des contextes particuliers, probablement surtout avec des captifs. Il n'est pas prouvé que les gagnants étaient sacrifiés. Un seul moment du scénario peut l'évoquer, hors champ, sans gore.

---

## 12. Le jeu en ligne

Prévu dès le premier jour, livré à l'étape 7.

- **Même interface de commandes** pour l'humain local, le bot et le joueur distant :

```ts
interface PlayerInput {
  tick: number;
  moveX: number;   // -1 à 1
  moveZ: number;   // -1 à 1
  aimYaw: number;  // radians
  strike: boolean;
  dive: boolean;
  sprint: boolean;
  callBall: boolean;
}
```

- **Serveur autoritaire** Node.js avec `game-core`. Lui seul décide de la balle, des fautes et du score.
- Transport : Colyseus ou WebSocket simple. Compare rapidement et justifie dans `DECISIONS.md`.
- Simulation à 60 Hz, envoi de l'état à 20-30 Hz.
- Client : prédiction du joueur local, réconciliation, interpolation des autres. La balle est prédite puis corrigée en douceur.
- Tests avec 50, 100 et 150 ms de latence et 2 % de pertes. Le jeu doit rester agréable à 100 ms.
- Salon privé par code, puis partie rapide. Reconnexion pendant 30 s, bot de remplacement ensuite.
- Le serveur valide toutes les entrées et limite leur fréquence.
- Aucune donnée personnelle demandée en version 1. Pseudos filtrés. Pas de discussion libre : uniquement des messages prédéfinis.
- Le serveur public et son hébergement ont un coût. **Demande mon accord avant tout déploiement ou service payant.**

---

## 13. Technique et optimisation

### Outils

- **TypeScript strict, Vite, Three.js, Rapier, Vitest, Playwright.** Versions stables actuelles, figées dans le fichier de verrouillage.
- **Rendu :** `WebGPURenderer` avec TSL, qui bascule automatiquement sur WebGL 2. Vérifie les **deux** modes. Si une fonction essentielle est instable, passe à `WebGLRenderer` et note-le.
- Interface en HTML/CSS au-dessus du canvas.
- Pas de React ni de grosse bibliothèque sans raison mesurée.
- Consulte la documentation actuelle avant d'utiliser une fonction récente : https://threejs.org/docs/ et https://threejs.org/docs/llms.txt

### Structure

```
Pitz/
├── CLAUDE.md
├── README.md
├── docs/            PROMPT, REGLES, ARCHITECTURE, HISTOIRE, TACHES,
│                    DECISIONS, CREDITS, personnages/
├── references/      images, plans, scans + SOURCES.md
├── blender/         sources .blend, scripts Python
├── packages/
│   ├── game-core/   règles, physique, bots (sans Three.js)
│   ├── client/      rendu, contrôles, interface, son
│   └── server/      serveur en ligne
├── assets/          .glb, .ktx2, sons optimisés
├── tools/           conversion, contrôle des tailles
└── tests/
```

### Budgets

| | Ordinateur | Mobile récent |
|---|---|---|
| Images par seconde | 60 | 30 minimum, 60 visé |
| Triangles visibles | 1,5 million | 350 000 |
| Appels de dessin | 300 | 120 |
| Mémoire de textures | 512 Mo | 180 Mo |
| Premier chargement jouable | 15 Mo | 10 Mo |
| Total téléchargé | 100 Mo | 50 Mo |

Triangles par personnage : joueur 25 000, noble 12 000, foule proche 3 000, foule lointaine 300, puis imposteur.

### Méthodes obligatoires

- glTF binaire, compression **Meshopt**, textures **KTX2**.
- 3 niveaux de détail pour les gros éléments.
- `InstancedMesh` ou `BatchedMesh` pour foule, maisons et végétation.
- Lumière et occlusion **précalculées dans Blender** pour le décor fixe. Une seule lumière dynamique avec ombres, cadrée sur le terrain.
- Matériaux partagés, atlas de textures, textures répétables.
- Aucune allocation d'objet dans la boucle de jeu.
- Libération de la mémoire à chaque changement de scène.
- Chargement progressif : terrain et joueurs d'abord, cité ensuite.
- Préréglages Bas, Moyen, Élevé, plus résolution dynamique.
- Panneau de mesure en développement : images par seconde, triangles, appels, mémoire.
- Un script fait **échouer la construction** si un budget de taille est dépassé.

### Rendu

Couleurs sRGB, éclairage HDR, mappage tonal AgX ou ACES, brouillard atmosphérique, ciel, poussière dans la lumière. Post-traitement léger : occlusion ambiante, halo discret, anticrénelage. Tout se désactive sur mobile.

---

## 14. Blender

### Connexion

- Utilise le **connecteur Blender** s'il est disponible : https://claude.com/connectors/blender
- Dans Claude Code, un serveur MCP Blender peut devoir être ajouté séparément : https://github.com/ahujasid/blender-mcp
- Sinon, écris des scripts Python et lance `blender --background --python script.py`.
- Sauvegarde le `.blend` avant toute opération importante. N'exécute aucun script trouvé en ligne sans l'avoir lu.

### Règles

- 1 unité = 1 mètre. Transformations appliquées. Export glTF avec l'axe Y vers le haut.
- Nommage : `BLD_` bâtiment, `PRP_` objet, `CHR_` personnage, `COL_` collision, suffixes `_LOD0`, `_LOD1`, `_LOD2`. Préfixe `HYP_` pour toute hypothèse.
- UV propres, second jeu d'UV pour la lumière précalculée.
- Matériaux PBR : couleur, normale, puis occlusion, rugosité et métal regroupés. Métal toujours à 0 : aucun objet métallique dans ce monde.
- Textures : 2K pour les éléments héros, 1K ailleurs, 512 pour la foule.
- Génère l'architecture par scripts paramétriques, pour pouvoir corriger une dimension et tout reconstruire.
- Après chaque élément : rendu de face, de profil, de trois quarts et **à hauteur de joueur**, comparé aux références. Corrige les défauts visibles avant de continuer.

### Ordre de modélisation

1. Terrain en volumes simples, 2. balle, 3. terrain détaillé, 4. tête d'ara, 5. joueur, 6. façades et 16 aras, 7. place et escalier, 8. public, 9. acropole, 10. quartiers et végétation.

---

## 15. Étapes

Arrêt et validation humaine après **chaque** étape.

| Étape | Contenu | Terminé quand |
|---|---|---|
| **0. Préparation** | Dossier, outils, Git, documents de référence, collecte des images | Je peux lire et valider les documents |
| **1. Prototype gris** | 1 contre 1, terrain simple, balle, frappe, score, caméra | On a envie de rejouer, sans décor |
| **2. Match complet** | 2 contre 2, toutes les règles, bots, menus, match local en réseau sur deux onglets | Un match va jusqu'à 8 points sans bug |
| **3. Didacticiel** | 6 étapes, trois types de contrôles | Un débutant le termine seul |
| **4. Tranche de qualité finale** | Terrain de Copán, joueurs animés, lumière d'aube, sons | 5 minutes au niveau visuel final, budgets respectés |
| **5. Public et solo** | Foule réactive, roi, 3 rivaux, paris fictifs | La foule réagit, la progression est sauvegardée |
| **6. Cité** | Place, escalier, acropole, quartiers | Silhouette fidèle, performances tenues |
| **7. En ligne** | Serveur, salons, reconnexion | Match agréable à 100 ms de latence |
| **8. Finition** | Équilibrage, accessibilité, traductions, tests sur appareils | Liste de la section 19 validée |

**Commence uniquement par l'étape 0.**

---

## 16. Sous-agents

Si tu peux créer des sous-agents, définis-les dans `.claude/agents/`. Sinon, joue ces rôles l'un après l'autre.

| Agent | Mission | Dossier |
|---|---|---|
| Gameplay | Physique, frappe, règles | `packages/game-core/` |
| Bots | Décisions, niveaux, simulations | `packages/game-core/src/bots/` |
| Rendu | Three.js, lumière, caméra, performances | `packages/client/src/render/` |
| Interface et son | Menus, contrôles, tutoriel, audio | `packages/client/src/ui/`, `audio/` |
| Réseau | Serveur, prédiction, salons | `packages/server/`, `packages/client/src/net/` |
| Décors | Architecture, végétation | `blender/environment/` |
| Personnages | Corps, tenues, animations | `blender/characters/` |
| Historien | Sources et cohérence, **ne code pas** | `docs/`, `references/` |
| Testeur | Tests, mesures, bugs, **ne corrige pas** | `tests/` |

- 3 agents en parallèle au maximum. Un seul agent pilote Blender à la fois.
- Chaque agent reçoit : objectif, fichiers autorisés, entrées, critères de réussite.
- Toute modification des interfaces partagées passe par toi.
- Une tâche est finie quand elle compile, passe ses tests et a été relue par un autre agent.
- Un commit clair par tâche terminée. Ne pousse rien en ligne sans mon accord.

---

## 17. Interface, son, accessibilité

- **Style :** formes sobres inspirées de la céramique et des codex mayas. Rouge profond, crème, noir, jade, bleu maya. Texte très lisible.
- **N'invente pas de faux glyphes porteurs de sens.** Utilise des motifs géométriques, ou des glyphes sourcés et validés par l'Historien.
- **En match :** score, temps, endurance. Rien d'autre en permanence.
- **Son :** impact sourd de la balle, pieds sur le stuc, souffle, foule en couches, tambours, trompettes, carapaces, oiseaux, vent.
- **Musique :** reconstitution assumée (ROUGE). Pas de flûte « andine » ni de cliché cinématographique.
- **Voix :** courts appels. Une langue maya seulement avec un locuteur ou un spécialiste. **Ne génère pas de faux maya.**
- **Langues :** français et anglais, textes dans des fichiers séparés.
- **Accessibilité :** daltonisme (motifs en plus des couleurs), taille du texte, sous-titres, réduction des mouvements de caméra, touches reconfigurables, vitesse de jeu réduite en solo.

---

## 18. Références

Enregistre celles que tu peux ouvrir dans `references/`, avec une ligne par fichier dans `references/SOURCES.md` : titre, auteur, date, lien, licence, usage. **Une référence sert à observer. Elle n'entre dans le jeu que si sa licence le permet.** Si un lien ne s'ouvre pas, note-le et demande-moi le fichier. Ne contourne pas un blocage.

### Terrain de balle

- Description et photos : https://mayaruins.com/copan/a1_1079.html
- Dossier photographique FLAAR, avec bibliographie des plans : https://flaar-mesoamerica.org/wp-content/uploads/2023/12/Copan-maya-ballcourt-architecture-Scarlet-macaw-logo-goalstones-photos-forweb-2023-10-04-NH.pdf
- Têtes d'ara, musée de Copán : https://flaar-mesoamerica.org/wp-content/uploads/2024/03/Copan-Macaw-goalstones-Copan-Sculpture-Museum-Feb-2024-NH.pdf
- Ara de façade, scan 3D : https://www.myminifactory.com/object/3d-print-49604
- Marqueur d'un terrain antérieur (ne pas placer dans A-III sans preuve) : https://www.myminifactory.com/object/3d-print-64912
- Côté est, photo de 1978 : https://digitale-sammlungen.ulb.uni-bonn.de/maya/9602279
- Escalier et terrain, UNESCO : https://artsandculture.google.com/asset/stairway-and-ball-court-maya-site-of-copan/SQHEOxzuuKZsFA

### Plans et modèles de la cité

- Carte cliquable avec photos : https://mayaruins.com/copan/copan_map.html
- MayaArch3D, SIG 3D de Copán : https://isprs-archives.copernicus.org/articles/XXXVIII-5-W16/23/2011/isprsarchives-XXXVIII-5-W16-23-2011.pdf
- MayaArch3D, article détaillé : https://core.ac.uk/download/33140444.pdf
- Reconstruction numérique d'un temple : https://core.ac.uk/download/147824758.pdf
- MayaCityBuilder, Copán en réalité virtuelle : https://core.ac.uk/download/215199806.pdf
- Relevé laser de la ville : https://www.gim-international.com/content/article/lidar-survey-over-ancient-maya-city
- Mise à jour cartographique du site : https://camjol.info/index.php/CE/article/download/5729/5437/19763
- Stèles de la Grande Place : https://scholar.colorado.edu/downloads/6h440s815
- Maison du conseil 22A : https://mayaruins.com/copan/a1_1184.html
- Temple 11 : https://mayaruins.com/copan/a1_1150.html

**Ouvrages à consulter en bibliothèque** (les plans les plus fiables) :

- Hohmann et Vogrin, *Die Architektur von Copán*, 1982 : relevés au 1:100 et 1:200. **Priorité.**
- Fash et Long, 1983 : cartes de la vallée au 1:2 000.
- Strömsvik, *The Ball Courts at Copan*, 1952.
- Proskouriakoff, *An Album of Maya Architecture*, 1946 : reconstitutions dessinées.
- W. Fash, *Scribes, Warriors and Kings*. B. Fash, *The Copan Sculpture Museum*, 2011.

### Dessins anciens de Maudslay, 1889 (Smithsonian)

- Stèle A : https://library.si.edu/image-gallery/70618
- Stèle D : https://library.si.edu/image-gallery/70633
- Porte intérieure d'un temple, restituée : https://library.si.edu/image-gallery/70624
- Autel T (postérieur à 755, style seulement) : https://library.si.edu/image-gallery/70660

### Escalier hiéroglyphique et stèles

- Photos anciennes, Peabody Museum : https://peabody.harvard.edu/galleries/fragile-memories-hieroglyphic-stairway
- Rapport de numérisation 3D (droits réservés, consultation seule) : https://peabody.harvard.edu/resource/scanreport2013higha11ypdf
- Rapport du Getty : https://www.getty.edu/conservation/publications_resources/pdf_publications/pdf/copan1.pdf
- Scan 3D `.glb` de l'escalier, **CC BY-NC-SA 2.0, usage non commercial** : https://zenodo.org/records/10233757
- Scan 3D de la stèle N, licence à vérifier : https://zenodo.org/records/10353926
- Scan 3D de la stèle M, licence à vérifier : https://sketchfab.com/3d-models/stela-m-copan-bc32280f31a5431fae4734fadafa0846
- Autres scans du même auteur, dont Copán : https://sketchfab.com/atsushinoguchi/models
- Stèle M, dimensions et description : https://ahutnick.github.io/copanaltarqkings/stela-m
- Stèle N : https://ahutnick.github.io/copanaltarqkings/stela-n
- Stèle F, photo haute définition : https://commons.wikimedia.org/wiki/File:Copan,_Stela_F,_18_Rabbit_(15771345348).jpg

### Couleurs et sculptures

- Musée de la Sculpture de Copán, visite commentée : https://mused.com/stories/1045/tkrym-lmwss
- Photos du musée et de Rosalila : https://pbase.com/bmcmorrow/copanmuseum
- Google Arts & Culture, Copán : https://artsandculture.google.com/story/maya-site-of-copan-honduras/VQVxlz4CRiGTRQ

### Joueurs

- Vase, scène de jeu : https://artsandculture.google.com/asset/vessel-with-a-ball-game-scene/7wFb69qt0LUjHQ
- Vase, joueur qui plonge : https://www.clevelandart.org/art/1990.180
- Protection de hanche, Princeton : https://artmuseum.princeton.edu/art/collections/objects/33195
- Figurine à coiffe de cerf, Hudson Museum : https://umaine.edu/hudsonmuseum/maya/ballgame-2/

### Cour, peuple et musiciens

- Bonampak, photos des peintures : https://mayaruins.com/bonampak/bonampak_map.html
- Musiciens : https://commons.wikimedia.org/wiki/File:Mexico-2347_-_Mayan_Music_Time_in_770AD_(4285760560).jpg
- La musique dans les cours mayas : https://core.ac.uk/download/211344588.pdf
- Calakmul, vie quotidienne : https://www.mesoweb.com/about/martin/Carrasco-Vasquez-Martin_2009_PNAS_Calakmul.pdf
- Calakmul, analyse des légendes : https://www.mesoweb.com/articles/Martin2012.pdf
- Femme noble, figurine du Met : https://www.metmuseum.org/art/collection/search/312596
- Vêtements et peinture corporelle : https://www.archaeology.org/issues/387-2007/features/maya-clothing
- Vase du trône au jaguar, scène de cour : https://ngv.vic.gov.au/essay/the-lord-of-the-jaguar-pelt-throne-vase
- Nains à la cour : https://www.precolumbia.org/pari/publications/RT06/Miller1985-OCR.pdf

### Ressources 3D libres à étudier

- Poly Haven (textures et ciels, CC0) : https://polyhaven.com
- MPFB, humains pour Blender : https://static.makehumancommunity.org/mpfb.html

---

## 19. Interdits et critères de réussite

### Interdits

- Anneaux de pierre à Copán, Rosalila visible, Autel Q, bâtiments en ruine.
- Métal, or, roues, chevaux, armures européennes, éléments aztèques, égyptiens ou incas.
- « Pok-ta-pok » dans l'univers du jeu.
- Images, modèles, sons ou musiques sans licence claire.
- Copie d'un personnage, d'un logo ou d'un style d'interface d'un jeu existant.
- Achats donnant un avantage, paris avec de l'argent réel, coffres aléatoires payants.
- Clés, mots de passe ou secrets dans le code.

### La version 1 est réussie quand

- [ ] Un débutant comprend le jeu en moins de 5 minutes.
- [ ] Un match complet se joue du menu à l'écran de fin, sans erreur dans la console.
- [ ] 60 images par seconde sur un ordinateur courant, 30 au minimum sur un téléphone récent.
- [ ] WebGPU et WebGL 2 donnent tous deux un rendu correct.
- [ ] Clavier, manette et tactile fonctionnent.
- [ ] Les quatre niveaux de bots sont nettement différents.
- [ ] Un match en ligne reste agréable à 100 ms de latence.
- [ ] Chaque personnage et bâtiment visible possède une fiche source.
- [ ] `docs/CREDITS.md` liste toutes les ressources et licences.
- [ ] `npm install`, `npm run dev`, `npm test` et `npm run build` fonctionnent sur une machine neuve.
- [ ] Cinq personnes ont joué et au moins trois redemandent une partie.

---

## 20. Ta première réponse

1. Résume le projet en 5 lignes, pour montrer que tu l'as compris.
2. Liste les outils présents et manquants.
3. Signale les contradictions ou risques de ce document.
4. Pose au maximum 3 questions vraiment bloquantes.
5. Réalise l'étape 0 dans `Pitz/`, puis arrête-toi et attends ma validation.
