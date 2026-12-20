# FLE Headquarters — l'agence virtuelle de 12 agents IA

Espace privé de la professeure (menu **FLE Headquarters**), réservé au compte professeure par le code **et** par les règles Firestore.
Les agents travaillent sur le serveur (Google Apps Script), même navigateur fermé.
L'interface ne fait que **montrer** ce qu'ils font réellement et **transmettre** vos décisions.

![Open space](agence/hq-openspace.png)

## Sommaire
1. [État réel : ce qui fonctionne, ce qui manque](#1-état-réel)
2. [Installation (à faire par vous)](#2-installation)
3. [Phase 1 — audit de la plateforme existante](#3-phase-1--audit)
4. [Architecture](#4-architecture)
5. [Les 12 agents](#5-les-12-agents)
6. [Fonctionnement autonome](#6-fonctionnement-autonome)
7. [Autorisations et contrôle](#7-autorisations-et-contrôle)
8. [Données (Firestore)](#8-données-firestore)
9. [Coûts](#9-coûts)
10. [Tests](#10-tests)
11. [Sauvegarde et retour en arrière](#11-sauvegarde-et-retour-en-arrière)

---

## 1. État réel

### Testé et fonctionnel (avec données simulées, voir §10)
| Domaine | Ce qui marche | Comment c'est vérifié |
|---|---|---|
| Moteur autonome | Déclencheur toutes les 10 min, file de missions, verrou, reprise après interruption (la conversation d'une mission est sauvegardée et reprise là où elle s'est arrêtée), 3 tentatives puis blocage signalé | 22 tests du moteur |
| Preuves | Une mission ne peut **pas** être terminée sans preuve : un document créé pendant la mission (ou une mesure du site). Une preuve inventée est refusée. | tests « preuve inventée refusée » |
| Budget | Coût de chaque appel compté (jetons + recherches web), arrêt automatique au plafond mensuel, alerte au journal | test « budget atteint » |
| Pause générale | Bouton dans l'en-tête : plus aucun appel à l'IA | test moteur + test d'interface |
| Planning | 8 h / 12 h / 18 h, réunion vendredi 17 h, thèmes du jour, fuseau configurable (Europe/Paris par défaut), rattrapage dans la journée, jamais deux fois | test horaire et fuseau |
| Objectifs hebdomadaires | Lundi : 5 ressources (Antoine), 3 articles (Emma), 1 mission par agent, 1 idée par agent | test d'idempotence |
| Circuit des leçons | Antoine → Sophie → Emma → Hugo → Inès → Gabriel → Camille → **vous** ; corrections demandées → nouvelle version → reprise à l'étape qui l'a demandée | tests du circuit |
| Messagerie | Fil individuel par agent, 6 fils de département, fil d'équipe ; l'agent concerné répond ; délégation entre agents | tests moteur + interface |
| Réunion hebdomadaire | Ouverture par Camille, présentation de chacun (6 points, à partir des **données réelles** de sa semaine), vos questions en direct, clôture, compte rendu en 13 sections, export PDF, consultation en différé | tests moteur + interface |
| Centre de validation | Approuver / refuser en un clic, avec commentaire ; une décision ne peut être prise qu'une fois | tests interface + règles |
| Open space | Plan isométrique, 10 salles, personnages placés selon leur **statut réel** ; les animations décoratives (agents disponibles seulement) sont signalées en pointillés et désactivables | tests d'interface (positions vérifiées) |
| Sécurité | Règles Firestore : lecture professeure seule ; la professeure ne peut ni marquer une mission « terminée », ni écrire au nom d'un agent, ni supprimer | 15 tests sur l'émulateur Firebase |

### Ce qui ne fonctionne pas encore (accès manquants)
| Manque | Conséquence aujourd'hui | Pour l'activer |
|---|---|---|
| **Clé API Anthropic** (`ANTHROPIC_API_KEY`) | Le moteur ne peut faire aucun travail | §2, étape 2 |
| Google Analytics / Matomo | Le tableau de bord affiche « Donnée indisponible » pour la fréquentation. Nathan ne l'invente pas. | Me donner l'accès (ID de propriété GA4 + compte de service), je branche la lecture |
| Google Search Console | Positions SEO « indisponibles ». Hugo audite les pages (balises, titres, contenu) mais pas les classements. | Idem (propriété Search Console) |
| Jeton GitHub (`GITHUB_TOKEN`, facultatif) | Lucas et Gabriel lisent le code public avec une limite de 60 requêtes / heure | Jeton en lecture seule, §2 |
| Publication automatique | Une action sensible approuvée (mise en production, envoi d'e-mail, publication externe…) est **enregistrée**, puis notée « exécution manuelle requise ». Aucun agent n'a d'outil pour publier, envoyer ou supprimer. | Volontaire (principe du moindre privilège). À ouvrir action par action si vous le souhaitez. |
| Import des leçons | Une leçon validée est un document Markdown ; son ajout au programme se fait par Programme › Import | Possible plus tard, après quelques semaines d'observation |
| Réseaux sociaux, newsletter | Léa prépare les calendriers et textes ; elle ne publie rien | Accès aux comptes, et votre accord |

---

## 2. Installation

Rien ne démarre sans ces étapes. Ensuite, l'agence démarre **en pause** : vous la lancez quand vous voulez.

1. **Apps Script — ajouter le moteur**
   - Ouvrez le projet Apps Script de la plateforme.
   - **+ › Script**, nommez-le `Agence`, et collez le contenu de `apps-script/Agence.gs`.
   - Remplacez aussi `Code.gs` par la version du dépôt (ajout de 5 lignes : l'action `agence`, réservée à la professeure).
2. **Clé API** : Paramètres du projet › Propriétés du script › ajouter `ANTHROPIC_API_KEY` (clé créée sur console.anthropic.com). Facultatif : `GITHUB_TOKEN` (jeton GitHub en lecture seule).
   Les clés restent côté serveur : elles ne sont jamais envoyées au navigateur ni écrites dans Firestore.
3. **Tester la clé** : sélectionnez la fonction `agenceTesterCle` › Exécuter. Le journal d'exécution doit afficher « prêt — coût : 0,00… USD » (moins d'un centime).
4. **Installer** : exécutez `agenceInstaller`. Cela crée la configuration, les 12 agents et le déclencheur toutes les 10 minutes. Apps Script demande d'autoriser le déclenchement automatique : acceptez.
5. **Déploiement** : Déployer › Gérer les déploiements › ✏️ › Nouvelle version › Déployer (l'URL ne change pas).
6. **Règles Firestore** : Console Firebase › Firestore › Règles › collez `firestore.rules` › Publier.
7. **Mise en ligne de l'interface** : fusion de la branche (GitHub Pages).
8. Dans **FLE Headquarters › Réglages** :
   - vérifiez le budget (60 $ par mois par défaut) et le fuseau ;
   - cliquez **Vérifier le moteur** (clé, déclencheur, budget restant) ;
   - retirez la pause.

`appsscript.json` ne change pas : les autorisations utilisées (requêtes externes, Firestore) existent déjà.

---

## 3. Phase 1 — audit

Constat sur la plateforme existante, avant tout ajout :
- **Interface** : application monopage sans compilation (`index.html` + `js/00` à `js/24`), hébergée sur GitHub Pages.
- **Données** : Firebase Auth + Firestore (SDK compat 12.15). Le compte professeure est identifié par son UID dans le code et dans les règles.
- **Serveur** : Google Apps Script (`Code.gs`, environ 3 600 lignes).
  - Point d'entrée `doPost` ; jeton Firebase vérifié par `verifyFirebaseIdToken_`.
  - Secrets dans les propriétés du script.
  - Déclencheurs horaires déjà utilisés (synchronisation Zoom).
- **Sécurité** : règles Firestore détaillées par collection ; rien de sensible côté navigateur.
- **Ce qui manquait pour une agence** : un serveur capable de tourner seul (le déclencheur Apps Script le permet), un accès à un modèle d'IA (clé à fournir), et des sources de trafic et de SEO (non connectées).

**Choix** : réutiliser exactement ces briques (aucun nouveau service, aucun coût d'hébergement), dans des fichiers et collections séparés, pour ne rien changer au fonctionnement actuel.

---

## 4. Architecture

```
Navigateur (professeure)            Google Apps Script                    Anthropic API
┌───────────────────────┐  action   ┌─────────────────────────────┐  HTTPS  ┌──────────────┐
│ js/26 FLE Headquarters│──agence──▶│ Code.gs  doPost             │        │ Claude       │
│ js/27 open space      │  (jeton)  │   └ requireTeacher_          │───────▶│ Opus 5.5     │
│ js/25 équipe          │           │ Agence.gs                   │        │ + recherche  │
└──────────┬────────────┘           │  agenceHorloge (10 min)     │        │   web        │
           │ lecture temps réel     │  orchestrateur, outils,     │        └──────────────┘
           │ + écritures limitées   │  coûts, verrou, reprise     │
           ▼                        └──────────────┬──────────────┘
      Firestore  ◀──── écriture serveur (OAuth) ───┘
      agence* (règles : lecture professeure seule)
```

- **Interface** : `js/25-agence-equipe.js` (fiches des agents), `js/26-agence-hq.js` (écrans), `js/27-agence-openspace.js` (open space dessiné sur canvas, sans image ni bibliothèque), `css/agence.css`.
- **Moteur** : `apps-script/Agence.gs`.
  - **Orchestrateur** `agPassage_` : planning, messages en attente, missions, réunion en cours, reprise.
  - **Agents** : boucle d'outils `agExecuterMission_` ; chaque agent n'a que les outils de son rôle.
  - **Mémoire** : individuelle par agent, plus une mémoire collective.
  - **File** : missions triées par priorité, verrou de 15 min, 3 tentatives.
  - **Journal**, **suivi des coûts**, **gestion d'erreurs**.
- **Stockage** : Firestore, collections `agence*`, séparées des données de la plateforme.

Modèle par défaut : `claude-opus-5-5` (modifiable dans les réglages : Sonnet 5.5 ou Haiku 5.5, moins chers).
La réflexion adaptative est activée ; le cache de prompt réduit le coût des appels répétés.
En cas de refus du modèle principal, un modèle de secours est utilisé côté serveur.

---

## 5. Les 12 agents

| Agent | Rôle | Salle | Production attendue |
|---|---|---|---|
| Camille Moreau | Directrice des opérations, votre interlocutrice | Direction | Planification quotidienne, contrôle qualité de 18 h, réunion du vendredi, compte rendu |
| Lucas Bernard | Développeur full stack | Développement | Audit technique hebdomadaire, correctifs proposés (diff + test), jamais appliqués seuls |
| Inès Dubois | Directrice artistique UX/UI | Studio | Relecture de la présentation des leçons, propositions d'interface |
| Sophie Laurent | Directrice pédagogique FLE (A1–C2) | Pédagogie | Première relecture de chaque leçon (niveau CECRL, progression) |
| Antoine Petit | Concepteur pédagogique | Pédagogie | 5 ressources par semaine, soumises au circuit de validation |
| Hugo Martin | Expert SEO | Marketing & SEO | Audit SEO hebdomadaire, mots-clés de la stratégie, relecture SEO des leçons |
| Emma Robert | Rédactrice web | Marketing & SEO | 3 articles par semaine, relecture rédactionnelle |
| Léa Fontaine | Marketing et réseaux sociaux | Marketing & SEO | Calendrier éditorial sur 30 jours, newsletter (brouillons) |
| Nathan Leroy | Data et croissance | Statistiques | Instantané quotidien des données réelles ; « donnée indisponible » quand il n'y a pas de source |
| Gabriel Roux | Sécurité, qualité, RGPD | Développement | Vérification du fonctionnement des leçons, audits de règles et de données personnelles |
| Jade Mercier | Gamification | Studio | Mécaniques de motivation (badges, défis), évaluées avant toute mise en place |
| Adam Benali | Développement international | Marketing & SEO | Marchés, partenariats, versions multilingues (propositions) |

Personnalités, compétences et objectifs complets : `js/25-agence-equipe.js` (interface) et `AG_AGENTS` dans `Agence.gs` (moteur).
Les deux listes sont vérifiées identiques par les tests.

---

## 6. Fonctionnement autonome

| Quand (fuseau configuré) | Routine |
|---|---|
| Lundi–vendredi 8 h | Camille analyse et répartit les missions ; le lundi, objectifs de la semaine et demande d'idées |
| Tous les jours 12 h | Point d'avancement, déblocages |
| Tous les jours 18 h | Contrôle qualité des livrables (accepté / à reprendre / à vous soumettre), instantané des statistiques |
| Vendredi 17 h | Réunion hebdomadaire et compte rendu |
| Samedi 9 h, dimanche 10 h | Veille ; maintenance et préparation |
| Toutes les 10 min | Réponses aux messages, 2 missions au plus par passage, 6 par jour au plus (réglable) |

**Règles imposées à tous les agents** :
- ne jamais déclarer une tâche faite sans preuve ;
- ne jamais inventer de chiffre ;
- aucune donnée personnelle d'élève (le moteur ne lit que le niveau, le statut et la date d'inscription, pour des comptages) ;
- contenus originaux.

**Idées** : chaque agent propose au moins une idée par semaine, notée sur l'impact, le coût, la difficulté, l'urgence, la valeur pédagogique et les risques. Elle arrive dans le centre de validation.

![Réunion](agence/hq-reunion.png)

---

## 7. Autorisations et contrôle

Vous restez la seule décisionnaire.

**Ce que les agents font seuls** :
- analyses, audits, brouillons, ressources, documentation ;
- propositions, délégation entre eux.

**Ce qui passe obligatoirement par vous** (centre de validation) :
- modifications en production, suppressions de données ;
- dépenses, publications externes, e-mails ;
- tarifs, données personnelles, transformations majeures ;
- toute mission que **vous** avez confiée ;
- chaque leçon, à la fin du circuit.

**Niveaux d'autonomie par agent** (Réglages) :
| Niveau | Effet |
|---|---|
| Observation | L'agent ne délègue pas ; tous ses livrables vous sont soumis |
| Standard (défaut) | Ses livrables passent par le contrôle de Camille (18 h) ; les sujets sensibles vous sont soumis |
| Étendue | Ses livrables ordinaires sont terminés dès que la preuve existe (pas les leçons, ni les sujets sensibles) |

**Moindre privilège** :
- les agents n'ont **aucun** outil pour publier, envoyer un e-mail, modifier le site, ou modifier ou supprimer des données de la plateforme ;
- ils écrivent seulement dans leurs propres collections `agence*`.

**Côté navigateur, les règles Firestore limitent la professeure** à ses messages, ses missions, ses décisions et les réglages :
- impossible de marquer une mission « terminée » ou d'y ajouter une preuve ;
- impossible d'écrire au nom d'un agent ;
- impossible de supprimer.

---

## 8. Données (Firestore)

| Collection | Contenu | Qui écrit |
|---|---|---|
| `agenceConfig/global` | pause, budget, fuseau, modèle, effort, limites, autonomie | professeure (réglages, valeurs contrôlées) et moteur |
| `agenceConfig/planification` | routines déjà faites aujourd'hui | moteur |
| `agenceAgents/{id}` | statut réel, mission en cours, progression, mémoire, statistiques | moteur |
| `agenceMissions/{id}` | titre, agent, statut (colonnes du Kanban), priorité, preuves, conversation (reprise) | moteur ; professeure : création, priorité, agent, idée / à faire / archivée |
| `agenceDocuments/{id}` | livrables (Markdown), relectures, versions | moteur |
| `agenceValidations/{id}` | demandes de décision, évaluation des idées | moteur ; professeure : décision |
| `agenceFils/{fil}/messages` | messagerie | professeure (ses messages) et moteur |
| `agenceReunions/{id}/interventions` | réunions, compte rendu | moteur ; professeure : ses interventions |
| `agenceJournal` | journal d'activité | moteur |
| `agenceCouts/{aaaa-mm}` | coûts du mois (jetons, recherches, par agent) | moteur |
| `agenceStats/{date}` | instantané quotidien des données réelles | moteur |
| `agenceMemoire` | mémoire collective | moteur |

Aucune collection existante n'est modifiée. La seule donnée de la plateforme lue est un comptage sur `eleves` : niveau, statut et date d'inscription, avec un masque de champs ; ni nom ni e-mail.

---

## 9. Coûts

Tarifs pris en compte (USD par million de jetons, entrée / sortie) :
- Opus 5.5 : 4 / 20 ;
- Sonnet 5.5 : 2 / 10 ;
- Haiku 5.5 : 0,10 / 0,50 ;
- recherche web : 0,01 $ par recherche.

Ils sont modifiables dans `agenceConfig/global.prix`.

**Estimation, non mesurée** (à confirmer après une semaine réelle) : une mission coûte de quelques centimes à environ 1 $ selon sa longueur, et une réunion hebdomadaire 1 à 3 $.
Le plafond mensuel (60 $ par défaut) arrête tout appel une fois atteint.
Le coût réel apparaît en direct dans l'en-tête, dans le tableau de bord et dans chaque fiche d'agent.

---

## 10. Tests

| Commande | Ce qui est testé | Résultat |
|---|---|---|
| `node tests/agence-moteur.test.js` | Moteur complet dans une simulation d'Apps Script (stockage en mémoire, modèle simulé) | 22 / 22 |
| `node tests/agence-ui.test.js [dossier-captures]` | Vraie application dans Chromium, avec Firebase et Apps Script simulés : menu, open space, fiches, Kanban, validation, messagerie, réunion et PDF, injection HTML, réglages, mobile, erreurs JS | 14 / 14 |
| `npx firebase emulators:exec --only firestore "node tests/agence-regles.test.js"` | Règles Firestore sur l'émulateur officiel (cas autorisés et interdits) | 15 / 15 |

Le test d'interface demande `playwright` ; le test des règles demande `firebase`, `@firebase/rules-unit-testing`, `firebase-tools` et Java. Ces outils sont à installer hors du dépôt.

**Non testé** : un appel réel à l'API Anthropic depuis Apps Script (pas de clé ici), et l'exécution dans Apps Script lui-même. `agenceTesterCle` (§2, étape 3) sert à ce premier contrôle réel.

![Mobile](agence/hq-mobile.png)

---

## 11. Sauvegarde et retour en arrière

- **Arrêt immédiat** : bouton « Pause générale ». Pour aller plus loin, supprimez le déclencheur `agenceHorloge` dans Apps Script (Déclencheurs).
- **Retour à la version précédente** :
  - revenir au commit précédent pour l'interface ;
  - retirer `Agence.gs` (l'action `agence` répond alors « Agence.gs n'est pas installé ») ;
  - republier les anciennes règles.

  Les collections `agence*` sont nouvelles : les laisser ou les supprimer ne change rien au reste de la plateforme.
- **Sauvegarde** :
  - les documents ne sont jamais écrasés : une correction crée une nouvelle version et l'ancienne est marquée « remplacée » ;
  - rien n'est supprimé par les agents ;
  - un export Firestore planifié (console Google Cloud › Firestore › Import/Export) couvre aussi ces collections.
