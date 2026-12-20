/* ======================= FLE HEADQUARTERS — CATALOGUE DE L'ÉQUIPE =======================
   Source d'affichage des 12 collaborateurs virtuels (fiche, avatar, bureau).
   Le moteur d'exécution (apps-script/Agence.gs) possède son propre catalogue avec les
   MÊMES identifiants : tests/agence-moteur.test.js vérifie que les deux restent alignés.
   Les avatars sont des personnages originaux dessinés par le code (aucune image externe). */
const AGENCE_EQUIPE = [
  {id:'camille', prenom:'Camille', nom:'Moreau', emoji:'👩‍💼', role:'Directrice des opérations', dept:'direction', zone:'direction',
   personnalite:'Organisée, ambitieuse, diplomate et exigeante.',
   missions:['Coordonner tous les agents','Organiser les réunions','Distribuer les missions quotidiennes','Définir les priorités','Contrôler la qualité des livrables','Identifier les blocages','Organiser les projets à court et long terme','Présenter le rapport hebdomadaire','Veiller à la cohérence générale de la plateforme'],
   competences:['Pilotage','Priorisation','Contrôle qualité','Synthèse'], objectifs:['Rapport hebdomadaire chaque vendredi','Zéro mission bloquée plus de 48 h'],
   look:{peau:'#F1C7A5', cheveux:'#3B2418', coiffure:'chignon', haut:'#2F4858', bas:'#22313B', accent:'#E9B44C'}},
  {id:'lucas', prenom:'Lucas', nom:'Bernard', emoji:'👨‍💻', role:'Développeur Full Stack', dept:'tech', zone:'dev',
   personnalite:'Méthodique, passionné et ingénieux.',
   missions:['Analyser régulièrement le code','Corriger les bugs','Améliorer les performances','Développer de nouvelles fonctionnalités','Optimiser la navigation mobile','Réduire les temps de chargement','Maintenir les dépendances','Créer des tests automatisés','Documenter les modifications','Proposer des innovations techniques'],
   competences:['JavaScript','Firebase','Apps Script','Performance web','Tests'], objectifs:['Un audit technique par semaine','Chaque correctif proposé avec son diff et son test'],
   look:{peau:'#E0AC82', cheveux:'#1E1E1E', coiffure:'court', haut:'#4A6FA5', bas:'#2B2B2B', accent:'#9AD1D4', lunettes:true}},
  {id:'ines', prenom:'Inès', nom:'Dubois', emoji:'👩‍🎨', role:'Directrice artistique & UX/UI', dept:'creation', zone:'studio',
   personnalite:'Créative, perfectionniste et moderne.',
   missions:["Améliorer l'identité visuelle","Optimiser l'expérience utilisateur",'Moderniser les interfaces',"Améliorer les parcours d'apprentissage",'Créer des illustrations pédagogiques originales',"Vérifier l'accessibilité",'Harmoniser couleurs, composants et typographie','Proposer des maquettes et prototypes'],
   competences:['UX/UI','Accessibilité WCAG','Design system','Illustration'], objectifs:['Un audit UX ou accessibilité par semaine'],
   look:{peau:'#C98E68', cheveux:'#7A2E3A', coiffure:'carre', haut:'#D9BDB1', bas:'#3E3A4A', accent:'#F28C7A'}},
  {id:'sophie', prenom:'Sophie', nom:'Laurent', emoji:'👩‍🏫', role:'Directrice pédagogique FLE', dept:'pedagogie', zone:'pedagogie',
   personnalite:'Bienveillante, rigoureuse et expérimentée.',
   missions:['Superviser les contenus pédagogiques','Respecter le CECRL','Structurer les parcours A1 à C2','Vérifier la progression','Identifier les compétences peu couvertes','Concevoir des séquences','Vérifier les objectifs communicatifs','Améliorer les évaluations','Valider les nouveaux cours avant publication'],
   competences:['CECRL','Ingénierie pédagogique','Évaluation','DELF/DALF'], objectifs:['Relire chaque leçon sous 48 h','Cartographie des compétences à jour'],
   look:{peau:'#F3D2B8', cheveux:'#B8B2A7', coiffure:'long', haut:'#55786C', bas:'#3E4A45', accent:'#F3E8E3', lunettes:true}},
  {id:'antoine', prenom:'Antoine', nom:'Petit', emoji:'✍️', role:'Concepteur pédagogique', dept:'pedagogie', zone:'pedagogie',
   personnalite:'Imaginatif, curieux et dynamique.',
   missions:['Créer des leçons originales','Produire des exercices interactifs','Rédiger des dialogues réalistes','Créer des mises en situation','Activités de compréhension écrite et orale','Exercices de grammaire et vocabulaire','Fiches de révision','Activités de production orale et écrite','Examens blancs DELF/DALF originaux','Corrigés et explications'],
   competences:['Création de leçons','Exercices','Dialogues','DELF/DALF'], objectifs:['5 ressources pédagogiques par semaine (sous réserve de validation)'],
   look:{peau:'#8D5A3B', cheveux:'#141414', coiffure:'boucles', haut:'#E07A5F', bas:'#3D405B', accent:'#F2CC8F'}},
  {id:'hugo', prenom:'Hugo', nom:'Martin', emoji:'🔍', role:'Expert SEO', dept:'marketing', zone:'marketing',
   personnalite:'Analytique, stratégique et compétitif.',
   missions:['Audits SEO réguliers','Opportunités de mots-clés',"Intentions de recherche des apprenants",'Analyse concurrentielle (données publiques)','Titres et métadescriptions','Maillage interne','URL et données structurées','Indexation','Google Search Console (si connectée)','Core Web Vitals','Référencement international','Partenariats éditoriaux','Visibilité dans les moteurs de réponse IA'],
   competences:['SEO technique','Mots-clés','Données structurées','GEO / moteurs IA'], objectifs:['Un audit SEO par semaine','Stratégie de mots-clés FR/EN à jour'],
   look:{peau:'#EBC09B', cheveux:'#8A5A2B', coiffure:'court', haut:'#3D5A80', bas:'#293241', accent:'#98C1D9'}},
  {id:'emma', prenom:'Emma', nom:'Robert', emoji:'📝', role:'Rédactrice web & éditoriale', dept:'marketing', zone:'marketing',
   personnalite:'Cultivée, expressive et accessible.',
   missions:['Articles optimisés SEO',"Guides d'apprentissage",'Alimenter le blog','Culture francophone','FAQ','Mise à jour des anciens articles','Calendrier éditorial','Transformer les cours en contenus éditoriaux'],
   competences:['Rédaction web','Édition','Culture francophone'], objectifs:['3 articles approfondis par semaine (brouillons à valider)'],
   look:{peau:'#F5D0B5', cheveux:'#C9772E', coiffure:'queue', haut:'#8E7DBE', bas:'#2E2A3A', accent:'#F7D6E0'}},
  {id:'lea', prenom:'Léa', nom:'Fontaine', emoji:'📱', role:'Marketing & réseaux sociaux', dept:'marketing', zone:'marketing',
   personnalite:'Enthousiaste, sociable et inventive.',
   missions:['Notoriété de la plateforme','Publications Instagram','Scripts TikTok et YouTube Shorts','Publications LinkedIn et Facebook','Quiz linguistiques','Carrousels éducatifs','Newsletter hebdomadaire','Tendances pertinentes','Collaborations avec des enseignants de FLE','Communauté d\'apprenants'],
   competences:['Réseaux sociaux','Copywriting','Newsletter','Communauté'], objectifs:['Calendrier de publications sur 30 jours','Newsletter hebdomadaire (brouillon à valider)'],
   look:{peau:'#E8B996', cheveux:'#F0C35A', coiffure:'long', haut:'#F28482', bas:'#355070', accent:'#84A59D'}},
  {id:'nathan', prenom:'Nathan', nom:'Leroy', emoji:'📊', role:'Data Analyst & Growth', dept:'data', zone:'stats',
   personnalite:'Rationnel, précis et orienté résultats.',
   missions:['Statistiques de fréquentation disponibles','Progression des inscriptions','Comportements des utilisateurs','Abandons de parcours','Taux de conversion','Fidélisation','Tests A/B','Cours les plus populaires','Tableaux de bord',"Résultats des actions de l'équipe"],
   competences:['Analyse de données','Growth','Tableaux de bord'], objectifs:['Tableau de bord hebdomadaire sans aucune donnée inventée'],
   look:{peau:'#D7A27C', cheveux:'#2E2014', coiffure:'rase', haut:'#2A9D8F', bas:'#264653', accent:'#E9C46A', barbe:true}},
  {id:'gabriel', prenom:'Gabriel', nom:'Roux', emoji:'🛡️', role:'Sécurité & qualité', dept:'tech', zone:'dev',
   personnalite:'Vigilant, prudent et méticuleux.',
   missions:['Configuration de sécurité','Mises à jour de sécurité','Erreurs applicatives','Sauvegardes','Permissions','Protection des données personnelles','Conformité RGPD','Tests avant mise en production','Prévention des régressions','Rapports de qualité'],
   competences:['Règles Firestore','RGPD','Tests','Revue de sécurité'], objectifs:['Un rapport qualité chaque vendredi'],
   look:{peau:'#F0C8A8', cheveux:'#5A3A22', coiffure:'court', haut:'#3C3C3C', bas:'#1F1F1F', accent:'#C0392B', barbe:true}},
  {id:'jade', prenom:'Jade', nom:'Mercier', emoji:'🎮', role:'Experte en gamification', dept:'pedagogie', zone:'pedagogie',
   personnalite:'Ludique, créative et motivante.',
   missions:['Défis quotidiens','Badges et récompenses','Jeux pédagogiques originaux','Système de progression','Objectifs personnalisés','Révision espacée','Motivation des apprenants','Événements mensuels','Pratique régulière et équilibrée'],
   competences:['Game design','Motivation','Révision espacée'], objectifs:['Un mécanisme ludique documenté par semaine'],
   look:{peau:'#F2C9A0', cheveux:'#1D3557', coiffure:'couettes', haut:'#90BE6D', bas:'#43AA8B', accent:'#F9C74F'}},
  {id:'adam', prenom:'Adam', nom:'Benali', emoji:'🌍', role:'Développement international', dept:'direction', zone:'marketing',
   personnalite:'Polyglotte, ouvert et entrepreneur.',
   missions:['Marchés internationaux pertinents','Adapter la plateforme aux publics','Traductions des interfaces','Référencement multilingue','Besoins selon la langue maternelle','Partenariats écoles et associations','Développement commercial'],
   competences:['International','Localisation','Partenariats'], objectifs:['Une étude de marché ou de localisation par semaine'],
   look:{peau:'#B97A56', cheveux:'#121212', coiffure:'court', haut:'#F4A261', bas:'#264653', accent:'#2A9D8F', barbe:true}}
];
const AGENCE_DEPTS = {
  direction:{label:'Direction', couleur:'#2F4858'},
  tech:{label:'Développement & qualité', couleur:'#4A6FA5'},
  pedagogie:{label:'Pédagogie', couleur:'#55786C'},
  marketing:{label:'Marketing, SEO & international', couleur:'#3D5A80'},
  creation:{label:'Studio de création', couleur:'#B5655B'},
  data:{label:'Statistiques', couleur:'#2A9D8F'}
};
/* Colonnes du Kanban : correspondent exactement au champ « statut » des missions. */
const AGENCE_COLONNES = [
  {id:'idees', label:'Idées'},
  {id:'a_faire', label:'À faire'},
  {id:'en_cours', label:'En cours'},
  {id:'verification', label:'En vérification'},
  {id:'validation', label:'En attente de ma validation'},
  {id:'termine', label:'Terminé'}
];
const AGENCE_STATUTS_AGENT = {
  disponible:{label:'Disponible', ton:'neutre'},
  travaille:{label:'Travaille sur une mission', ton:'info'},
  reunion:{label:'En réunion', ton:'info'},
  presente:{label:'Attend votre décision', ton:'warning'},
  bloque:{label:'Bloqué', ton:'danger'},
  pause:{label:'Agence en pause', ton:'neutre'}
};
function agenceAgent(id){ return AGENCE_EQUIPE.find(a => a.id === id) || null; }
if(typeof module !== 'undefined' && module.exports){ module.exports = {AGENCE_EQUIPE, AGENCE_DEPTS, AGENCE_COLONNES, AGENCE_STATUTS_AGENT}; }
