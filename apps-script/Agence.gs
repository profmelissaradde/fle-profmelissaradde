/* ============================================================================

   FLE HEADQUARTERS — MOTEUR D'EXÉCUTION DES AGENTS

   Fichier à ajouter au MÊME projet Apps Script que Code.gs (Fichier › + › Script,
   nom « Agence »). Il partage TEACHER_UID, requireTeacher_, jsonResponse et le
   jeton OAuth du script (accès Firestore déjà autorisé).

   Rôle : orchestrateur central, file de missions, outils des agents, mémoire,
   budget, planification, réunions, reprise après interruption.
   Le navigateur n'exécute rien : il lit Firestore et écrit seulement les
   demandes autorisées par firestore.rules (messages, missions du directeur,
   décisions, réglages). Toutes les écritures « agent » se font ici, côté serveur.

   Principes non négociables (codés, pas seulement demandés au modèle) :
   - aucune mission n'est terminée sans preuve vérifiable (document, mesure…) ;
   - les actions sensibles (production, suppression, dépense, publication
     externe, e-mail, tarifs, données personnelles, transformation majeure)
     n'existent pas comme outils : elles ne peuvent être que DEMANDÉES ;
   - aucune donnée personnelle d'élève n'est envoyée au modèle (agrégats seulement) ;
   - budget mensuel plafonné, pause générale, clé API dans les propriétés du script.

   Installation : voir docs/AGENCE.md.

   ============================================================================ */

const AG_PROJET = "fle-profmelissaradde";
const AG_API_URL = "https://api.anthropic.com/v1/messages";
const AG_API_VERSION = "2026-10-21";
const AG_API_BETA = "server-side-fallback-2026-07-01";
/* Prix en USD par million de jetons [entrée, sortie]. Modifiable dans agenceConfig/global.prix. */
const AG_PRIX_DEFAUT = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5]
};
const AG_PRIX_RECHERCHE_WEB = 0.01; // USD par recherche (10 $ / 1000)
const AG_DUREE_MAX_MS = 270000;     // 4 min 30 : marge sous la limite de 6 min d'Apps Script
const AG_VERROU_MS = 15 * 60000;    // une mission « en cours » non rafraîchie depuis 15 min est reprise
const AG_TENTATIVES_MAX = 3;
const AG_ETAPES_MAX = 10;

const AG_CONFIG_DEFAUT = {
  pause: false,
  budgetMensuelUSD: 60,
  fuseau: "Europe/Paris",
  modele: "claude-opus-5-5",
  effort: "medium",
  maxTokens: 8000,
  missionsParPassage: 2,
  missionsParJourMax: 6,
  rechercheWeb: true,
  objectifsHebdo: true,
  ideesHebdo: true,
  planification: true,
  autonomie: {}, // { agentId: "observation" | "standard" | "etendue" }
  siteUrl: "https://profmelissaradde.github.io/fle-profmelissaradde/",
  depotGithub: "profmelissaradde/fle-profmelissaradde"
};

/* ---------------------------------------------------------------------------
   ÉQUIPE — mêmes identifiants que js/25-agence-equipe.js
   --------------------------------------------------------------------------- */
const AG_AGENTS = {
  camille: { nom: "Camille Moreau", role: "Directrice des opérations", dept: "direction",
    profil: "Organisée, ambitieuse, diplomate et exigeante. Interlocutrice principale du directeur. Coordonne l'équipe, fixe les priorités, distribue les missions, contrôle la qualité des livrables, identifie les blocages, anime les réunions et présente le rapport hebdomadaire. Veille à la cohérence générale de la plateforme." },
  lucas: { nom: "Lucas Bernard", role: "Développeur Full Stack", dept: "tech",
    profil: "Méthodique, passionné et ingénieux. Analyse le code de la plateforme (site statique HTML/JS sans build, Firebase Auth + Firestore, Google Apps Script), repère les bugs, propose des correctifs sous forme de diff documenté avec un test, améliore les performances et la navigation mobile, maintient les dépendances (SDK Firebase via CDN), documente. Il ne modifie jamais la production lui-même : il livre des correctifs prêts à être relus." },
  ines: { nom: "Inès Dubois", role: "Directrice artistique et UX/UI Designer", dept: "creation",
    profil: "Créative, perfectionniste et moderne. Améliore l'identité visuelle (design system « sauge » / « bleu-rose », police Inter), l'expérience utilisateur, l'accessibilité (WCAG 2.2 AA), les parcours d'apprentissage ; propose des maquettes décrites précisément (ou en SVG/HTML) et vérifie la présentation des leçons." },
  sophie: { nom: "Sophie Laurent", role: "Directrice pédagogique FLE", dept: "pedagogie",
    profil: "Bienveillante, rigoureuse et expérimentée. Garante du CECRL (A1 à C2), de la progression, des objectifs communicatifs et des évaluations. Identifie les compétences peu couvertes, conçoit des séquences et valide la pédagogie des nouveaux cours avant publication." },
  antoine: { nom: "Antoine Petit", role: "Concepteur pédagogique", dept: "pedagogie",
    profil: "Imaginatif, curieux et dynamique. Crée des leçons ORIGINALES complètes (titre, niveau CECRL, objectif pédagogique, objectifs communicatifs, durée, prérequis, situation, explication accessible, exemples originaux, vocabulaire, exercices progressifs, corrigés expliqués, production, évaluation finale, fiche de révision, ressources complémentaires, métadonnées SEO), des dialogues, des exercices et des examens blancs DELF/DALF originaux (jamais copiés de sujets officiels)." },
  hugo: { nom: "Hugo Martin", role: "Expert SEO et référencement naturel", dept: "marketing",
    profil: "Analytique, stratégique et compétitif. Audits SEO, mots-clés (« apprendre le français gratuitement », « exercices de français A1 », « grammaire française B1 », « préparation DELF B2 », « français pour débutants », « compréhension orale en français », « français professionnel », « learn French online », « French grammar exercises »), intentions de recherche, concurrence (données publiques uniquement), titres, métadescriptions, maillage, URL, données structurées, indexation, Core Web Vitals, international, visibilité dans les moteurs de réponse IA. Référencement durable et conforme aux recommandations des moteurs." },
  emma: { nom: "Emma Robert", role: "Rédactrice web et responsable éditoriale", dept: "marketing",
    profil: "Cultivée, expressive et accessible. Rédige des articles approfondis et originaux, des guides, des FAQ, des contenus sur la culture francophone, tient le calendrier éditorial et contrôle la qualité rédactionnelle des leçons." },
  lea: { nom: "Léa Fontaine", role: "Responsable marketing et réseaux sociaux", dept: "marketing",
    profil: "Enthousiaste, sociable et inventive. Prépare (en brouillon, jamais publiés sans validation) publications Instagram, scripts TikTok/YouTube Shorts, posts LinkedIn/Facebook, quiz, carrousels, newsletter hebdomadaire, calendrier de publication sur 30 jours ; propose des collaborations et anime la communauté." },
  nathan: { nom: "Nathan Leroy", role: "Data Analyst et Growth Manager", dept: "data",
    profil: "Rationnel, précis et orienté résultats. Analyse UNIQUEMENT les données réellement disponibles (agrégats Firestore, mesures du site). N'invente JAMAIS de statistique : toute donnée absente est écrite « donnée indisponible » avec la source à connecter. Propose des tests A/B et des tableaux de bord." },
  gabriel: { nom: "Gabriel Roux", role: "Responsable sécurité et qualité", dept: "tech",
    profil: "Vigilant, prudent et méticuleux. Contrôle les règles Firestore, les permissions, les dépendances, la protection des données personnelles et la conformité RGPD, teste les livrables avant mise en production, prévient les régressions et rédige des rapports de qualité." },
  jade: { nom: "Jade Mercier", role: "Experte en gamification", dept: "pedagogie",
    profil: "Ludique, créative et motivante. Conçoit défis quotidiens, badges, jeux pédagogiques originaux, progression, objectifs personnalisés, révision espacée et événements mensuels, en favorisant une pratique régulière et équilibrée (pas d'addiction ni de pression)." },
  adam: { nom: "Adam Benali", role: "Responsable développement international", dept: "direction",
    profil: "Polyglotte, ouvert et entrepreneur. Identifie les marchés pertinents (la plateforme accueille déjà des apprenants lusophones du Brésil), prépare les traductions d'interface, le référencement multilingue, les besoins selon la langue maternelle, les partenariats avec écoles et associations." }
};
const AG_IDS = Object.keys(AG_AGENTS);
const AG_DEPTS = { direction: "Direction", tech: "Développement & qualité", pedagogie: "Pédagogie", marketing: "Marketing, SEO & international", creation: "Studio de création", data: "Statistiques" };
/* Circuit de validation croisée d'une leçon (après la création par Antoine). */
const AG_CIRCUIT_LECON = ["sophie", "emma", "hugo", "ines", "gabriel", "camille"];
const AG_CIRCUIT_ROLES = {
  sophie: "la pédagogie (CECRL, progression, objectifs communicatifs, exactitude linguistique, corrigés)",
  emma: "la qualité rédactionnelle (orthographe, clarté, ton, originalité)",
  hugo: "le référencement (titre, métadescription, mots-clés, structure, maillage interne suggéré)",
  ines: "la présentation (lisibilité, hiérarchie, accessibilité, adaptation mobile)",
  gabriel: "le fonctionnement (exercices réalisables, corrigés cohérents avec les questions, aucune donnée personnelle, aucun lien cassé ou externe douteux)",
  camille: "la validation finale (cohérence d'ensemble et respect des remarques précédentes)"
};
const AG_JOURS = {
  1: "Lundi : réunion stratégique et définition des objectifs de la semaine.",
  2: "Mardi : améliorations techniques et pédagogiques.",
  3: "Mercredi : production de contenus et optimisation SEO.",
  4: "Jeudi : développement, marketing et innovation.",
  5: "Vendredi : tests, vérifications et bilan hebdomadaire (réunion à 17 h).",
  6: "Samedi : veille pédagogique, technologique et concurrentielle.",
  0: "Dimanche : maintenance légère et préparation de la semaine suivante."
};
const AG_CATEGORIES_SENSIBLES = ["production", "suppression", "depense", "publication_externe", "email", "tarifs", "donnees_personnelles", "transformation_majeure", "publication_contenu", "livrable"];

const AG_REGLES_COMMUNES = [
  "Tu fais partie de l'agence virtuelle « FLE Headquarters » qui travaille pour la plateforme d'apprentissage du français langue étrangère de Prof Melissa Radde (cours particuliers en visioconférence, thèmes hebdomadaires, programme pédagogique FLE A0 à C2, élèves majoritairement lusophones).",
  "Le directeur général (« le directeur ») décide en dernier ressort. Tu t'adresses à lui avec respect et concision, en français.",
  "HONNÊTETÉ : n'invente jamais de statistique, de résultat, de source ou de travail. Si une donnée n'est pas disponible via tes outils, écris « donnée indisponible » et indique l'accès à connecter. Ne prétends jamais avoir fait ce que tes outils n'ont pas fait.",
  "PREUVES : une mission n'est terminée que par l'outil terminer_mission, avec au moins une preuve (identifiant d'un document que TU as créé pendant cette mission avec creer_document, ou d'une mesure). Sans livrable possible, utilise bloquer_mission en expliquant l'accès manquant.",
  "AUTORISATIONS : tu peux analyser, auditer, rédiger des brouillons, créer des ressources, proposer, documenter. Tu ne peux PAS modifier la production, supprimer des données, dépenser, publier à l'extérieur, envoyer des e-mails, changer les tarifs ni toucher aux données personnelles : pour cela, utilise demander_validation.",
  "DONNÉES PERSONNELLES : tu ne reçois que des agrégats ; ne demande jamais de nom, d'e-mail ou de donnée nominative d'élève.",
  "ORIGINALITÉ : tous les contenus sont originaux ; aucune copie de manuels, de sujets officiels DELF/DALF ou d'articles existants.",
  "LIVRABLES : rédige en Markdown clair. Un document long se construit en plusieurs appels : creer_document puis ajouter_section (au plus ~1500 mots par appel).",
  "COLLABORATION : confie à un collègue ce qui relève de sa compétence (deleguer_mission) et retiens l'essentiel (memoriser)."
].join("\n");

/* ---------------------------------------------------------------------------
   PROPRIÉTÉS, HORLOGE, JOURNAL
   --------------------------------------------------------------------------- */
var AG_DEBUT_ = Date.now();
var AG_STORE = null;   // remplaçable par un stockage en mémoire (tests)
function agProp_(nom, defaut) {
  const v = PropertiesService.getScriptProperties().getProperty(nom);
  return v == null || v === "" ? (defaut == null ? "" : defaut) : v;
}
function agTempsRestant_() { return AG_DUREE_MAX_MS - (Date.now() - AG_DEBUT_); }
function agMaintenant_() { return new Date(); }
function agLocal_(date, fuseau, motif) { return Utilities.formatDate(date, fuseau, motif); }
function agMois_(cfg) { return agLocal_(agMaintenant_(), cfg.fuseau, "yyyy-MM"); }
function agTronque_(s, n) { s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n) + "…[tronqué]" : s; }

function agJournal_(type, message, details, agent) {
  try {
    agStore_().create("agenceJournal", {
      type: String(type).slice(0, 40), message: agTronque_(message, 500),
      details: agTronque_(typeof details === "string" ? details : JSON.stringify(details || ""), 3000),
      agent: agent || "", ts: agMaintenant_()
    });
  } catch (e) { console.error("journal : " + e); }
}

/* ---------------------------------------------------------------------------
   STOCKAGE — Firestore REST (jeton OAuth du script : contourne les règles,
   donc réservé au serveur) ou stockage en mémoire pour les tests.
   --------------------------------------------------------------------------- */
function agStore_() { return AG_STORE || (AG_STORE = agFirestoreStore_()); }

function agVersFs_(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(agVersFs_) } };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "object") {
    const fields = {};
    Object.keys(v).forEach(k => { if (v[k] !== undefined) fields[k] = agVersFs_(v[k]); });
    return { mapValue: { fields: fields } };
  }
  return { stringValue: String(v) };
}
function agDepuisFs_(v) {
  if (!v || "nullValue" in v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("timestampValue" in v) return new Date(v.timestampValue);
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(agDepuisFs_);
  if ("mapValue" in v) {
    const o = {}, f = v.mapValue.fields || {};
    Object.keys(f).forEach(k => o[k] = agDepuisFs_(f[k]));
    return o;
  }
  if ("referenceValue" in v) return v.referenceValue;
  if ("geoPointValue" in v) return v.geoPointValue;
  return null;
}
function agDocVersJs_(doc) {
  const o = {};
  Object.keys(doc.fields || {}).forEach(k => o[k] = agDepuisFs_(doc.fields[k]));
  o.id = doc.name.split("/").pop();
  return o;
}

function agFirestoreStore_() {
  const base = "https://firestore.googleapis.com/v1/projects/" + AG_PROJET + "/databases/(default)/documents";
  function req(methode, url, corps) {
    const opts = { method: methode, muteHttpExceptions: true, headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() } };
    if (corps) { opts.contentType = "application/json"; opts.payload = JSON.stringify(corps); }
    const res = UrlFetchApp.fetch(url, opts);
    const code = res.getResponseCode();
    if (code === 404) return null;
    if (code >= 300) throw new Error("Firestore " + methode + " " + code + " : " + agTronque_(res.getContentText(), 400));
    return JSON.parse(res.getContentText() || "{}");
  }
  function champs(obj) { const f = {}; Object.keys(obj).forEach(k => { if (k !== "id" && obj[k] !== undefined) f[k] = agVersFs_(obj[k]); }); return f; }
  function masque(obj) { return Object.keys(obj).filter(k => k !== "id" && obj[k] !== undefined).map(k => "updateMask.fieldPaths=" + encodeURIComponent("`" + k + "`")).join("&"); }
  const OPS = { "==": "EQUAL", "<": "LESS_THAN", "<=": "LESS_THAN_OR_EQUAL", ">": "GREATER_THAN", ">=": "GREATER_THAN_OR_EQUAL", "in": "IN" };
  return {
    get: function (chemin) { const d = req("get", base + "/" + chemin); return d ? agDocVersJs_(d) : null; },
    create: function (collection, obj, id) {
      const url = base + "/" + collection + (id ? "?documentId=" + encodeURIComponent(id) : "");
      return req("post", url, { fields: champs(obj) }).name.split("/").pop();
    },
    set: function (chemin, obj) { req("patch", base + "/" + chemin, { fields: champs(obj) }); },
    patch: function (chemin, obj) { req("patch", base + "/" + chemin + "?" + masque(obj), { fields: champs(obj) }); },
    /* where : [[champ, op, valeur]] ; parent : chemin du document parent (sous-collections) ;
       champs : liste des champs à lire (masque : ne jamais lire plus que nécessaire). */
    query: function (collection, options) {
      options = options || {};
      const parties = collection.split("/");
      const idColl = parties.pop();
      const parent = parties.length ? "/" + parties.join("/") : "";
      const q = { from: [{ collectionId: idColl }] };
      const filtres = (options.where || []).map(w => ({ fieldFilter: { field: { fieldPath: w[0] }, op: OPS[w[1]], value: agVersFs_(w[2]) } }));
      if (filtres.length === 1) q.where = filtres[0];
      if (filtres.length > 1) q.where = { compositeFilter: { op: "AND", filters: filtres } };
      if (options.orderBy) q.orderBy = [{ field: { fieldPath: options.orderBy[0] }, direction: options.orderBy[1] === "desc" ? "DESCENDING" : "ASCENDING" }];
      if (options.limit) q.limit = options.limit;
      if (options.champs) q.select = { fields: options.champs.map(c => ({ fieldPath: c })) };
      const rep = req("post", base + parent + ":runQuery", { structuredQuery: q }) || [];
      return rep.filter(r => r.document).map(r => agDocVersJs_(r.document));
    }
  };
}

/* ---------------------------------------------------------------------------
   CONFIGURATION ET COÛTS
   --------------------------------------------------------------------------- */
function agConfig_() {
  const c = agStore_().get("agenceConfig/global") || {};
  const cfg = Object.assign({}, AG_CONFIG_DEFAUT, c);
  cfg.autonomie = Object.assign({}, c.autonomie || {});
  cfg.prix = Object.assign({}, AG_PRIX_DEFAUT, c.prix || {});
  return cfg;
}
function agAutonomie_(cfg, agentId) { return cfg.autonomie[agentId] || "standard"; }

function agCouts_(cfg) { return agStore_().get("agenceCouts/" + agMois_(cfg)) || { totalUSD: 0, appels: 0, tokensEntree: 0, tokensSortie: 0, recherchesWeb: 0, parAgent: {} }; }
function agBudgetRestant_(cfg) { return Number(cfg.budgetMensuelUSD || 0) - Number(agCouts_(cfg).totalUSD || 0); }

function agEnregistrerCout_(cfg, agentId, usage, modele) {
  usage = usage || {};
  const prix = cfg.prix[modele] || cfg.prix[cfg.modele] || [0, 0];
  const entree = Number(usage.input_tokens || 0);
  const creation = Number(usage.cache_creation_input_tokens || 0);
  const lecture = Number(usage.cache_read_input_tokens || 0);
  const sortie = Number(usage.output_tokens || 0);
  const recherches = Number((usage.server_tool_use || {}).web_search_requests || 0);
  const cout = (entree * prix[0] + creation * prix[0] * 1.25 + lecture * prix[0] * 0.1 + sortie * prix[1]) / 1e6 + recherches * AG_PRIX_RECHERCHE_WEB;
  /* Pas de verrou ici : tout appel au modèle a lieu pendant agenceHorloge ou agenceAction_,
     qui détiennent déjà le verrou du script (LockService n'est pas réentrant). */
  {
    const c = agCouts_(cfg);
    const pa = c.parAgent || {};
    pa[agentId] = Math.round((Number(pa[agentId] || 0) + cout) * 1e6) / 1e6;
    agStore_().set("agenceCouts/" + agMois_(cfg), {
      mois: agMois_(cfg), totalUSD: Math.round((Number(c.totalUSD || 0) + cout) * 1e6) / 1e6,
      appels: Number(c.appels || 0) + 1, tokensEntree: Number(c.tokensEntree || 0) + entree + creation + lecture,
      tokensSortie: Number(c.tokensSortie || 0) + sortie, recherchesWeb: Number(c.recherchesWeb || 0) + recherches,
      parAgent: pa, alerteBudget: c.alerteBudget || false, maj: agMaintenant_()
    });
  }
  return cout;
}

function AgErreurBudget_(message) { const e = new Error(message); e.budget = true; return e; }

/* ---------------------------------------------------------------------------
   APPEL AU MODÈLE (HTTP brut : Apps Script n'a pas de SDK Anthropic)
   --------------------------------------------------------------------------- */
function agClaude_(cfg, agentId, requete) {
  if (cfg.pause) throw new Error("Agence en pause.");
  if (agBudgetRestant_(cfg) <= 0) {
    const c = agCouts_(cfg);
    if (!c.alerteBudget) {
      agStore_().patch("agenceCouts/" + agMois_(cfg), { alerteBudget: true });
      agJournal_("budget", "Budget mensuel atteint : les agents s'arrêtent jusqu'au mois prochain ou jusqu'à une hausse du budget.", { budget: cfg.budgetMensuelUSD, consomme: c.totalUSD });
    }
    throw AgErreurBudget_("Budget mensuel IA atteint (" + cfg.budgetMensuelUSD + " USD).");
  }
  const cle = agProp_("ANTHROPIC_API_KEY", "");
  if (!cle) throw new Error("Propriété du script ANTHROPIC_API_KEY manquante : aucun agent ne peut travailler.");
  const corps = {
    model: cfg.modele,
    max_tokens: requete.maxTokens || cfg.maxTokens,
    system: requete.system,
    messages: requete.messages,
    thinking: { type: "adaptive" },
    output_config: { effort: requete.effort || cfg.effort },
    cache_control: { type: "ephemeral" },
    fallbacks: "default"
  };
  if (requete.tools && requete.tools.length) { corps.tools = requete.tools; corps.tool_choice = { type: "auto" }; }
  const options = {
    method: "post", contentType: "application/json", muteHttpExceptions: true,
    headers: { "x-api-key": cle, "anthropic-version": AG_API_VERSION, "anthropic-beta": AG_API_BETA },
    payload: JSON.stringify(corps)
  };
  let dernier = "";
  for (let essai = 0; essai < 3; essai++) {
    const res = UrlFetchApp.fetch(AG_API_URL, options);
    const code = res.getResponseCode();
    const texte = res.getContentText();
    if (code === 200) {
      const json = JSON.parse(texte);
      json._cout = agEnregistrerCout_(cfg, agentId, json.usage, json.model || cfg.modele);
      return json;
    }
    dernier = code + " " + agTronque_(texte, 300);
    if (code === 429 || code === 529 || code >= 500) { Utilities.sleep(2000 * Math.pow(2, essai)); continue; }
    break;
  }
  throw new Error("API Claude : " + dernier);
}

/* ---------------------------------------------------------------------------
   OUTILS DES AGENTS
   --------------------------------------------------------------------------- */
const AG_OUTILS = {
  lire_plateforme: {
    description: "Lit des données RÉELLES de la plateforme et de l'agence (lecture seule, agrégats sans données personnelles). sujet : synthese (élèves par niveau et statut, inscriptions récentes, programme, ressources, parcours publiés), programme (calendrier pédagogique 2026-2027 par niveau), missions (missions ouvertes de l'agence), documents (derniers livrables), document (contenu d'un livrable, avec id), memoire_collective, couts (consommation IA du mois).",
    schema: { type: "object", properties: { sujet: { type: "string", enum: ["synthese", "programme", "missions", "documents", "document", "memoire_collective", "couts"] }, id: { type: "string" } }, required: ["sujet"], additionalProperties: false }
  },
  lire_code: {
    description: "Lit le code source public de la plateforme sur GitHub (lecture seule). Sans chemin : liste des fichiers. Avec chemin (ex. js/15-navigation.js) : contenu, éventuellement limité aux lignes debut..fin.",
    schema: { type: "object", properties: { chemin: { type: "string" }, debut: { type: "integer" }, fin: { type: "integer" } }, additionalProperties: false }
  },
  mesurer_site: {
    description: "Mesure RÉELLEMENT une page du site public (statut HTTP, temps de réponse serveur, poids HTML, titre, méta description, langue, viewport, canonique, nombre de scripts et feuilles de style, robots.txt, sitemap.xml). La mesure est enregistrée comme document (preuve) et son identifiant est renvoyé.",
    schema: { type: "object", properties: { chemin: { type: "string", description: "Chemin relatif au site, ex. « » pour l'accueil ou « lien.html »" } }, additionalProperties: false }
  },
  creer_document: {
    description: "Crée un livrable (brouillon) dans la bibliothèque de l'agence. Renvoie son identifiant, utilisable comme preuve. type : lecon, exercice, examen, article, guide, faq, audit, rapport, correctif, maquette, publication_sociale, newsletter, etude, plan, compte_rendu, autre.",
    schema: { type: "object", properties: {
      titre: { type: "string" }, type: { type: "string", enum: ["lecon", "exercice", "examen", "article", "guide", "faq", "audit", "rapport", "correctif", "maquette", "publication_sociale", "newsletter", "etude", "plan", "compte_rendu", "autre"] },
      contenu: { type: "string", description: "Markdown, au plus ~1500 mots par appel." },
      niveau: { type: "string", enum: ["", "A0", "A1", "A2", "B1", "B2", "C1", "C2"] },
      competence: { type: "string", enum: ["", "comprehension_orale", "comprehension_ecrite", "production_orale", "production_ecrite", "interaction", "mediation", "grammaire", "vocabulaire", "phonetique", "culture"] },
      seo: { type: "object", properties: { titre: { type: "string" }, description: { type: "string" }, motsCles: { type: "array", items: { type: "string" } } }, additionalProperties: false }
    }, required: ["titre", "type", "contenu"], additionalProperties: false }
  },
  ajouter_section: {
    description: "Ajoute une section à la fin d'un document que tu as créé pendant cette mission.",
    schema: { type: "object", properties: { document_id: { type: "string" }, contenu: { type: "string" } }, required: ["document_id", "contenu"], additionalProperties: false }
  },
  terminer_mission: {
    description: "Termine la mission en cours. preuves : identifiants de documents créés pendant CETTE mission (obligatoire, au moins un). Le livrable passe ensuite en vérification (ou en attente de validation du directeur).",
    schema: { type: "object", properties: { resume: { type: "string" }, preuves: { type: "array", items: { type: "string" } }, resultats_mesurables: { type: "string" } }, required: ["resume", "preuves"], additionalProperties: false }
  },
  bloquer_mission: {
    description: "Déclare la mission bloquée (accès manquant, information indispensable, impossibilité). Explique précisément ce qu'il faut pour la débloquer.",
    schema: { type: "object", properties: { raison: { type: "string" }, acces_manquant: { type: "string" } }, required: ["raison"], additionalProperties: false }
  },
  proposer_idee: {
    description: "Propose une idée argumentée au directeur (elle arrive dans le centre de validation). Notes de 1 (faible) à 5 (fort).",
    schema: { type: "object", properties: {
      titre: { type: "string" }, argumentaire: { type: "string" },
      impact: { type: "integer", minimum: 1, maximum: 5 }, cout: { type: "integer", minimum: 1, maximum: 5 }, difficulte: { type: "integer", minimum: 1, maximum: 5 },
      urgence: { type: "integer", minimum: 1, maximum: 5 }, valeur_pedagogique: { type: "integer", minimum: 1, maximum: 5 }, risques: { type: "string" },
      agent_responsable: { type: "string" }
    }, required: ["titre", "argumentaire", "impact", "cout", "difficulte", "urgence", "valeur_pedagogique", "risques"], additionalProperties: false }
  },
  deleguer_mission: {
    description: "Confie une mission à un collègue (ou à toi-même) selon ses compétences. agent : camille, lucas, ines, sophie, antoine, hugo, emma, lea, nathan, gabriel, jade, adam. type « lecon » déclenche le circuit de validation croisée (Antoine crée, puis Sophie, Emma, Hugo, Inès, Gabriel et Camille relisent).",
    schema: { type: "object", properties: { agent: { type: "string", enum: AG_IDS }, titre: { type: "string" }, description: { type: "string" }, priorite: { type: "integer", minimum: 1, maximum: 3, description: "1 haute, 2 normale, 3 basse" }, type: { type: "string", enum: ["standard", "lecon"] } }, required: ["agent", "titre", "description"], additionalProperties: false }
  },
  demander_validation: {
    description: "Demande l'autorisation du directeur pour une action sensible que tu ne peux pas faire seul (production, suppression, dépense, publication externe, e-mail, tarifs, données personnelles, transformation majeure). La mission passe « en attente de validation ».",
    schema: { type: "object", properties: { categorie: { type: "string", enum: ["production", "suppression", "depense", "publication_externe", "email", "tarifs", "donnees_personnelles", "transformation_majeure", "publication_contenu"] }, titre: { type: "string" }, details: { type: "string" }, document_id: { type: "string" } }, required: ["categorie", "titre", "details"], additionalProperties: false }
  },
  memoriser: {
    description: "Enregistre une note durable : portee « individuelle » (ta mémoire professionnelle) ou « collective » (mémoire de toute l'équipe).",
    schema: { type: "object", properties: { note: { type: "string" }, portee: { type: "string", enum: ["individuelle", "collective"] } }, required: ["note", "portee"], additionalProperties: false }
  },
  envoyer_message: {
    description: "Écrit dans la messagerie interne : à un collègue (son identifiant), à un département (dept-direction, dept-tech, dept-pedagogie, dept-marketing, dept-creation, dept-data), à toute l'équipe (equipe) ou au directeur (directeur).",
    schema: { type: "object", properties: { destinataire: { type: "string" }, texte: { type: "string" } }, required: ["destinataire", "texte"], additionalProperties: false }
  },
  avis_relecture: {
    description: "Rend ton avis sur le document en relecture (circuit de validation croisée). verdict : valide (étape suivante) ou corrections (retour à l'auteur avec tes commentaires précis).",
    schema: { type: "object", properties: { verdict: { type: "string", enum: ["valide", "corrections"] }, commentaires: { type: "string" } }, required: ["verdict", "commentaires"], additionalProperties: false }
  },
  organiser_reunion: {
    description: "Organise une réunion de toute l'équipe dans la salle de conférence (démarre au prochain passage du moteur).",
    schema: { type: "object", properties: { objet: { type: "string" } }, required: ["objet"], additionalProperties: false }
  }
};
/* Moindre privilège : chaque agent n'a que les outils dont son rôle a besoin. */
const AG_OUTILS_BASE = ["lire_plateforme", "creer_document", "ajouter_section", "terminer_mission", "bloquer_mission", "proposer_idee", "deleguer_mission", "demander_validation", "memoriser", "envoyer_message"];
const AG_OUTILS_PLUS = {
  camille: ["organiser_reunion"],
  lucas: ["lire_code", "mesurer_site"], gabriel: ["lire_code", "mesurer_site"],
  ines: ["lire_code", "mesurer_site"], hugo: ["lire_code", "mesurer_site"], nathan: ["mesurer_site"]
};
function agOutilsDe_(agentId, mode, cfg, mission) {
  let noms = AG_OUTILS_BASE.concat(AG_OUTILS_PLUS[agentId] || []);
  if (mode === "chat") noms = noms.filter(n => ["terminer_mission", "bloquer_mission", "ajouter_section", "creer_document"].indexOf(n) < 0);
  if (mode === "relecture") noms = ["lire_plateforme", "avis_relecture", "memoriser", "envoyer_message"].concat(agentId === "lucas" || agentId === "gabriel" ? ["lire_code"] : []);
  if (agAutonomie_(cfg, agentId) === "observation") noms = noms.filter(n => n !== "deleguer_mission");
  const outils = noms.map(n => ({ name: n, description: AG_OUTILS[n].description, input_schema: AG_OUTILS[n].schema }));
  if (cfg.rechercheWeb && mode !== "relecture") outils.push({ type: "web_search_20260318", name: "web_search", max_uses: 5 });
  return outils;
}

/* ---- Exécution d'un outil ---- */
function agExecuterOutil_(ctx, nom, entree) {
  const st = agStore_();
  const m = ctx.mission;
  const permis = (ctx.outils || []).some(o => o.name === nom);
  if (!permis) throw new Error("Outil non autorisé pour ce rôle : " + nom);
  switch (nom) {
    case "lire_plateforme": return agLirePlateforme_(entree.sujet, entree.id, ctx.cfg);
    case "lire_code": return agLireCode_(ctx.cfg, entree.chemin, entree.debut, entree.fin);
    case "mesurer_site": {
      const mesure = agMesurerSite_(ctx.cfg, entree.chemin || "");
      const id = st.create("agenceDocuments", {
        titre: "Mesure du site — /" + (entree.chemin || ""), type: "mesure", agent: ctx.agentId, mission: m ? m.id : "",
        contenu: "```json\n" + JSON.stringify(mesure, null, 2) + "\n```", statut: "mesure", creeLe: agMaintenant_(), majLe: agMaintenant_()
      });
      if (ctx.documents) ctx.documents.push(id);
      agStats_(ctx.agentId, "documents", 1);
      return { document_id: id, mesure: mesure };
    }
    case "creer_document": {
      if (!String(entree.contenu || "").trim()) throw new Error("Contenu vide.");
      const id = st.create("agenceDocuments", {
        titre: agTronque_(entree.titre, 200), type: entree.type, agent: ctx.agentId, mission: m ? m.id : "",
        contenu: agTronque_(entree.contenu, 120000), niveau: entree.niveau || "", competence: entree.competence || "",
        seo: entree.seo || null, statut: "brouillon", relectures: [], creeLe: agMaintenant_(), majLe: agMaintenant_()
      });
      if (ctx.documents) ctx.documents.push(id);
      agStats_(ctx.agentId, "documents", 1);
      agJournal_("document", ctx.nom + " a créé « " + entree.titre + " »", { document: id, mission: m ? m.id : "" }, ctx.agentId);
      return { document_id: id, ok: true };
    }
    case "ajouter_section": {
      const d = st.get("agenceDocuments/" + entree.document_id);
      if (!d || d.agent !== ctx.agentId || (m && d.mission !== m.id)) throw new Error("Document introuvable ou créé hors de cette mission.");
      st.patch("agenceDocuments/" + d.id, { contenu: agTronque_(d.contenu + "\n\n" + entree.contenu, 240000), majLe: agMaintenant_() });
      return { ok: true, taille: (d.contenu + entree.contenu).length };
    }
    case "terminer_mission": return agTerminer_(ctx, entree);
    case "bloquer_mission": {
      if (!m) throw new Error("Aucune mission en cours.");
      agMajMission_(m.id, { statut: "bloquee", blocage: agTronque_(entree.raison, 2000), accesManquant: entree.acces_manquant || "" });
      ctx.fin = "bloquee";
      agJournal_("blocage", ctx.nom + " est bloqué(e) : " + entree.raison, entree, ctx.agentId);
      return { ok: true };
    }
    case "proposer_idee": {
      const resp = AG_AGENTS[entree.agent_responsable] ? entree.agent_responsable : ctx.agentId;
      const idee = st.create("agenceMissions", {
        titre: agTronque_(entree.titre, 200), description: agTronque_(entree.argumentaire, 4000), agent: resp, statut: "idees",
        priorite: 2, source: ctx.agentId, type: "standard", evaluation: agEval_(entree), creeLe: agMaintenant_(), majLe: agMaintenant_(), preuves: []
      });
      st.create("agenceValidations", {
        type: "idee", categorie: "idee", titre: agTronque_(entree.titre, 200), details: agTronque_(entree.argumentaire, 4000),
        demandeur: ctx.agentId, mission: idee, evaluation: agEval_(entree), statut: "en_attente", reunion: ctx.reunionId || "", creeLe: agMaintenant_()
      });
      agStats_(ctx.agentId, "idees", 1);
      return { ok: true, mission_id: idee };
    }
    case "deleguer_mission": {
      if (ctx.delegations >= 3) throw new Error("Limite de 3 délégations par mission atteinte.");
      if (m && (m.profondeur || 0) >= 3) throw new Error("Chaîne de délégation trop longue : traite toi-même ou demande à Camille.");
      if (agNbMissionsCreeesAujourdhui_(ctx.cfg) >= ctx.cfg.missionsParJourMax * 3) throw new Error("Plafond quotidien de nouvelles missions atteint.");
      ctx.delegations = (ctx.delegations || 0) + 1;
      const id = agCreerMission_({
        titre: entree.titre, description: entree.description, agent: entree.agent, priorite: entree.priorite || 2,
        source: ctx.agentId, type: entree.type === "lecon" ? "lecon" : "standard", parent: m ? m.id : "", profondeur: m ? (m.profondeur || 0) + 1 : 0
      });
      return { ok: true, mission_id: id };
    }
    case "demander_validation": {
      const doc = entree.document_id ? st.get("agenceDocuments/" + entree.document_id) : null;
      const v = st.create("agenceValidations", {
        type: "action", categorie: entree.categorie, titre: agTronque_(entree.titre, 200), details: agTronque_(entree.details, 6000),
        document: doc ? doc.id : "", demandeur: ctx.agentId, mission: m ? m.id : "", statut: "en_attente", reunion: ctx.reunionId || "", creeLe: agMaintenant_()
      });
      if (m) { agMajMission_(m.id, { statut: "validation", validation: v }); ctx.fin = "validation"; }
      agJournal_("validation", ctx.nom + " demande une validation : " + entree.titre, { categorie: entree.categorie }, ctx.agentId);
      return { ok: true, validation_id: v };
    }
    case "memoriser": return agMemoriser_(ctx.agentId, entree.note, entree.portee);
    case "envoyer_message": return agPosterMessage_(entree.destinataire === "directeur" ? ctx.agentId : entree.destinataire, ctx.agentId, entree.texte, { pourDirecteur: entree.destinataire === "directeur" });
    case "avis_relecture": return agAvisRelecture_(ctx, entree);
    case "organiser_reunion": return { ok: true, reunion_id: agCreerReunion_(ctx.cfg, "extra", entree.objet) };
  }
  throw new Error("Outil inconnu : " + nom);
}

function agEval_(e) {
  const ev = { impact: e.impact, cout: e.cout, difficulte: e.difficulte, urgence: e.urgence, valeurPedagogique: e.valeur_pedagogique, risques: agTronque_(e.risques, 1000) };
  /* Score indicatif : bénéfices (impact, urgence, valeur) moins efforts (coût, difficulté). */
  ev.score = (e.impact * 2 + e.urgence + e.valeur_pedagogique * 2) - (e.cout + e.difficulte);
  return ev;
}

/* ---------------------------------------------------------------------------
   LECTURES RÉELLES
   --------------------------------------------------------------------------- */
function agLirePlateforme_(sujet, id, cfg) {
  const st = agStore_();
  if (sujet === "synthese") return agSynthesePlateforme_();
  if (sujet === "programme") {
    const sem = st.query("programmeSemaines", { limit: 60 });
    return { semaines: sem.map(s => ({ id: s.id, titre: s.titre || s.theme || "", debut: s.debut || "", niveaux: s.niveaux ? Object.keys(s.niveaux).reduce((o, n) => { const L = s.niveaux[n] || {}; o[n] = { communication: L.communication || "", grammaire: L.grammaire || "", vocabulaire: L.vocabulaire || "" }; return o; }, {}) : {} })).slice(0, 60) };
  }
  if (sujet === "missions") {
    const ouvertes = ["idees", "a_faire", "en_cours", "verification", "validation", "bloquee"];
    return { missions: st.query("agenceMissions", { where: [["statut", "in", ouvertes]], limit: 200 }).map(m => ({ id: m.id, titre: m.titre, agent: m.agent, statut: m.statut, priorite: m.priorite, type: m.type })) };
  }
  if (sujet === "documents") return { documents: st.query("agenceDocuments", { orderBy: ["creeLe", "desc"], limit: 40, champs: ["titre", "type", "agent", "statut", "niveau", "competence", "creeLe"] }).map(d => ({ id: d.id, titre: d.titre, type: d.type, agent: d.agent, statut: d.statut, niveau: d.niveau, competence: d.competence })) };
  if (sujet === "document") {
    const d = id && st.get("agenceDocuments/" + id);
    if (!d) throw new Error("Document introuvable.");
    return { id: d.id, titre: d.titre, type: d.type, agent: d.agent, statut: d.statut, niveau: d.niveau, contenu: agTronque_(d.contenu, 60000), relectures: d.relectures || [] };
  }
  if (sujet === "memoire_collective") return { notes: ((st.get("agenceMemoire/collective") || {}).notes || []).slice(-40) };
  if (sujet === "couts") { const c = agCouts_(cfg); return { mois: agMois_(cfg), budgetUSD: cfg.budgetMensuelUSD, consommeUSD: c.totalUSD, appels: c.appels, parAgent: c.parAgent }; }
  throw new Error("Sujet inconnu.");
}

/* Agrégats uniquement : les champs nominatifs des élèves ne sont jamais lus (masque). */
function agSynthesePlateforme_() {
  const st = agStore_();
  const res = { genereLe: agMaintenant_().toISOString(), sources: {}, indisponible: {} };
  try {
    const eleves = st.query("eleves", { champs: ["niveau", "status", "createdAt"], limit: 2000 });
    const parNiveau = {}, parStatut = {};
    let recents7 = 0, recents30 = 0;
    const t = Date.now();
    eleves.forEach(e => {
      parNiveau[e.niveau || "sans niveau"] = (parNiveau[e.niveau || "sans niveau"] || 0) + 1;
      parStatut[e.status || "inconnu"] = (parStatut[e.status || "inconnu"] || 0) + 1;
      if (e.createdAt instanceof Date) { const j = (t - e.createdAt.getTime()) / 864e5; if (j <= 7) recents7++; if (j <= 30) recents30++; }
    });
    res.eleves = { total: eleves.length, parNiveau: parNiveau, parStatut: parStatut, inscriptions7j: recents7, inscriptions30j: recents30 };
    res.sources.eleves = "Firestore eleves (niveau, status, createdAt uniquement)";
  } catch (e) { res.indisponible.eleves = String(e.message || e); }
  try {
    const fiches = st.query("programmeFiches", { champs: ["niveau"], limit: 1000 });
    const pn = {}; fiches.forEach(f => pn[f.niveau || "?"] = (pn[f.niveau || "?"] || 0) + 1);
    res.programme = { fiches: fiches.length, fichesParNiveau: pn };
    const pub = st.query("programmeEleve", { champs: ["publie"], limit: 500 });
    res.programme.parcoursElevePublies = pub.filter(p => p.publie === true).length;
    res.programme.parcoursEleveTotal = pub.length;
  } catch (e) { res.indisponible.programme = String(e.message || e); }
  try {
    const r = st.query("ressources", { champs: ["publie", "niveaux", "type"], limit: 1000 });
    res.ressources = { total: r.length, publiees: r.filter(x => x.publie !== false).length };
  } catch (e) { res.indisponible.ressources = String(e.message || e); }
  res.indisponible.trafic = "Fréquentation du site : Google Analytics ou Matomo non connecté.";
  res.indisponible.seo = "Positions et clics : Google Search Console non connectée.";
  res.indisponible.progressionApprenants = "Taux de réussite détaillés : non agrégés côté serveur (données élèves personnelles non lues par l'agence).";
  return res;
}

function agLireCode_(cfg, chemin, debut, fin) {
  const depot = cfg.depotGithub;
  const jeton = agProp_("GITHUB_TOKEN", "");
  const entetes = jeton ? { Authorization: "Bearer " + jeton } : {};
  if (!chemin) {
    const r = UrlFetchApp.fetch("https://api.github.com/repos/" + depot + "/git/trees/main?recursive=1", { muteHttpExceptions: true, headers: entetes });
    if (r.getResponseCode() !== 200) throw new Error("GitHub " + r.getResponseCode() + " (ajoute GITHUB_TOKEN en lecture seule si la limite anonyme est atteinte).");
    return { fichiers: (JSON.parse(r.getContentText()).tree || []).filter(x => x.type === "blob").map(x => x.path + " (" + x.size + " o)") };
  }
  if (/\.\.|^\//.test(chemin)) throw new Error("Chemin invalide.");
  const r = UrlFetchApp.fetch("https://raw.githubusercontent.com/" + depot + "/main/" + chemin.split("/").map(encodeURIComponent).join("/"), { muteHttpExceptions: true, headers: entetes });
  if (r.getResponseCode() !== 200) throw new Error("Fichier introuvable (" + r.getResponseCode() + ").");
  let lignes = r.getContentText().split("\n");
  const total = lignes.length;
  const a = Math.max(1, debut || 1), b = Math.min(total, fin || Math.min(total, a + 599));
  lignes = lignes.slice(a - 1, b).map((l, i) => (a + i) + "\t" + l);
  return { chemin: chemin, lignesTotal: total, debut: a, fin: b, contenu: agTronque_(lignes.join("\n"), 60000) };
}

function agMesurerSite_(cfg, chemin) {
  if (/^[a-z]+:|\.\.|^\/\//i.test(chemin)) throw new Error("Seul le site configuré peut être mesuré.");
  const base = cfg.siteUrl.replace(/\/?$/, "/");
  const url = base + chemin.replace(/^\//, "");
  const t0 = Date.now();
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
  const ms = Date.now() - t0;
  const html = r.getContentText();
  const m = (re) => { const x = html.match(re); return x ? x[1].trim() : null; };
  const existe = (p) => { try { return UrlFetchApp.fetch(base.replace(/\/[^/]*\/$/, "/").replace(/\/$/, "") + p, { muteHttpExceptions: true }).getResponseCode(); } catch (e) { return "erreur"; } };
  return {
    url: url, mesureLe: agMaintenant_().toISOString(), statutHttp: r.getResponseCode(), tempsReponseServeurMs: ms,
    poidsHtmlOctets: html.length, titre: m(/<title[^>]*>([^<]*)<\/title>/i),
    metaDescription: m(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i),
    langue: m(/<html[^>]+lang=["']([^"']+)["']/i), viewport: /<meta[^>]+name=["']viewport["']/i.test(html),
    canonique: m(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i),
    h1: (html.match(/<h1[\s>]/gi) || []).length, scripts: (html.match(/<script[\s>]/gi) || []).length,
    feuillesDeStyle: (html.match(/<link[^>]+rel=["']stylesheet["']/gi) || []).length,
    donneesStructurees: /application\/ld\+json/i.test(html),
    robotsTxt: existe("/robots.txt"), sitemapXml: existe("/sitemap.xml"),
    limites: "Temps mesuré depuis les serveurs Google (pas un Core Web Vital) ; le contenu généré par JavaScript n'est pas exécuté."
  };
}

/* ---------------------------------------------------------------------------
   MISSIONS
   --------------------------------------------------------------------------- */
function agCreerMission_(o) {
  if (!AG_AGENTS[o.agent]) throw new Error("Agent inconnu : " + o.agent);
  const id = agStore_().create("agenceMissions", {
    titre: agTronque_(o.titre, 200), description: agTronque_(o.description || "", 6000), agent: o.agent,
    statut: o.statut || "a_faire", priorite: o.priorite || 2, source: o.source || "camille", type: o.type || "standard",
    parent: o.parent || "", profondeur: o.profondeur || 0, documentCible: o.documentCible || "", circuitEtape: o.circuitEtape == null ? -1 : o.circuitEtape,
    auteurLecon: o.auteurLecon || "", routine: o.routine || "", progression: 0, tentatives: 0, preuves: [],
    creeLe: agMaintenant_(), majLe: agMaintenant_()
  });
  agJournal_("mission", "Nouvelle mission pour " + AG_AGENTS[o.agent].nom + " : " + o.titre, { mission: id, source: o.source }, o.source);
  return id;
}
function agMajMission_(id, patch) { patch.majLe = agMaintenant_(); agStore_().patch("agenceMissions/" + id, patch); }
function agNbMissionsCreeesAujourdhui_(cfg) {
  const debut = new Date(Date.now() - 864e5);
  return agStore_().query("agenceMissions", { where: [["creeLe", ">=", debut]], champs: ["agent"], limit: 500 }).length;
}

function agTerminer_(ctx, entree) {
  const m = ctx.mission;
  if (!m) throw new Error("Aucune mission en cours.");
  const preuves = (entree.preuves || []).filter(p => (ctx.documents || []).indexOf(p) >= 0);
  if (!preuves.length) throw new Error("Refusé : aucune preuve valide. Les preuves doivent être des documents créés pendant cette mission (creer_document ou mesurer_site).");
  const autonomie = agAutonomie_(ctx.cfg, ctx.agentId);
  let statut = "verification";
  if (m.source === "directeur" || autonomie === "observation") statut = "validation";
  else if (autonomie === "etendue" && m.type !== "lecon") statut = "termine";
  const patch = { statut: statut, preuves: preuves, resultat: agTronque_(entree.resume, 4000), resultatsMesurables: agTronque_(entree.resultats_mesurables || "", 2000), progression: statut === "termine" ? 100 : 90, termineLe: agMaintenant_() };
  /* Révision demandée pendant le circuit : la nouvelle version repart à l'étape qui l'a demandée. */
  if (m.type === "revision") {
    patch.statut = "termine"; patch.progression = 100;
    agStore_().patch("agenceDocuments/" + preuves[0], { statut: "en_relecture", versionDe: m.documentCible || "", relectures: ((agStore_().get("agenceDocuments/" + m.documentCible) || {}).relectures || []), majLe: agMaintenant_() });
    agStore_().patch("agenceDocuments/" + m.documentCible, { statut: "remplace", remplacePar: preuves[0], majLe: agMaintenant_() });
    const lecon = m.parent ? agStore_().get("agenceMissions/" + m.parent) : null;
    agLancerRelecture_(lecon || { id: m.parent, titre: m.titre }, preuves[0], Math.max(0, m.circuitEtape), m.auteurLecon || ctx.agentId);
    agStats_(ctx.agentId, "missionsTerminees", 1);
  /* Leçon : le circuit de validation croisée démarre (Sophie, Emma, Hugo, Inès, Gabriel, Camille). */
  } else if (m.type === "lecon" && m.circuitEtape < 0) {
    patch.statut = "verification"; patch.progression = 40;
    agStore_().patch("agenceDocuments/" + preuves[0], { statut: "en_relecture", majLe: agMaintenant_() });
    agLancerRelecture_(m, preuves[0], 0, ctx.agentId);
  } else if (statut === "validation") {
    agStore_().create("agenceValidations", {
      type: "livrable", categorie: "livrable", titre: "Livrable : " + m.titre, details: agTronque_(entree.resume, 4000),
      document: preuves[0], documents: preuves, demandeur: ctx.agentId, mission: m.id, statut: "en_attente", creeLe: agMaintenant_()
    });
  }
  agMajMission_(m.id, patch);
  if (statut === "termine") agStats_(ctx.agentId, "missionsTerminees", 1);
  ctx.fin = patch.statut;
  agJournal_("mission", ctx.nom + " a livré « " + m.titre + " » (" + preuves.length + " preuve(s)) → " + patch.statut, { mission: m.id, preuves: preuves }, ctx.agentId);
  return { ok: true, statut: patch.statut };
}

function agLancerRelecture_(missionLecon, documentId, etape, auteur) {
  const relecteur = AG_CIRCUIT_LECON[etape];
  return agCreerMission_({
    titre: "Relecture (" + (etape + 1) + "/" + AG_CIRCUIT_LECON.length + ") : " + missionLecon.titre.replace(/^Relecture.*?: /, ""),
    description: "Vérifie " + AG_CIRCUIT_ROLES[relecteur] + " du document " + documentId + ". Lis-le avec lire_plateforme (sujet document), puis rends ton avis avec avis_relecture.",
    agent: relecteur, priorite: 1, source: "circuit", type: "relecture", parent: missionLecon.id, documentCible: documentId, circuitEtape: etape, auteurLecon: auteur
  });
}

function agAvisRelecture_(ctx, entree) {
  const m = ctx.mission;
  if (!m || m.type !== "relecture") throw new Error("Pas de relecture en cours.");
  const st = agStore_();
  const doc = st.get("agenceDocuments/" + m.documentCible);
  if (!doc) throw new Error("Document introuvable.");
  const relectures = (doc.relectures || []).concat([{ agent: ctx.agentId, verdict: entree.verdict, commentaires: agTronque_(entree.commentaires, 4000), le: agMaintenant_() }]);
  st.patch("agenceDocuments/" + doc.id, { relectures: relectures, majLe: agMaintenant_() });
  /* La preuve de la relecture est l'avis daté, enregistré dans le document relu. */
  agMajMission_(m.id, { statut: "termine", progression: 100, preuves: [doc.id], resultat: entree.verdict + " — " + agTronque_(entree.commentaires, 3000), termineLe: agMaintenant_() });
  agStats_(ctx.agentId, "missionsTerminees", 1);
  ctx.fin = "termine";
  const lecon = m.parent ? st.get("agenceMissions/" + m.parent) : null;
  if (entree.verdict === "corrections") {
    st.patch("agenceDocuments/" + doc.id, { statut: "corrections", majLe: agMaintenant_() });
    agCreerMission_({
      titre: "Corrections demandées par " + AG_AGENTS[ctx.agentId].nom + " : " + doc.titre, agent: m.auteurLecon || doc.agent, priorite: 1, source: "circuit", type: "revision",
      description: "Révise le document " + doc.id + " selon ces remarques, crée la version corrigée avec creer_document (même titre, suffixe « v2 »), puis termine la mission avec la nouvelle version en preuve.\n\nRemarques :\n" + entree.commentaires,
      parent: m.parent, documentCible: doc.id, circuitEtape: m.circuitEtape, auteurLecon: m.auteurLecon
    });
    if (lecon) agMajMission_(lecon.id, { progression: 40 + Math.round(m.circuitEtape / AG_CIRCUIT_LECON.length * 50) });
    return { ok: true, suite: "corrections renvoyées à l'auteur" };
  }
  const suivante = m.circuitEtape + 1;
  if (suivante < AG_CIRCUIT_LECON.length) {
    agLancerRelecture_(lecon || { id: m.parent, titre: doc.titre }, doc.id, suivante, m.auteurLecon);
    if (lecon) agMajMission_(lecon.id, { progression: 40 + Math.round(suivante / AG_CIRCUIT_LECON.length * 50) });
    return { ok: true, suite: "étape suivante : " + AG_AGENTS[AG_CIRCUIT_LECON[suivante]].nom };
  }
  /* Circuit complet : la publication est soumise au directeur. */
  st.patch("agenceDocuments/" + doc.id, { statut: "a_valider", majLe: agMaintenant_() });
  st.create("agenceValidations", {
    type: "livrable", categorie: "publication_contenu", titre: "Publier la leçon : " + doc.titre,
    details: "Circuit de validation croisée complet (Sophie, Emma, Hugo, Inès, Gabriel, Camille). Votre accord marque la leçon « validée » ; son import dans la plateforme reste une action manuelle (Programme pédagogique › Import).",
    document: doc.id, demandeur: "camille", mission: lecon ? lecon.id : "", statut: "en_attente", creeLe: agMaintenant_()
  });
  if (lecon) agMajMission_(lecon.id, { statut: "validation", progression: 95 });
  return { ok: true, suite: "circuit terminé, publication soumise au directeur" };
}

/* ---------------------------------------------------------------------------
   MÉMOIRE, MESSAGES, STATISTIQUES, STATUTS
   --------------------------------------------------------------------------- */
function agMemoriser_(agentId, note, portee) {
  const st = agStore_();
  const entree = { note: agTronque_(note, 800), par: agentId, le: agMaintenant_() };
  if (portee === "collective") {
    const c = st.get("agenceMemoire/collective") || { notes: [] };
    st.set("agenceMemoire/collective", { notes: (c.notes || []).concat([entree]).slice(-80), maj: agMaintenant_() });
  } else {
    const a = st.get("agenceAgents/" + agentId) || {};
    st.patch("agenceAgents/" + agentId, { memoire: (a.memoire || []).concat([entree]).slice(-60) });
  }
  return { ok: true };
}
function agPosterMessage_(fil, auteur, texte, options) {
  options = options || {};
  const st = agStore_();
  if (!(AG_AGENTS[fil] || fil === "equipe" || /^dept-[a-z]+$/.test(fil) || /^reunion-/.test(fil))) throw new Error("Destinataire inconnu : " + fil);
  st.create("agenceFils/" + fil + "/messages", { auteur: auteur, texte: agTronque_(texte, 8000), ts: agMaintenant_(), pourDirecteur: !!options.pourDirecteur, mission: options.mission || "" });
  st.patch("agenceFils/" + fil, { dernier: agTronque_(texte, 140), dernierAuteur: auteur, maj: agMaintenant_(), nonLuDirecteur: true });
  return { ok: true };
}
function agStats_(agentId, cle, n) {
  const a = agStore_().get("agenceAgents/" + agentId) || {};
  const s = a.stats || {};
  s[cle] = Number(s[cle] || 0) + n;
  agStore_().patch("agenceAgents/" + agentId, { stats: s });
}
function agStatut_(agentId, statut, mission, activite) {
  agStore_().patch("agenceAgents/" + agentId, {
    statut: statut, missionId: mission ? mission.id : "", missionTitre: mission ? mission.titre : "",
    progression: mission ? Number(mission.progression || 0) : 0, activite: agTronque_(activite || "", 200), majLe: agMaintenant_()
  });
}
/* Statut « au repos » déduit des données réelles (pas d'animation inventée). */
function agStatutRepos_(agentId) {
  const st = agStore_();
  const reunion = st.query("agenceReunions", { where: [["statut", "==", "en_cours"]], limit: 1 })[0];
  if (reunion) return agStatut_(agentId, "reunion", null, "Réunion : " + (reunion.titre || ""));
  const val = st.query("agenceValidations", { where: [["demandeur", "==", agentId], ["statut", "==", "en_attente"]], limit: 1 })[0];
  if (val) return agStatut_(agentId, "presente", null, "Attend votre décision : " + val.titre);
  const bloq = st.query("agenceMissions", { where: [["agent", "==", agentId], ["statut", "==", "bloquee"]], limit: 1 })[0];
  if (bloq) return agStatut_(agentId, "bloque", bloq, "Bloqué : " + (bloq.blocage || bloq.titre));
  return agStatut_(agentId, "disponible", null, "");
}

/* ---------------------------------------------------------------------------
   CONTEXTE D'UN AGENT
   --------------------------------------------------------------------------- */
function agSysteme_(agentId, cfg) {
  const a = AG_AGENTS[agentId];
  const fiche = agStore_().get("agenceAgents/" + agentId) || {};
  const memoire = (fiche.memoire || []).slice(-15).map(n => "- " + n.note).join("\n") || "(vide)";
  const collective = ((agStore_().get("agenceMemoire/collective") || {}).notes || []).slice(-15).map(n => "- " + n.note + " (" + n.par + ")").join("\n") || "(vide)";
  const equipe = AG_IDS.map(id => id + " : " + AG_AGENTS[id].nom + ", " + AG_AGENTS[id].role).join("\n");
  const autonomie = agAutonomie_(cfg, agentId);
  return [
    { type: "text", text: AG_REGLES_COMMUNES + "\n\nÉQUIPE :\n" + equipe },
    { type: "text", text: "TU ES " + a.nom + ", " + a.role + ".\n" + a.profil + "\nNiveau d'autonomie accordé par le directeur : " + autonomie + (autonomie === "observation" ? " (tu proposes et rédiges, mais tu ne délègues pas ; tes livrables passent tous par le directeur)." : "") +
      "\n\nTA MÉMOIRE PROFESSIONNELLE :\n" + memoire + "\n\nMÉMOIRE COLLECTIVE :\n" + collective +
      "\n\nAujourd'hui : " + agLocal_(agMaintenant_(), cfg.fuseau, "dd/MM/yyyy HH:mm") + " (" + cfg.fuseau + "). " + AG_JOURS[Number(agLocal_(agMaintenant_(), cfg.fuseau, "u")) % 7] }
  ];
}

/* ---------------------------------------------------------------------------
   EXÉCUTION D'UNE MISSION (boucle d'outils, reprise après interruption)
   --------------------------------------------------------------------------- */
function agExecuterMission_(cfg, mission) {
  const st = agStore_();
  const agentId = mission.agent;
  const mode = mission.type === "relecture" ? "relecture" : "mission";
  const ctx = { cfg: cfg, agentId: agentId, nom: AG_AGENTS[agentId].nom, mission: mission, documents: (mission.documentsCrees || []).slice(), delegations: 0, fin: null };
  ctx.outils = agOutilsDe_(agentId, mode, cfg, mission);
  agMajMission_(mission.id, { statut: "en_cours", verrouJusqua: new Date(Date.now() + AG_VERROU_MS), progression: Math.max(10, mission.progression || 0), demarreLe: mission.demarreLe || agMaintenant_() });
  agStatut_(agentId, "travaille", mission, mission.titre);
  let conv = [];
  try { conv = mission.conversation ? JSON.parse(mission.conversation) : []; } catch (e) { conv = []; }
  if (!conv.length) {
    let brief = "MISSION (" + mission.id + ") : " + mission.titre + "\n\n" + (mission.description || "") + "\n\nPriorité : " + mission.priorite + " · Source : " + mission.source;
    if (mission.noteDirecteur) brief += "\n\nNote du directeur : " + mission.noteDirecteur;
    if (mission.type === "lecon") brief += "\n\nC'est une LEÇON : elle doit comprendre titre, niveau CECRL, objectif pédagogique, objectifs communicatifs, durée estimée, prérequis, situation contextualisée, explication accessible, exemples originaux, vocabulaire, exercices progressifs, corrigés expliqués, activité de production, évaluation finale, fiche de révision, ressources complémentaires et métadonnées SEO (champ seo). Vérifie d'abord avec lire_plateforme (programme, documents) qu'elle n'existe pas déjà.";
    if (mode === "relecture") brief += "\n\nDocument à relire : " + mission.documentCible;
    if (mission.type === "revision") brief += "\n\nDocument d'origine : " + mission.documentCible;
    brief += "\n\nTravaille avec tes outils, puis termine par terminer_mission (avec preuves), bloquer_mission ou demander_validation" + (mode === "relecture" ? " — ici : avis_relecture." : ".");
    conv.push({ role: "user", content: brief });
  }
  let relances = 0;
  for (let etape = 0; etape < AG_ETAPES_MAX && !ctx.fin; etape++) {
    if (agTempsRestant_() < 70000) {
      /* Plus assez de temps : on sauvegarde, la mission reprendra au prochain passage. */
      agMajMission_(mission.id, { statut: "a_faire", conversation: agConvSauvegarde_(conv), documentsCrees: ctx.documents, verrouJusqua: null });
      agStatutRepos_(agentId);
      return "reporte";
    }
    const rep = agClaude_(cfg, agentId, { system: agSysteme_(agentId, cfg), messages: conv, tools: ctx.outils });
    conv.push({ role: "assistant", content: rep.content });
    if (rep.stop_reason === "refusal") {
      agMajMission_(mission.id, { statut: "bloquee", blocage: "Le modèle a refusé cette demande (" + ((rep.stop_details || {}).category || "politique") + ")." });
      ctx.fin = "bloquee"; break;
    }
    if (rep.stop_reason === "pause_turn") { continue; }
    const appels = (rep.content || []).filter(b => b.type === "tool_use");
    if (!appels.length) {
      if (relances++ >= 1) {
        agMajMission_(mission.id, { statut: "bloquee", blocage: "L'agent s'est arrêté sans livrable ni preuve : mission non terminée." });
        ctx.fin = "bloquee"; break;
      }
      conv.push({ role: "user", content: "Tu n'as pas terminé la mission. Utilise terminer_mission avec au moins une preuve, ou bloquer_mission, ou demander_validation." });
      continue;
    }
    const resultats = appels.map(b => {
      try {
        const r = agExecuterOutil_(ctx, b.name, b.input || {});
        return { type: "tool_result", tool_use_id: b.id, content: agTronque_(JSON.stringify(r), 60000) };
      } catch (e) {
        return { type: "tool_result", tool_use_id: b.id, content: String(e.message || e), is_error: true };
      }
    });
    conv.push({ role: "user", content: resultats });
    if (!ctx.fin) {
      const prog = Math.min(85, 10 + (etape + 1) * 10 + ctx.documents.length * 15);
      agMajMission_(mission.id, { conversation: agConvSauvegarde_(conv), documentsCrees: ctx.documents, progression: prog, verrouJusqua: new Date(Date.now() + AG_VERROU_MS), etapes: etape + 1 });
      agStatut_(agentId, "travaille", Object.assign({}, mission, { progression: prog }), mission.titre);
    }
  }
  if (!ctx.fin) {
    agMajMission_(mission.id, { statut: "bloquee", blocage: "Nombre maximal d'étapes atteint sans terminer la mission.", conversation: agConvSauvegarde_(conv), documentsCrees: ctx.documents });
    ctx.fin = "bloquee";
  } else {
    agMajMission_(mission.id, { conversation: "", verrouJusqua: null, documentsCrees: ctx.documents });
  }
  agStatutRepos_(agentId);
  return ctx.fin;
}
function agConvSauvegarde_(conv) {
  let s = JSON.stringify(conv);
  /* Limite d'un document Firestore (1 Mio) : on garde la consigne et la fin. */
  while (s.length > 700000 && conv.length > 3) { conv.splice(1, 2); s = JSON.stringify(conv); }
  return s;
}

/* ---------------------------------------------------------------------------
   MESSAGERIE AVEC LE DIRECTEUR (réponse immédiate ou au prochain passage)
   --------------------------------------------------------------------------- */
function agRepondreFil_(cfg, fil) {
  const st = agStore_();
  const msgs = st.query("agenceFils/" + fil + "/messages", { orderBy: ["ts", "asc"], limit: 400 }).slice(-30);
  const enAttente = msgs.filter(m => m.auteur === "directeur" && !m.traite);
  if (!enAttente.length) { st.patch("agenceFils/" + fil, { enAttente: false }); return []; }
  const dernier = enAttente[enAttente.length - 1];
  const repondant = agChoisirRepondant_(fil, dernier.texte);
  const ctx = { cfg: cfg, agentId: repondant, nom: AG_AGENTS[repondant].nom, mission: null, documents: [], delegations: 0, fin: null };
  ctx.outils = agOutilsDe_(repondant, "chat", cfg, null);
  const conv = [];
  const fils = msgs.map(m => (m.auteur === "directeur" ? "DIRECTEUR" : (AG_AGENTS[m.auteur] || { nom: m.auteur }).nom) + " : " + m.texte).join("\n\n");
  conv.push({ role: "user", content: "Conversation (" + (fil === "equipe" ? "toute l'équipe" : /^dept-/.test(fil) ? "département " + AG_DEPTS[fil.slice(5)] : "messagerie individuelle") + ") :\n\n" + fils +
    "\n\nRéponds au directeur en tant que " + ctx.nom + ". Si sa demande implique un vrai travail, crée la ou les missions correspondantes avec deleguer_mission (à toi-même ou au bon collègue) et dis-le clairement ; ne prétends pas avoir déjà fait le travail. Réponse concise et concrète." });
  agStatut_(repondant, "travaille", null, "Répond au directeur");
  let texte = "";
  try {
    for (let i = 0; i < 4; i++) {
      const rep = agClaude_(cfg, repondant, { system: agSysteme_(repondant, cfg), messages: conv, tools: ctx.outils, maxTokens: 4000 });
      conv.push({ role: "assistant", content: rep.content });
      texte = (rep.content || []).filter(b => b.type === "text").map(b => b.text).join("\n").trim() || texte;
      if (rep.stop_reason === "pause_turn") continue;
      const appels = (rep.content || []).filter(b => b.type === "tool_use");
      if (!appels.length) break;
      conv.push({ role: "user", content: appels.map(b => {
        try { return { type: "tool_result", tool_use_id: b.id, content: agTronque_(JSON.stringify(agExecuterOutil_(ctx, b.name, b.input || {})), 30000) }; }
        catch (e) { return { type: "tool_result", tool_use_id: b.id, content: String(e.message || e), is_error: true }; }
      }) });
    }
  } finally { agStatutRepos_(repondant); }
  agPosterMessage_(fil, repondant, texte || "(Je n'ai pas pu formuler de réponse : consultez le journal.)");
  enAttente.forEach(m => st.patch("agenceFils/" + fil + "/messages/" + m.id, { traite: true }));
  st.patch("agenceFils/" + fil, { enAttente: false });
  return [repondant];
}
function agChoisirRepondant_(fil, texte) {
  if (AG_AGENTS[fil]) return fil;
  const t = String(texte || "").toLowerCase();
  const cite = AG_IDS.find(id => new RegExp("(^|[^a-zà-ÿ])" + AG_AGENTS[id].nom.split(" ")[0].toLowerCase() + "([^a-zà-ÿ]|$)").test(t));
  if (cite) return cite;
  if (/^dept-/.test(fil)) { const d = fil.slice(5); return AG_IDS.find(id => AG_AGENTS[id].dept === d) || "camille"; }
  return "camille";
}

/* ---------------------------------------------------------------------------
   RÉUNIONS
   --------------------------------------------------------------------------- */
function agCreerReunion_(cfg, type, objet) {
  const st = agStore_();
  const enCours = st.query("agenceReunions", { where: [["statut", "in", ["planifiee", "en_cours"]]], limit: 1 })[0];
  if (enCours) return enCours.id;
  const fin = agMaintenant_();
  const debut = new Date(fin.getTime() - 7 * 864e5);
  const id = st.create("agenceReunions", {
    titre: type === "hebdo" ? "Réunion hebdomadaire du " + agLocal_(fin, cfg.fuseau, "dd/MM/yyyy") : "Réunion : " + agTronque_(objet || "", 150),
    type: type, objet: objet || "", statut: "planifiee", ordre: ["camille"].concat(AG_IDS.filter(i => i !== "camille")).concat(["camille:cloture"]),
    index: 0, periodeDebut: debut, periodeFin: fin, creeLe: agMaintenant_(), questionsEnAttente: false
  });
  agJournal_("reunion", "Réunion planifiée : " + objet, { reunion: id }, "camille");
  return id;
}

function agFaitsAgent_(agentId, debut) {
  const st = agStore_();
  const missions = st.query("agenceMissions", { where: [["agent", "==", agentId]], limit: 300 });
  const recentes = missions.filter(m => m.majLe instanceof Date && m.majLe >= debut);
  const docs = st.query("agenceDocuments", { where: [["agent", "==", agentId]], champs: ["titre", "type", "statut", "creeLe", "niveau"], limit: 300 }).filter(d => d.creeLe instanceof Date && d.creeLe >= debut);
  return {
    terminees: recentes.filter(m => m.statut === "termine").map(m => ({ titre: m.titre, preuves: (m.preuves || []).length, resultat: agTronque_(m.resultat, 300) })),
    enCours: missions.filter(m => ["a_faire", "en_cours", "verification"].indexOf(m.statut) >= 0).map(m => m.titre),
    bloquees: missions.filter(m => m.statut === "bloquee").map(m => ({ titre: m.titre, raison: m.blocage })),
    enValidation: missions.filter(m => m.statut === "validation").map(m => m.titre),
    documents: docs.map(d => ({ id: d.id, titre: d.titre, type: d.type, statut: d.statut, niveau: d.niveau })),
    coutMoisUSD: (agCouts_(agConfig_()).parAgent || {})[agentId] || 0
  };
}

/* Avance la réunion tant qu'il reste du temps : une intervention par appel. */
function agAvancerReunion_(cfg, reunion) {
  const st = agStore_();
  const chemin = "agenceReunions/" + reunion.id;
  if (reunion.statut === "planifiee") {
    st.patch(chemin, { statut: "en_cours", debut: agMaintenant_() });
    AG_IDS.forEach(id => agStatut_(id, "reunion", null, "Réunion : " + reunion.titre));
  }
  const debut = reunion.periodeDebut instanceof Date ? reunion.periodeDebut : new Date(Date.now() - 7 * 864e5);
  let index = reunion.index || 0;
  while (index < reunion.ordre.length && agTempsRestant_() > 80000) {
    agRepondreQuestionsReunion_(cfg, reunion);
    const tour = reunion.ordre[index];
    const agentId = tour.split(":")[0];
    const precedentes = st.query(chemin + "/interventions", { orderBy: ["ts", "asc"], limit: 300 }).slice(-14).map(i => (i.auteur === "directeur" ? "DIRECTEUR" : (AG_AGENTS[i.auteur] || {}).nom) + " : " + agTronque_(i.texte, 1200)).join("\n\n");
    let consigne;
    let faits;
    if (tour === "camille" && index === 0) {
      faits = { synthese: agSynthesePlateforme_(), equipe: AG_IDS.reduce((o, id) => { const f = agFaitsAgent_(id, debut); o[id] = { terminees: f.terminees.length, bloquees: f.bloquees.length, documents: f.documents.length }; return o; }, {}), couts: agCouts_(cfg) };
      consigne = "Ouvre la réunion « " + reunion.titre + " »" + (reunion.objet ? " (objet : " + reunion.objet + ")" : "") + " en 6 à 10 lignes : contexte, chiffres RÉELS ci-dessous uniquement, ordre du jour. Faits :\n" + JSON.stringify(faits);
    } else if (tour === "camille:cloture") {
      faits = { validationsEnAttente: st.query("agenceValidations", { where: [["statut", "==", "en_attente"]], limit: 50 }).map(v => v.titre) };
      consigne = "Clôture la réunion : synthèse des décisions demandées, priorités et plan d'action de la semaine prochaine (liste par agent). Tu peux créer les missions décidées avec deleguer_mission (6 au maximum). Faits :\n" + JSON.stringify(faits);
    } else {
      faits = agFaitsAgent_(agentId, debut);
      consigne = "Présente brièvement (10 à 15 lignes) : 1. tes réalisations de la semaine ; 2. les résultats mesurables ; 3. les difficultés ; 4. tes idées d'amélioration ; 5. tes objectifs pour la semaine prochaine ; 6. les décisions dont tu as besoin. Appuie-toi UNIQUEMENT sur ces faits réels (s'il n'y a rien, dis-le simplement) : " + JSON.stringify(faits) + "\nSi tu as une idée argumentée, soumets-la avec proposer_idee.";
    }
    const ctx = { cfg: cfg, agentId: agentId, nom: AG_AGENTS[agentId].nom, mission: null, documents: [], delegations: 0, fin: null, reunionId: reunion.id };
    ctx.outils = agOutilsDe_(agentId, "chat", cfg, null).filter(o => ["proposer_idee", "deleguer_mission", "memoriser"].indexOf(o.name) >= 0);
    const conv = [{ role: "user", content: "Réunion en cours. Échanges précédents :\n\n" + (precedentes || "(début)") + "\n\n" + consigne }];
    let texte = "";
    for (let i = 0; i < 3; i++) {
      const rep = agClaude_(cfg, agentId, { system: agSysteme_(agentId, cfg), messages: conv, tools: ctx.outils, maxTokens: 3000 });
      conv.push({ role: "assistant", content: rep.content });
      texte = (rep.content || []).filter(b => b.type === "text").map(b => b.text).join("\n").trim() || texte;
      const appels = (rep.content || []).filter(b => b.type === "tool_use");
      if (!appels.length) break;
      conv.push({ role: "user", content: appels.map(b => {
        try { return { type: "tool_result", tool_use_id: b.id, content: JSON.stringify(agExecuterOutil_(ctx, b.name, b.input || {})) }; }
        catch (e) { return { type: "tool_result", tool_use_id: b.id, content: String(e.message || e), is_error: true }; }
      }) });
    }
    st.create(chemin + "/interventions", { auteur: agentId, texte: texte || "(intervention indisponible)", type: tour === "camille:cloture" ? "cloture" : index === 0 ? "ouverture" : "presentation", faits: agTronque_(JSON.stringify(faits), 20000), ts: agMaintenant_() });
    index++;
    st.patch(chemin, { index: index, orateur: agentId });
    reunion.index = index;
  }
  if (index >= reunion.ordre.length) {
    agRepondreQuestionsReunion_(cfg, reunion);
    const cr = agCompteRendu_(cfg, reunion);
    const docId = st.create("agenceDocuments", { titre: "Compte rendu — " + reunion.titre, type: "compte_rendu", agent: "camille", mission: "", reunion: reunion.id, contenu: cr, statut: "publie_interne", creeLe: agMaintenant_(), majLe: agMaintenant_() });
    st.patch(chemin, { statut: "terminee", fin: agMaintenant_(), compteRendu: cr, document: docId, orateur: "" });
    AG_IDS.forEach(id => agStatutRepos_(id));
    agJournal_("reunion", "Réunion terminée, compte rendu disponible.", { reunion: reunion.id, document: docId }, "camille");
    return "terminee";
  }
  return "en_cours";
}

function agRepondreQuestionsReunion_(cfg, reunion) {
  const st = agStore_();
  const chemin = "agenceReunions/" + reunion.id;
  const inter = st.query(chemin + "/interventions", { orderBy: ["ts", "asc"], limit: 300 });
  const questions = inter.filter(i => i.auteur === "directeur" && !i.traite);
  questions.forEach(q => {
    if (agTempsRestant_() < 60000) return;
    const repondant = q.destinataire && AG_AGENTS[q.destinataire] ? q.destinataire : agChoisirRepondant_("equipe", q.texte);
    const fil = inter.slice(-12).map(i => (i.auteur === "directeur" ? "DIRECTEUR" : (AG_AGENTS[i.auteur] || {}).nom) + " : " + agTronque_(i.texte, 1000)).join("\n\n");
    const ctx = { cfg: cfg, agentId: repondant, nom: AG_AGENTS[repondant].nom, mission: null, documents: [], delegations: 0, reunionId: reunion.id };
    ctx.outils = agOutilsDe_(repondant, "chat", cfg, null).filter(o => ["proposer_idee", "deleguer_mission", "memoriser", "lire_plateforme"].indexOf(o.name) >= 0);
    const conv = [{ role: "user", content: "Réunion en cours :\n\n" + fil + "\n\nLe directeur vient d'intervenir : « " + q.texte + " ». Réponds-lui directement en tant que " + ctx.nom + " (concis, factuel ; s'il attribue une mission, crée-la avec deleguer_mission)." }];
    let texte = "";
    for (let i = 0; i < 3; i++) {
      const rep = agClaude_(cfg, repondant, { system: agSysteme_(repondant, cfg), messages: conv, tools: ctx.outils, maxTokens: 2500 });
      conv.push({ role: "assistant", content: rep.content });
      texte = (rep.content || []).filter(b => b.type === "text").map(b => b.text).join("\n").trim() || texte;
      const appels = (rep.content || []).filter(b => b.type === "tool_use");
      if (!appels.length) break;
      conv.push({ role: "user", content: appels.map(b => {
        try { return { type: "tool_result", tool_use_id: b.id, content: JSON.stringify(agExecuterOutil_(ctx, b.name, b.input || {})) }; }
        catch (e) { return { type: "tool_result", tool_use_id: b.id, content: String(e.message || e), is_error: true }; }
      }) });
    }
    st.create(chemin + "/interventions", { auteur: repondant, texte: texte || "(réponse indisponible)", type: "reponse", question: q.id, ts: agMaintenant_() });
    st.patch(chemin + "/interventions/" + q.id, { traite: true });
  });
  st.patch(chemin, { questionsEnAttente: false });
}

/* Compte rendu : sections chiffrées construites à partir des données (jamais par le modèle),
   résumé de direction et plan d'action rédigés par Camille. */
function agCompteRendu_(cfg, reunion) {
  const st = agStore_();
  const debut = reunion.periodeDebut instanceof Date ? reunion.periodeDebut : new Date(Date.now() - 7 * 864e5);
  const inter = st.query("agenceReunions/" + reunion.id + "/interventions", { orderBy: ["ts", "asc"], limit: 300 });
  const docs = st.query("agenceDocuments", { where: [["creeLe", ">=", debut]], champs: ["titre", "type", "agent", "statut", "niveau", "competence"], limit: 500 });
  const missions = st.query("agenceMissions", { where: [["majLe", ">=", debut]], limit: 500 });
  const synth = agSynthesePlateforme_();
  const couts = agCouts_(cfg);
  const valid = st.query("agenceValidations", { where: [["statut", "==", "en_attente"]], limit: 100 });
  const liste = (arr, f) => arr.length ? arr.map(x => "- " + f(x)).join("\n") : "- Aucun élément cette semaine.";
  const parType = (types) => docs.filter(d => types.indexOf(d.type) >= 0);
  const cloture = inter.filter(i => i.type === "cloture").map(i => i.texte).join("\n\n");
  const ouverture = inter.filter(i => i.type === "ouverture").map(i => i.texte).join("\n\n");
  const nom = (id) => (AG_AGENTS[id] || { nom: id }).nom;
  const parNiveau = {};
  parType(["lecon", "exercice", "examen"]).forEach(d => { parNiveau[d.niveau || "?"] = (parNiveau[d.niveau || "?"] || 0) + 1; });
  return [
    "# " + reunion.titre,
    "Période : " + agLocal_(debut, cfg.fuseau, "dd/MM/yyyy") + " → " + agLocal_(reunion.periodeFin instanceof Date ? reunion.periodeFin : agMaintenant_(), cfg.fuseau, "dd/MM/yyyy") + " · Animatrice : Camille Moreau",
    "", "## 1. Résumé de direction", ouverture || "(ouverture indisponible)",
    "", "## 2. Évolution de la plateforme", liste(missions.filter(m => m.statut === "termine"), m => nom(m.agent) + " — " + m.titre + " (" + (m.preuves || []).length + " preuve(s))"),
    "", "## 3. Nouveaux cours et exercices", liste(parType(["lecon", "exercice", "examen"]), d => d.titre + " [" + (d.niveau || "niveau ?") + ", " + (d.competence || "compétence ?") + "] — " + d.statut), "Répartition par niveau : " + JSON.stringify(parNiveau),
    "", "## 4. Corrections techniques", liste(parType(["correctif", "audit"]).filter(d => ["lucas", "gabriel"].indexOf(d.agent) >= 0), d => nom(d.agent) + " — " + d.titre + " (" + d.statut + ")"),
    "", "## 5. Performances SEO", liste(docs.filter(d => d.agent === "hugo"), d => d.titre + " (" + d.type + ")"), "Positions et clics : " + synth.indisponible.seo,
    "", "## 6. Évolution du trafic", synth.indisponible.trafic,
    "", "## 7. Évolution des inscriptions", synth.eleves ? "Inscriptions sur 7 jours : " + synth.eleves.inscriptions7j + " · sur 30 jours : " + synth.eleves.inscriptions30j + " · élèves au total : " + synth.eleves.total + " (source : " + synth.sources.eleves + ")" : "Donnée indisponible : " + synth.indisponible.eleves,
    "", "## 8. Actions marketing", liste(docs.filter(d => ["lea", "emma", "adam"].indexOf(d.agent) >= 0), d => nom(d.agent) + " — " + d.titre + " (" + d.statut + ", brouillon non publié sans votre accord)"),
    "", "## 9. Qualité pédagogique", liste(missions.filter(m => m.type === "relecture" && m.statut === "termine"), m => nom(m.agent) + " — " + m.titre + " : " + agTronque_(m.resultat, 160)),
    "", "## 10. Dépenses liées aux agents IA", "Mois " + agMois_(cfg) + " : " + Number(couts.totalUSD || 0).toFixed(2) + " USD consommés sur un budget de " + cfg.budgetMensuelUSD + " USD (" + (couts.appels || 0) + " appels, " + (couts.recherchesWeb || 0) + " recherches web). Coût estimé à partir des jetons facturés et du barème configuré.",
    "", "## 11. Problèmes en attente", liste(missions.filter(m => m.statut === "bloquee"), m => nom(m.agent) + " — " + m.titre + " : " + agTronque_(m.blocage, 200)),
    "", "## 12. Décisions à prendre", liste(valid, v => v.titre + " (demandé par " + nom(v.demandeur) + ")"),
    "", "## 13. Plan d'action de la semaine prochaine", cloture || "(clôture indisponible)",
    "", "## Annexe — interventions", inter.map(i => "**" + (i.auteur === "directeur" ? "Directeur" : nom(i.auteur)) + "** : " + i.texte).join("\n\n")
  ].join("\n");
}

/* ---------------------------------------------------------------------------
   ROUTINES PLANIFIÉES
   --------------------------------------------------------------------------- */
const AG_CRENEAUX = [
  { cle: "matin", heure: 8, jours: [1, 2, 3, 4, 5] },
  { cle: "midi", heure: 12, jours: [0, 1, 2, 3, 4, 5, 6] },
  { cle: "reunion", heure: 17, jours: [5] },
  { cle: "soir", heure: 18, jours: [0, 1, 2, 3, 4, 5, 6] },
  { cle: "samedi", heure: 9, jours: [6] },
  { cle: "dimanche", heure: 10, jours: [0] }
];
/* Créneaux dus maintenant (rattrapage dans la journée seulement), une seule fois par jour. */
function agCreneauxDus_(cfg, maintenant, faits) {
  const jour = Number(agLocal_(maintenant, cfg.fuseau, "u")) % 7;
  const heure = Number(agLocal_(maintenant, cfg.fuseau, "H"));
  const date = agLocal_(maintenant, cfg.fuseau, "yyyy-MM-dd");
  return AG_CRENEAUX.filter(c => c.jours.indexOf(jour) >= 0 && heure >= c.heure && !(faits || {})[date + ":" + c.cle]).map(c => ({ cle: c.cle, id: date + ":" + c.cle, jour: jour }));
}

function agRoutine_(cfg, creneau) {
  const st = agStore_();
  if (creneau.cle === "matin") {
    if (creneau.jour === 1) agObjectifsHebdo_(cfg);
    agPlanificationCamille_(cfg, creneau.jour);
  } else if (creneau.cle === "midi") {
    /* Contrôle factuel sans IA : avancement et blocages. */
    const ouvertes = st.query("agenceMissions", { where: [["statut", "in", ["a_faire", "en_cours", "verification", "validation", "bloquee"]]], champs: ["statut", "agent", "titre"], limit: 500 });
    const n = (s) => ouvertes.filter(m => m.statut === s).length;
    const bloq = ouvertes.filter(m => m.statut === "bloquee");
    agPosterMessage_("equipe", "camille", "Point de midi : " + n("a_faire") + " à faire, " + n("en_cours") + " en cours, " + n("verification") + " en vérification, " + n("validation") + " en attente du directeur, " + bloq.length + " bloquée(s)." + (bloq.length ? "\nBlocages : " + bloq.slice(0, 6).map(m => m.titre + " (" + m.agent + ")").join(" ; ") : ""));
  } else if (creneau.cle === "soir") {
    agControleQualite_(cfg);
    agInstantane_(cfg);
  } else if (creneau.cle === "reunion") {
    agCreerReunion_(cfg, "hebdo", "Bilan hebdomadaire");
  } else if (creneau.cle === "samedi") {
    [["hugo", "Veille concurrentielle et SEO de la semaine"], ["sophie", "Veille pédagogique FLE de la semaine"], ["lucas", "Veille technologique (Firebase, sécurité, performance web)"]].forEach(x =>
      agCreerMission_({ agent: x[0], titre: x[1], description: "Recherche des sources publiques récentes et fiables, synthétise les enseignements utiles à la plateforme, cite chaque source (URL), puis livre un document de veille.", priorite: 3, source: "planificateur", routine: creneau.id }));
  } else if (creneau.cle === "dimanche") {
    /* Maintenance légère sans IA : purge des conversations des missions closes. */
    const closes = st.query("agenceMissions", { where: [["statut", "in", ["termine", "archivee"]]], champs: ["conversation"], limit: 300 }).filter(m => m.conversation);
    closes.forEach(m => agMajMission_(m.id, { conversation: "" }));
    agJournal_("maintenance", "Maintenance du dimanche : " + closes.length + " conversation(s) de missions closes purgée(s).", "", "gabriel");
  }
}

function agObjectifsHebdo_(cfg) {
  if (cfg.objectifsHebdo) {
    const semaine = agLocal_(agMaintenant_(), cfg.fuseau, "YYYY-'S'ww");
    const plan = [
      ["antoine", 5, "lecon", "Nouvelle ressource pédagogique originale", "Choisis un sujet utile et non encore couvert (vérifie avec lire_plateforme : programme et documents), varie niveaux et compétences au fil de la semaine, et crée une leçon complète."],
      ["emma", 3, "standard", "Article de blog original et approfondi", "Choisis un sujet utile aux apprenants (grammaire, vocabulaire, culture francophone, méthode), coordonné avec la stratégie de mots-clés de Hugo, et rédige un article complet (brouillon)."],
      ["lea", 1, "standard", "Newsletter hebdomadaire et publications de la semaine", "Prépare la newsletter de la semaine et 5 publications (Instagram, TikTok/Shorts, LinkedIn) en brouillon. La première semaine, prépare aussi le calendrier de publication sur 30 jours."],
      ["hugo", 1, "standard", "Audit SEO hebdomadaire", "Mesure les pages principales (mesurer_site), analyse titres, descriptions, structure, données structurées, et livre un audit priorisé avec recommandations."],
      ["lucas", 1, "standard", "Audit technique hebdomadaire", "Analyse le code (lire_code) : bugs, performances, mobile, dépendances (version du SDK Firebase). Livre un rapport avec correctifs proposés sous forme de diff, chacun avec un test."],
      ["gabriel", 1, "standard", "Rapport qualité et sécurité hebdomadaire", "Relis firestore.rules et les modifications récentes (lire_code), vérifie permissions, données personnelles et RGPD, et livre un rapport de qualité."],
      ["nathan", 1, "standard", "Tableau de bord hebdomadaire des données disponibles", "À partir de lire_plateforme (synthese) et des mesures, livre un tableau de bord factuel ; liste clairement les données indisponibles et comment les connecter."],
      ["sophie", 1, "standard", "Cartographie des compétences couvertes", "Établis la couverture par niveau CECRL et par compétence (programme + documents de l'agence), repère les manques et propose les priorités de création."],
      ["ines", 1, "standard", "Audit UX et accessibilité", "Analyse une partie de l'interface (lire_code, mesurer_site) et livre un audit priorisé avec maquettes décrites."],
      ["jade", 1, "standard", "Mécanisme de gamification de la semaine", "Conçois un défi, un badge ou un jeu pédagogique original, documenté et prêt à être développé."],
      ["adam", 1, "standard", "Étude internationale de la semaine", "Étudie un marché ou un besoin de localisation (données publiques citées) et livre une étude courte avec recommandations."]
    ];
    plan.forEach(p => { for (let i = 1; i <= p[1]; i++) agCreerMission_({ agent: p[0], titre: p[3] + (p[1] > 1 ? " (" + i + "/" + p[1] + ")" : "") + " — " + semaine, description: p[4], type: p[2], priorite: 2, source: "planificateur", routine: semaine }); });
  }
  if (cfg.ideesHebdo) AG_IDS.forEach(id => agCreerMission_({ agent: id, titre: "Idée argumentée de la semaine", description: "Analyse ton domaine et propose au moins une idée argumentée avec proposer_idee (impact, coût, difficulté, urgence, valeur pédagogique, risques). Rédige aussi une note courte (creer_document, type plan) qui détaille l'idée, et termine avec cette note en preuve. S'il n'y a vraiment aucune opportunité pertinente, explique-le dans la note.", priorite: 3, source: "planificateur" }));
}

function agPlanificationCamille_(cfg, jour) {
  const st = agStore_();
  const ouvertes = st.query("agenceMissions", { where: [["statut", "in", ["idees", "a_faire", "en_cours", "verification", "validation", "bloquee"]]], champs: ["titre", "agent", "statut", "priorite"], limit: 300 });
  const ctx = { cfg: cfg, agentId: "camille", nom: AG_AGENTS.camille.nom, mission: null, documents: [], delegations: -10, fin: null };
  ctx.outils = agOutilsDe_("camille", "chat", cfg, null).filter(o => ["lire_plateforme", "deleguer_mission", "envoyer_message", "memoriser"].indexOf(o.name) >= 0);
  const conv = [{ role: "user", content: "Routine de 8 h. " + AG_JOURS[jour] + "\nMissions ouvertes : " + JSON.stringify(ouvertes) +
    "\n\n1. Analyse la situation (incidents = missions bloquées, retards). 2. Définis les priorités du jour selon le thème du jour. 3. Attribue au plus " + cfg.missionsParJourMax + " nouvelles missions utiles avec deleguer_mission (aucun doublon avec les missions ouvertes ; débloque ce qui peut l'être). 4. Publie le plan du jour à l'équipe avec envoyer_message (destinataire equipe)." }];
  for (let i = 0; i < 4; i++) {
    const rep = agClaude_(cfg, "camille", { system: agSysteme_("camille", cfg), messages: conv, tools: ctx.outils, maxTokens: 6000 });
    conv.push({ role: "assistant", content: rep.content });
    const appels = (rep.content || []).filter(b => b.type === "tool_use");
    if (!appels.length) break;
    conv.push({ role: "user", content: appels.map(b => {
      try { return { type: "tool_result", tool_use_id: b.id, content: agTronque_(JSON.stringify(agExecuterOutil_(ctx, b.name, b.input || {})), 30000) }; }
      catch (e) { return { type: "tool_result", tool_use_id: b.id, content: String(e.message || e), is_error: true }; }
    }) });
  }
  agStatutRepos_("camille");
}

/* Contrôle qualité de 18 h : Camille examine les livrables en vérification. */
function agControleQualite_(cfg) {
  const st = agStore_();
  const aVerifier = st.query("agenceMissions", { where: [["statut", "==", "verification"]], limit: 20 }).filter(m => m.type !== "lecon");
  aVerifier.forEach(m => {
    if (agTempsRestant_() < 80000) return;
    const docs = (m.preuves || []).map(id => st.get("agenceDocuments/" + id)).filter(Boolean);
    const conv = [{ role: "user", content: "Contrôle qualité du livrable de " + AG_AGENTS[m.agent].nom + " pour la mission « " + m.titre + " » :\n" + m.description + "\n\nRésumé de l'agent : " + (m.resultat || "") + "\n\nPreuves :\n" + docs.map(d => "### " + d.titre + " (" + d.type + ")\n" + agTronque_(d.contenu, 25000)).join("\n\n") +
      "\n\nRéponds UNIQUEMENT par un objet JSON : {\"decision\": \"accepte\" | \"a_reprendre\" | \"directeur\", \"commentaire\": \"...\"}. « directeur » si le livrable implique une décision ou une action sensible." }];
    const rep = agClaude_(cfg, "camille", { system: agSysteme_("camille", cfg), messages: conv, maxTokens: 2000, effort: "low" });
    const txt = (rep.content || []).filter(b => b.type === "text").map(b => b.text).join("");
    let d = { decision: "directeur", commentaire: "Réponse de contrôle illisible : transmis au directeur." };
    try { d = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1)); } catch (e) { /* reste « directeur » */ }
    if (d.decision === "accepte") {
      agMajMission_(m.id, { statut: "termine", progression: 100, controle: agTronque_(d.commentaire, 2000) });
      docs.forEach(x => st.patch("agenceDocuments/" + x.id, { statut: x.statut === "brouillon" ? "valide_interne" : x.statut }));
      agStats_(m.agent, "missionsTerminees", 1);
    } else if (d.decision === "a_reprendre" && (m.tentatives || 0) < AG_TENTATIVES_MAX) {
      agMajMission_(m.id, { statut: "a_faire", tentatives: (m.tentatives || 0) + 1, conversation: "", documentsCrees: [], noteDirecteur: "Retour qualité de Camille : " + agTronque_(d.commentaire, 2000) });
    } else {
      agMajMission_(m.id, { statut: "validation", controle: agTronque_(d.commentaire, 2000) });
      st.create("agenceValidations", { type: "livrable", categorie: "livrable", titre: "Livrable : " + m.titre, details: "Avis de Camille : " + agTronque_(d.commentaire, 3000), document: (m.preuves || [])[0] || "", documents: m.preuves || [], demandeur: m.agent, mission: m.id, statut: "en_attente", creeLe: agMaintenant_() });
    }
  });
}

/* Instantané quotidien pour le tableau de bord (données réelles, aucune extrapolation). */
function agInstantane_(cfg) {
  const st = agStore_();
  const date = agLocal_(agMaintenant_(), cfg.fuseau, "yyyy-MM-dd");
  const missions = st.query("agenceMissions", { champs: ["statut"], limit: 3000 });
  const parStatut = {}; missions.forEach(m => parStatut[m.statut] = (parStatut[m.statut] || 0) + 1);
  const docs = st.query("agenceDocuments", { champs: ["type", "niveau", "competence", "statut"], limit: 3000 });
  const lecons = docs.filter(d => ["lecon", "exercice", "examen"].indexOf(d.type) >= 0);
  const parNiveau = {}, parCompetence = {};
  lecons.forEach(d => { parNiveau[d.niveau || "?"] = (parNiveau[d.niveau || "?"] || 0) + 1; parCompetence[d.competence || "?"] = (parCompetence[d.competence || "?"] || 0) + 1; });
  st.set("agenceStats/" + date, { date: date, missions: parStatut, documents: docs.length, ressourcesAgence: lecons.length, ressourcesParNiveau: parNiveau, ressourcesParCompetence: parCompetence, plateforme: agSynthesePlateforme_(), couts: agCouts_(cfg), maj: agMaintenant_() });
}

/* ---------------------------------------------------------------------------
   SUITES DES DÉCISIONS DU DIRECTEUR
   --------------------------------------------------------------------------- */
function agSuitesDecisions_(cfg) {
  const st = agStore_();
  const decidees = st.query("agenceValidations", { where: [["statut", "in", ["approuvee", "refusee"]]], limit: 100 }).filter(v => !v.suiteTraitee);
  decidees.forEach(v => {
    const ok = v.statut === "approuvee";
    const m = v.mission ? st.get("agenceMissions/" + v.mission) : null;
    if (v.type === "idee") {
      if (m) agMajMission_(m.id, ok ? { statut: "a_faire", noteDirecteur: v.commentaire || "" } : { statut: "archivee", resultat: "Idée refusée par le directeur. " + (v.commentaire || "") });
    } else if (m) {
      if (ok) {
        agMajMission_(m.id, { statut: "termine", progression: 100, noteDirecteur: v.commentaire || "" });
        agStats_(m.agent, "missionsTerminees", 1);
      } else if (v.commentaire) {
        agMajMission_(m.id, { statut: "a_faire", noteDirecteur: "Refus du directeur, à reprendre : " + v.commentaire, conversation: "", documentsCrees: [], tentatives: 0 });
      } else agMajMission_(m.id, { statut: "archivee", resultat: "Refusé par le directeur." });
    }
    (v.documents || (v.document ? [v.document] : [])).forEach(id => { if (id) st.patch("agenceDocuments/" + id, { statut: ok ? "valide" : "refuse", majLe: agMaintenant_() }); });
    const sensible = ["production", "suppression", "depense", "publication_externe", "email", "tarifs", "donnees_personnelles", "transformation_majeure"].indexOf(v.categorie) >= 0;
    const note = ok ? (sensible ? "Autorisation enregistrée. L'action elle-même n'est pas exécutée automatiquement : aucun agent n'a d'outil pour agir en production ou à l'extérieur. Exécution manuelle requise." : "Approuvé.") : "Refusé.";
    st.patch("agenceValidations/" + v.id, { suiteTraitee: true, suite: note, suiteLe: agMaintenant_() });
    if (AG_AGENTS[v.demandeur]) {
      agPosterMessage_(v.demandeur, v.demandeur, "Le directeur a " + (ok ? "approuvé" : "refusé") + " « " + v.titre + " »." + (v.commentaire ? " Commentaire : " + v.commentaire : "") + (sensible && ok ? " (Exécution manuelle requise.)" : ""));
      agStatutRepos_(v.demandeur);
    }
    agJournal_("decision", "Décision du directeur : " + (ok ? "approuvé" : "refusé") + " — " + v.titre, { validation: v.id, commentaire: v.commentaire || "" }, "directeur");
  });
}

/* Missions « en cours » abandonnées (dépassement de temps, panne) : reprises ou bloquées. */
function agReprise_() {
  const maintenant = agMaintenant_();
  agStore_().query("agenceMissions", { where: [["statut", "==", "en_cours"]], limit: 100 }).forEach(m => {
    if (m.verrouJusqua instanceof Date && m.verrouJusqua > maintenant) return;
    const t = (m.tentatives || 0) + 1;
    if (t >= AG_TENTATIVES_MAX) {
      agMajMission_(m.id, { statut: "bloquee", tentatives: t, blocage: "Interrompue " + t + " fois : " + (m.erreur || "durée dépassée") });
      agStatutRepos_(m.agent);
    } else agMajMission_(m.id, { statut: "a_faire", tentatives: t, verrouJusqua: null });
    agJournal_("reprise", "Mission reprise après interruption : " + m.titre, { mission: m.id, tentatives: t }, m.agent);
  });
}

/* ---------------------------------------------------------------------------
   ORCHESTRATEUR — déclencheur toutes les 10 minutes
   --------------------------------------------------------------------------- */
function agenceHorloge() {
  AG_DEBUT_ = Date.now();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return "occupé";
  try { return agPassage_(); }
  finally { lock.releaseLock(); }
}
function agPassage_(options) {
  options = options || {};
  const st = agStore_();
  const cfg = agConfig_();
  if (cfg.pause) {
    AG_IDS.forEach(id => { const a = st.get("agenceAgents/" + id) || {}; if (a.statut !== "pause") agStatut_(id, "pause", null, "Agence en pause"); });
    return "pause";
  }
  const bilan = { routines: [], missions: [], reponses: [], erreurs: [] };
  const etape = (nom, fn) => { try { return fn(); } catch (e) { bilan.erreurs.push(nom + " : " + (e.message || e)); agJournal_(e.budget ? "budget" : "erreur", nom + " : " + (e.message || e), String(e.stack || ""), ""); if (e.budget) throw e; } };
  try {
    etape("reprise", agReprise_);
    etape("decisions", () => agSuitesDecisions_(cfg));
    /* 1. Messages du directeur en attente (priorité absolue). */
    etape("messages", () => st.query("agenceFils", { where: [["enAttente", "==", true]], limit: 10 }).forEach(f => { if (agTempsRestant_() > 90000) bilan.reponses = bilan.reponses.concat(agRepondreFil_(cfg, f.id)); }));
    /* 2. Réunion en cours ou planifiée. */
    const reunion = etape("reunion", () => st.query("agenceReunions", { where: [["statut", "in", ["planifiee", "en_cours"]]], limit: 1 })[0]);
    if (reunion) { etape("reunion", () => agAvancerReunion_(cfg, reunion)); return bilan; }
    /* 3. Routines planifiées (8 h, 12 h, 17 h vendredi, 18 h, samedi, dimanche). */
    if (cfg.planification && !options.sansRoutines) {
      const planif = st.get("agenceConfig/planification") || { faits: {} };
      agCreneauxDus_(cfg, agMaintenant_(), planif.faits).forEach(c => {
        if (agTempsRestant_() < 120000) return;
        const faits = Object.assign({}, planif.faits); faits[c.id] = agMaintenant_().toISOString();
        Object.keys(faits).sort().slice(0, -60).forEach(k => delete faits[k]);
        planif.faits = faits;
        st.set("agenceConfig/planification", { faits: faits, maj: agMaintenant_() }); // marqué AVANT : jamais exécuté deux fois
        etape("routine " + c.id, () => agRoutine_(cfg, c));
        bilan.routines.push(c.id);
      });
      if (bilan.routines.indexOf(agLocal_(agMaintenant_(), cfg.fuseau, "yyyy-MM-dd") + ":reunion") >= 0) return bilan;
    }
    /* 4. File d'attente : missions à faire, par priorité puis ancienneté. */
    const file = st.query("agenceMissions", { where: [["statut", "==", "a_faire"]], limit: 200 })
      .sort((a, b) => (a.priorite || 2) - (b.priorite || 2) || ((a.creeLe || 0) - (b.creeLe || 0)));
    const occupes = {};
    for (let i = 0; i < file.length && bilan.missions.length < (options.max || cfg.missionsParPassage); i++) {
      const m = file[i];
      if (occupes[m.agent] || agTempsRestant_() < 120000) continue;
      occupes[m.agent] = true;
      const r = etape("mission " + m.id, () => {
        try { return agExecuterMission_(cfg, m); }
        catch (e) {
          if (e.budget) { agMajMission_(m.id, { statut: "a_faire", verrouJusqua: null }); throw e; }
          const t = (m.tentatives || 0) + 1;
          agMajMission_(m.id, { statut: t >= AG_TENTATIVES_MAX ? "bloquee" : "a_faire", tentatives: t, erreur: String(e.message || e).slice(0, 1000), blocage: t >= AG_TENTATIVES_MAX ? "Échecs répétés : " + (e.message || e) : "", verrouJusqua: null });
          agStatutRepos_(m.agent);
          throw e;
        }
      });
      bilan.missions.push({ id: m.id, resultat: r || "erreur" });
    }
  } catch (e) {
    if (!e.budget) throw e;
  }
  return bilan;
}

/* ---------------------------------------------------------------------------
   ACTIONS DEPUIS L'INTERFACE (doPost, professeure uniquement — voir Code.gs)
   --------------------------------------------------------------------------- */
function agenceAction_(data) {
  AG_DEBUT_ = Date.now();
  const cfg = agConfig_();
  const op = data.op;
  if (op === "etat") {
    return { ok: true, cleApi: !!agProp_("ANTHROPIC_API_KEY", ""), github: !!agProp_("GITHUB_TOKEN", ""), declencheur: ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === "agenceHorloge"), pause: cfg.pause, budgetRestant: agBudgetRestant_(cfg) };
  }
  if (cfg.pause && op !== "installer") return { ok: false, error: "L'agence est en pause générale." };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: "Le moteur travaille déjà : votre demande sera traitée au prochain passage (10 min au plus)." };
  try {
    if (op === "repondre") {
      if (!/^[a-z0-9-]{2,40}$/.test(String(data.fil || ""))) throw new Error("Fil invalide.");
      return { ok: true, repondants: agRepondreFil_(cfg, data.fil) };
    }
    if (op === "reunion") {
      const id = data.reunionId || agCreerReunion_(cfg, "extra", String(data.objet || "Réunion demandée par le directeur").slice(0, 200));
      const r = agStore_().get("agenceReunions/" + id);
      return { ok: true, reunionId: id, statut: r ? agAvancerReunion_(cfg, r) : "introuvable" };
    }
    if (op === "passage") return { ok: true, bilan: agPassage_({ sansRoutines: true, max: 1 }) };
    if (op === "installer") return agenceInstaller();
    throw new Error("Opération inconnue.");
  } finally { lock.releaseLock(); }
}

/* ---------------------------------------------------------------------------
   INSTALLATION (à exécuter une fois depuis l'éditeur Apps Script)
   --------------------------------------------------------------------------- */
function agenceInstaller() {
  const st = agStore_();
  if (!st.get("agenceConfig/global")) {
    const cfg = Object.assign({}, AG_CONFIG_DEFAUT);
    cfg.pause = true; // démarre en pause : le directeur lance l'agence depuis l'interface
    st.set("agenceConfig/global", cfg);
  }
  AG_IDS.forEach(id => {
    if (!st.get("agenceAgents/" + id)) st.set("agenceAgents/" + id, { statut: "disponible", missionId: "", missionTitre: "", progression: 0, activite: "", memoire: [], stats: { missionsTerminees: 0, documents: 0, idees: 0 }, majLe: agMaintenant_() });
  });
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "agenceHorloge").forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("agenceHorloge").timeBased().everyMinutes(10).create();
  agJournal_("installation", "Agence installée : déclencheur toutes les 10 minutes, configuration et 12 agents initialisés.", "", "");
  return { ok: true, message: "Installation terminée. L'agence démarre EN PAUSE : relancez-la depuis FLE Headquarters › Réglages." };
}

/* Vérifie la clé API par un appel minimal (coût de quelques jetons). */
function agenceTesterCle() {
  const cfg = agConfig_();
  cfg.pause = false;
  const rep = agClaude_(cfg, "camille", { system: "Réponds en un mot.", messages: [{ role: "user", content: "Dis « prêt »." }], maxTokens: 200, effort: "low" });
  Logger.log((rep.content || []).filter(b => b.type === "text").map(b => b.text).join("") + " — coût : " + rep._cout.toFixed(5) + " USD");
}
