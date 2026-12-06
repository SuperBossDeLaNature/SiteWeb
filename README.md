# Supa BossuDeLaNaturu — prototype

Quiz de révision en duel, 100 % statique : compatible GitHub Pages, mobile-first, thème sombre.

- Matière, chapitres et nombre de questions (5, 7, 10, 15, 20, ou toutes) au choix ; dernière question ×2, 20 s par question.
- Bruitages synthétisés (aucun fichier audio) avec bouton muet 🔊/🔇 sur l'accueil et pendant le duel.
- Chrono : tic-tac de minuterie mécanique, de plus en plus rapide quand le temps se vide, avec une sonnerie à la fin du temps. Pour revenir au souffle de cocotte-minute, mets `TIMER_SOUND = 'cocotte'` en haut du bloc « Bruitages » de `app.js`.
- Revue des questions en fin de partie : réponse juste, ta réponse, celle de l'adversaire, explication, filtre « Mes erreurs ».

## Tester tout de suite
Ouvre `index.html` dans un navigateur, choisis un pseudo, puis **Entraînement contre un bot**. Aucun réglage nécessaire.

## Activer le duel en ligne (Supabase)
1. Crée un projet sur supabase.com.
2. Project Settings > API : copie l'URL et la clé `anon` / publishable dans `config.js`.
3. (Optionnel) colle `supabase-setup.sql` dans le SQL Editor pour garder l'historique des duels.
4. Le duel utilise Realtime Broadcast + Presence sur des canaux publics. Si rien ne se connecte, vérifie dans les réglages Realtime du projet que l'accès public aux canaux est autorisé.

Les réglages (matière, chapitres, nombre) sont choisis par l'hôte et envoyés à l'invité au lancement.

**Trouver un adversaire (matchmaking)** : le joueur choisit sa matière, puis arrive sur une liste des joueurs qui cherchent en ce moment (canal Realtime public `mediduel:lobby`, Presence). Il peut défier quelqu'un de la liste ; l'autre a 20 s pour accepter. S'il accepte, il crée un salon avec ses réglages, le défieur le rejoint et le duel démarre tout seul. L'accueil affiche le nombre de joueurs en recherche.

## Publier sur GitHub Pages
1. Mets tous les fichiers à la racine d'un dépôt GitHub.
2. Settings > Pages > Source : branche `main`, dossier `/ (root)`.
3. Ouvre l'URL fournie sur deux téléphones : l'un crée un salon, l'autre rejoint avec le code ou le lien.

## Rangement en dossiers (promo › quadrimestre)
Les matières (quiz et Révision) sont rangées par promo puis par quadrimestre, et par UE quand il y en a.
Un niveau qui n'a qu'un seul choix est sauté automatiquement ; le fil d'Ariane et la flèche ← remontent d'un dossier, et le site se souvient du dernier dossier ouvert.
- `catalogue.js` : liste des promos (`QUIZ_PROMOS`) et rangement des matières de médecine (UE).
- Une matière est rangée grâce à ses champs `promo`, `quad` et `ue` (les fichiers générés pour la dentisterie les contiennent déjà).
- Pour un nouveau quadrimestre (ex. Q2) : générer les matières avec `quad: 'Q2'`, le dossier apparaît tout seul.

## Dentisterie MA1 · Q1
- Questions : `questions/dent-ma1-q1.js`, généré depuis le paquet `anki/Master_dentisterie_ma1.apkg` (7 matières, 3 891 questions ; une carte présente aussi dans le paquet « Facile » = niveau 🟢).
- Tout l'outillage est dans `outils/dentaire/` : `gen/<clé>_*.txt` contient les 3 mauvaises réponses de chaque question (`n|faux1|faux2|faux3`) et la liste `L3:` des questions difficiles.
  - Regénérer les questions : `python3 outils/dentaire/build_dent.py questions/dent-ma1-q1.js`
  - Regénérer les fiches : `python3 outils/dentaire/build_rev_dent.py revision` (garde les cours de médecine dans `revision/index.js`).
  - Glossaires dentaires : `outils/dentaire/terms/<clé>.txt` ; sigles : `outils/dentaire/exp/<clé>.txt`.

## Ajouter tes cours
Dans `questions.js`, chaque matière a une liste de chapitres et des questions :

```js
{
  key: "neph", name: "Néphrologie", icon: "💧", color: "#38bdf8",
  chapters: ["Maladie rénale chronique", "Glomérulopathies", "IRA et kaliémie"],
  questions: [
    { h: 0, q: "Énoncé ?", c: ["Bonne réponse", "Faux 1", "Faux 2", "Faux 3"], e: "Explication affichée après la réponse." },
  ]
}
```

- `h` = numéro du chapitre (0 pour le premier de la liste `chapters`).
- La **première** proposition (`c[0]`) est toujours la bonne : l'ordre est mélangé automatiquement.
- Le nombre de questions proposé dépend de la réserve : avec 3 chapitres cochés de 3 questions chacun, tu auras jusqu'à 9 questions.
- Un thème sans `chapters` fonctionne aussi : toutes ses questions sont utilisées.

## Limites connues du prototype
- Les bonnes réponses sont dans le JavaScript : un curieux peut les lire. Suffisant entre amis ; pour un classement fiable, il faudrait les vérifier côté serveur (fonction Supabase).
- L'hôte pilote la partie : s'il quitte, le duel s'arrête.
- Reconnexion basique après verrouillage du téléphone (l'invité redemande l'état à l'hôte).
- Les questions d'exemple (12 par matière) sont des brouillons à relire avant de s'en servir pour réviser.

## Tableau des scores
Bouton « 🏆 Scores » sur l'accueil. Il lit la table `matches` de Supabase (créée par `supabase-setup.sql`) :
victoires / défaites / nuls par pseudo, filtre par matière. Seuls les duels en ligne comptent (l'hôte enregistre le résultat).
Si la table n'existe pas encore, l'écran l'indique : colle `supabase-setup.sql` dans Supabase > SQL Editor.

## Révision
Bouton « 📚 Fiches résumés » : les fiches résumés (15 de médecine, 7 de dentisterie), avec les mots importants surlignés en bleu.
Survol (ordinateur) ou appui (téléphone) → bulle avec une explication + images d'exemple chargées depuis Wikipédia.
- `revision/<matière>.js` : fiche + glossaire (généré, ne pas éditer à la main).
- `outils/glossaires/<matière>.txt` : une ligne par mot : `mot;synonyme|définition|Titre de l'article Wikipédia` (titre vide = pas d'image).
- Regénérer : `python3 outils/pdf2html.py fiche.pdf > html/<nom>.html` puis `python3 outils/build_rev.py revision`.
