/* Tests du moteur de l'agence (apps-script/Agence.gs) — exécution : node tests/agence-moteur.test.js
   Le fichier Apps Script est chargé tel quel dans une machine virtuelle Node avec des
   simulations d'Apps Script (UrlFetchApp, Utilities, LockService…), un Firestore en
   mémoire et un faux modèle qui suit le protocole d'outils de l'API Claude.
   Aucun appel réseau, aucune clé : on vérifie la logique (preuves, circuit, budget,
   pause, reprise, planification, réunions, confidentialité). */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const RACINE = path.join(__dirname, '..');
const SOURCE = fs.readFileSync(path.join(RACINE, 'apps-script/Agence.gs'), 'utf8');

/* ---------- Firestore en mémoire ---------- */
function memStore(){
  const docs = new Map(); let n = 0; const requetes = [];
  const clone = v => v instanceof Date ? new Date(v) : Array.isArray(v) ? v.map(clone) : (v && typeof v === 'object') ? Object.fromEntries(Object.entries(v).map(([k,x])=>[k,clone(x)])) : v;
  const api = {
    docs, requetes,
    get(p){ const d = docs.get(p); return d ? Object.assign(clone(d), {id:p.split('/').pop()}) : null; },
    create(coll, obj, id){ id = id || ('d' + (++n)); const o = clone(obj); delete o.id; docs.set(coll + '/' + id, o); return id; },
    set(p, obj){ const o = clone(obj); delete o.id; docs.set(p, o); },
    patch(p, obj){ const o = clone(obj); delete o.id; docs.set(p, Object.assign(docs.get(p) || {}, o)); },
    query(coll, opt){
      opt = opt || {}; requetes.push({coll, opt});
      const prof = coll.split('/').length;
      let res = [...docs.entries()].filter(([p]) => p.startsWith(coll + '/') && p.split('/').length === prof + 1)
        .map(([p,d]) => Object.assign(clone(d), {id:p.split('/').pop()}));
      (opt.where || []).forEach(([f,op,v]) => {
        res = res.filter(d => {
          const x = d[f];
          if(op === '==') return x === v;
          if(op === 'in') return v.indexOf(x) >= 0;
          if(op === '>=') return x != null && x >= v;
          if(op === '<=') return x != null && x <= v;
          throw new Error('op ' + op);
        });
      });
      if(opt.orderBy){ const [f,dir] = opt.orderBy; res.sort((a,b)=> (a[f] > b[f] ? 1 : a[f] < b[f] ? -1 : 0) * (dir === 'desc' ? -1 : 1)); }
      if(opt.limit) res = res.slice(0, opt.limit);
      return res;
    },
    coll(c){ return [...docs.entries()].filter(([p]) => p.startsWith(c + '/') && p.split('/').length === c.split('/').length + 1).map(([p,d]) => Object.assign(clone(d), {id:p.split('/').pop()})); }
  };
  return api;
}

/* ---------- Faux modèle ---------- */
function fauxModele(etat){
  return function(corps){
    etat.appels.push(corps);
    const outils = (corps.tools || []).map(t => t.name);
    const dernier = corps.messages[corps.messages.length - 1];
    const resultats = Array.isArray(dernier.content) ? dernier.content.filter(b => b.type === 'tool_result') : [];
    const texte = typeof dernier.content === 'string' ? dernier.content : '';
    const usage = {input_tokens: 1000, output_tokens: 500};
    const rep = (content, stop) => ({id:'msg', model: corps.model, content, stop_reason: stop || (content.some(b=>b.type==='tool_use') ? 'tool_use' : 'end_turn'), usage});
    const appel = (name, input) => ({type:'tool_use', id:'tu' + (++etat.n), name, input});
    if(etat.script) { const r = etat.script(corps, {outils, resultats, texte, rep, appel}); if(r) return r; }
    if(!outils.length) return rep([{type:'text', text:'{"decision":"accepte","commentaire":"Conforme."}'}]);
    if(outils.includes('avis_relecture')){
      if(resultats.length) return rep([{type:'text', text:'Avis rendu.'}]);
      return rep([appel('avis_relecture', {verdict: etat.verdict ? etat.verdict(corps) : 'valide', commentaires:'Relu : ' + (etat.n)})]);
    }
    if(outils.includes('terminer_mission')){
      if(!resultats.length) return rep([{type:'text', text:'Je commence.'}, appel('creer_document', {titre:'Livrable ' + etat.n, type: texte.includes('LEÇON') ? 'lecon' : 'rapport', contenu:'# Contenu réel\nTexte.', niveau:'A1', competence:'grammaire'})]);
      const idDoc = (JSON.parse(resultats[0].content || '{}')).document_id;
      if(idDoc) return rep([appel('terminer_mission', {resume:'Fait.', preuves:[idDoc]})]);
      return rep([{type:'text', text:'Terminé.'}]);
    }
    if(resultats.length) return rep([{type:'text', text:'Réponse après outils.'}]);
    return rep([{type:'text', text:'Réponse de l\'agent.'}]);
  };
}

/* ---------- Bac à sable Apps Script ---------- */
function bac(options){
  options = options || {};
  const store = memStore();
  const etat = {appels:[], n:0, script: options.script, verdict: options.verdict, http:[]};
  const proprietes = Object.assign({ANTHROPIC_API_KEY:'cle-test'}, options.proprietes || {});
  const modele = fauxModele(etat);
  const formatDate = (date, tz, motif) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone:tz, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', weekday:'short', hourCycle:'h23'}).formatToParts(date).map(x=>[x.type,x.value]));
    const jours = {Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6,Sun:7};
    return motif.replace("'S'", '§').replace('yyyy', p.year).replace('YYYY', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ww', '01').replace(/\bH\b/, String(Number(p.hour))).replace(/\bu\b/, String(jours[p.weekday])).replace('§','S');
  };
  const ctx = {
    console: {log(){}, error(){}},
    Logger: {log(){}},
    PropertiesService: {getScriptProperties: () => ({getProperty: k => proprietes[k] == null ? null : proprietes[k]})},
    Utilities: {formatDate, sleep(){}},
    LockService: {getScriptLock: () => ({tryLock: () => true, waitLock(){}, releaseLock(){}})},
    ScriptApp: {getOAuthToken: () => 'jeton', getProjectTriggers: () => [], deleteTrigger(){}, newTrigger: () => ({timeBased: () => ({everyMinutes: () => ({create(){}})})})},
    UrlFetchApp: {fetch(url, opts){
      etat.http.push({url, opts});
      if(url.startsWith('https://api.anthropic.com/')){
        const corps = JSON.parse(opts.payload);
        etat.entetes = opts.headers;
        const r = modele(corps);
        return {getResponseCode: () => 200, getContentText: () => JSON.stringify(r)};
      }
      if(options.http) { const r = options.http(url, opts); if(r) return r; }
      return {getResponseCode: () => 200, getContentText: () => '<html lang="fr"><head><title>FLE</title><meta name="viewport" content="x"></head><body><h1>t</h1><script></script></body></html>'};
    }},
    Date, JSON, Math, Number, String, Object, Array, Error, RegExp, isNaN, encodeURIComponent, Intl
  };
  vm.createContext(ctx);
  vm.runInContext(SOURCE + '\nAG_STORE = __store;', Object.assign(ctx, {__store: store}));
  store.set('agenceConfig/global', Object.assign({pause:false, planification:false, rechercheWeb:false}, options.config || {}));
  return {ctx, store, etat};
}
function ajouterMission(b, o){
  return b.store.create('agenceMissions', Object.assign({titre:'Mission test', description:'Faire un test', agent:'hugo', statut:'a_faire', priorite:2, source:'camille', type:'standard', circuitEtape:-1, creeLe:new Date(), majLe:new Date(), tentatives:0, preuves:[]}, o));
}
function passages(b, n){ for(let i = 0; i < n; i++){ b.ctx.AG_DEBUT_ = Date.now(); b.ctx.agPassage_({}); } }

/* ---------- Tests ---------- */
const tests = [];
const test = (nom, fn) => tests.push({nom, fn});

test('le catalogue du moteur et celui de l\'interface ont les mêmes 12 agents', () => {
  const ui = require(path.join(RACINE, 'js/25-agence-equipe.js'));
  const b = bac();
  const moteur = vm.runInContext('AG_AGENTS', b.ctx);
  assert.strictEqual(ui.AGENCE_EQUIPE.length, 12);
  assert.deepStrictEqual(ui.AGENCE_EQUIPE.map(a=>a.id).sort(), Object.keys(moteur).sort());
  ui.AGENCE_EQUIPE.forEach(a => assert.strictEqual(moteur[a.id].nom, a.prenom + ' ' + a.nom));
});

test('conversion des valeurs Firestore aller-retour', () => {
  const b = bac();
  const v = {a:'x', n:3, f:1.5, ok:true, d:new Date('2026-12-20T10:00:00Z'), l:[1,'b'], m:{z:null}};
  const r = b.ctx.agDepuisFs_(b.ctx.agVersFs_(v));
  assert.deepStrictEqual(JSON.stringify(r), JSON.stringify(v));
});

test('une mission se termine seulement avec une preuve créée pendant la mission, et le coût est compté', () => {
  const b = bac();
  const id = ajouterMission(b, {});
  passages(b, 1);
  const m = b.store.get('agenceMissions/' + id);
  assert.strictEqual(m.statut, 'verification');
  assert.strictEqual(m.preuves.length, 1);
  assert.ok(b.store.get('agenceDocuments/' + m.preuves[0]));
  const c = b.store.coll('agenceCouts')[0];
  assert.ok(c.totalUSD > 0 && c.appels === 2 && c.parAgent.hugo > 0);
  /* requête conforme : modèle, réflexion adaptative, repli serveur, en-têtes */
  const corps = b.etat.appels[0];
  assert.strictEqual(corps.model, 'claude-opus-5-5');
  assert.deepStrictEqual(corps.thinking, {type:'adaptive'});
  assert.strictEqual(corps.fallbacks, 'default');
  assert.strictEqual(b.etat.entetes['anthropic-beta'], 'server-side-fallback-2026-07-01');
  assert.strictEqual(b.etat.entetes['anthropic-version'], '2026-10-21');
});

test('une preuve inventée est refusée et la mission finit bloquée', () => {
  const b = bac({script: (corps, h) => {
    if(!h.outils.includes('terminer_mission')) return null;
    if(!h.resultats.length && !h.texte.includes('pas terminé')) return h.rep([h.appel('terminer_mission', {resume:'Fait !', preuves:['document-invente']})]);
    return h.rep([{type:'text', text:'Je pense avoir fini.'}]);
  }});
  const id = ajouterMission(b, {});
  passages(b, 1);
  const m = b.store.get('agenceMissions/' + id);
  assert.strictEqual(m.statut, 'bloquee');
  const refus = b.etat.appels[1].messages.at(-1).content[0];
  assert.ok(refus.is_error && /aucune preuve valide/.test(refus.content));
});

test('circuit de validation croisée complet d\'une leçon jusqu\'à la décision du directeur', () => {
  const b = bac({config:{missionsParPassage:5}});
  const id = ajouterMission(b, {agent:'antoine', type:'lecon', titre:'Leçon passé composé A2'});
  passages(b, 8);
  const lecon = b.store.get('agenceMissions/' + id);
  assert.strictEqual(lecon.statut, 'validation');
  const relectures = b.store.coll('agenceMissions').filter(m => m.type === 'relecture');
  assert.deepStrictEqual(relectures.sort((a,b)=>a.circuitEtape-b.circuitEtape).map(m => m.agent), ['sophie','emma','hugo','ines','gabriel','camille']);
  assert.ok(relectures.every(m => m.statut === 'termine'));
  const doc = b.store.get('agenceDocuments/' + lecon.preuves[0]);
  assert.strictEqual(doc.relectures.length, 6);
  assert.strictEqual(doc.statut, 'a_valider');
  const v = b.store.coll('agenceValidations').find(x => x.categorie === 'publication_contenu');
  assert.ok(v && v.statut === 'en_attente');
});

test('des corrections renvoient la leçon à l\'auteur puis le circuit reprend à la même étape', () => {
  let premiere = true;
  const b = bac({config:{missionsParPassage:5}, verdict: corps => {
    const brief = corps.messages[0].content;
    if(premiere && /Relecture \(2\/6\)/.test(brief)){ premiere = false; return 'corrections'; }
    return 'valide';
  }});
  const id = ajouterMission(b, {agent:'antoine', type:'lecon', titre:'Leçon futur proche'});
  passages(b, 12);
  const revision = b.store.coll('agenceMissions').find(m => m.type === 'revision');
  assert.ok(revision && revision.agent === 'antoine' && revision.statut === 'termine');
  const emma = b.store.coll('agenceMissions').filter(m => m.type === 'relecture' && m.agent === 'emma');
  assert.strictEqual(emma.length, 2);
  assert.strictEqual(b.store.get('agenceMissions/' + id).statut, 'validation');
  assert.strictEqual(b.store.get('agenceDocuments/' + revision.documentCible).statut, 'remplace');
});

test('budget atteint : aucun appel au modèle, la mission reste en file, alerte au journal', () => {
  const b = bac({config:{budgetMensuelUSD:0}});
  const id = ajouterMission(b, {});
  passages(b, 1);
  assert.strictEqual(b.etat.appels.length, 0);
  assert.strictEqual(b.store.get('agenceMissions/' + id).statut, 'a_faire');
  assert.ok(b.store.coll('agenceJournal').some(j => j.type === 'budget'));
});

test('pause générale : rien ne s\'exécute et les agents passent en pause', () => {
  const b = bac({config:{pause:true}});
  ajouterMission(b, {});
  assert.strictEqual(b.ctx.agPassage_({}), 'pause');
  assert.strictEqual(b.etat.appels.length, 0);
  assert.strictEqual(b.store.get('agenceAgents/lucas').statut, 'pause');
});

test('sans clé API, la mission échoue proprement puis se bloque après 3 tentatives', () => {
  const b = bac({proprietes:{ANTHROPIC_API_KEY:''}});
  const id = ajouterMission(b, {});
  passages(b, 3);
  const m = b.store.get('agenceMissions/' + id);
  assert.strictEqual(m.statut, 'bloquee');
  assert.ok(/ANTHROPIC_API_KEY/.test(m.erreur));
});

test('reprise après interruption : verrou expiré → remise en file, puis blocage à la 3e', () => {
  const b = bac();
  const id = ajouterMission(b, {statut:'en_cours', verrouJusqua:new Date(Date.now() - 1000), tentatives:0});
  b.ctx.agReprise_();
  assert.strictEqual(b.store.get('agenceMissions/' + id).statut, 'a_faire');
  b.store.patch('agenceMissions/' + id, {statut:'en_cours', tentatives:2, verrouJusqua:new Date(Date.now() - 1000)});
  b.ctx.agReprise_();
  assert.strictEqual(b.store.get('agenceMissions/' + id).statut, 'bloquee');
});

test('une mission interrompue faute de temps reprend sa conversation sans perdre le document', () => {
  const b = bac();
  const id = ajouterMission(b, {});
  let coupe = false;
  b.etat.script = (corps, h) => { if(!coupe){ coupe = true; b.ctx.AG_DEBUT_ = Date.now() - 250000; } return null; };
  b.ctx.AG_DEBUT_ = Date.now(); b.ctx.agPassage_({});
  let m = b.store.get('agenceMissions/' + id);
  assert.strictEqual(m.statut, 'a_faire');
  assert.ok(m.conversation.length > 10 && m.documentsCrees.length === 1);
  passages(b, 1);
  m = b.store.get('agenceMissions/' + id);
  assert.strictEqual(m.statut, 'verification');
  assert.strictEqual(JSON.stringify(m.preuves), JSON.stringify(m.documentsCrees));
});

test('planification : créneaux dus selon le fuseau configuré, une seule fois par jour', () => {
  const b = bac();
  const vendredi1730Paris = new Date('2026-12-18T16:30:00Z');
  const dus = b.ctx.agCreneauxDus_({fuseau:'Europe/Paris'}, vendredi1730Paris, {});
  assert.deepStrictEqual(Array.from(dus, c => c.cle), ['matin','midi','reunion']);
  const faits = {'2026-12-18:matin':'x'};
  assert.deepStrictEqual(Array.from(b.ctx.agCreneauxDus_({fuseau:'Europe/Paris'}, vendredi1730Paris, faits), c => c.cle), ['midi','reunion']);
  /* même instant à São Paulo : 13 h 30, la réunion n'est pas encore due */
  assert.deepStrictEqual(Array.from(b.ctx.agCreneauxDus_({fuseau:'America/Sao_Paulo'}, vendredi1730Paris, {}), c => c.cle), ['matin','midi']);
  const samedi = b.ctx.agCreneauxDus_({fuseau:'Europe/Paris'}, new Date('2026-12-19T09:00:00Z'), {});
  assert.deepStrictEqual(Array.from(samedi, c => c.cle), ['samedi']); // 10 h : le point de midi n'est pas encore dû
});

test('lundi 8 h : objectifs hebdomadaires (5 leçons, 3 articles…) et idées de chaque agent', () => {
  const b = bac({config:{planification:true, missionsParPassage:0}});
  b.ctx.agMaintenant_ = () => new Date('2026-12-21T07:05:00Z'); // lundi 8 h 05 à Paris
  b.ctx.AG_DEBUT_ = Date.now(); b.ctx.agPassage_({});
  const missions = b.store.coll('agenceMissions');
  assert.strictEqual(missions.filter(m => m.agent === 'antoine' && m.type === 'lecon').length, 5);
  assert.strictEqual(missions.filter(m => m.agent === 'emma' && /Article/.test(m.titre)).length, 3);
  assert.strictEqual(missions.filter(m => /Idée argumentée/.test(m.titre)).length, 12);
  assert.ok(b.store.get('agenceConfig/planification').faits['2026-12-21:matin']);
  const avant = b.store.coll('agenceMissions').length;
  b.ctx.AG_DEBUT_ = Date.now(); b.ctx.agPassage_({});
  assert.strictEqual(b.store.coll('agenceMissions').length, avant, 'la routine ne doit pas être rejouée');
});

test('messagerie : le directeur écrit à Hugo, Hugo répond et peut créer une mission', () => {
  const b = bac({script: (corps, h) => {
    if(h.outils.includes('deleguer_mission') && !h.outils.includes('terminer_mission') && !h.resultats.length && /référencement/.test(JSON.stringify(corps.messages)))
      return h.rep([{type:'text', text:'Je lance un audit.'}, h.appel('deleguer_mission', {agent:'hugo', titre:'Audit SEO complet', description:'Audit demandé par le directeur'})]);
    return null;
  }});
  b.store.create('agenceFils/hugo/messages', {auteur:'directeur', texte:'Hugo, comment pouvons-nous améliorer notre référencement ?', ts:new Date()});
  b.store.set('agenceFils/hugo', {enAttente:true});
  passages(b, 1);
  const msgs = b.store.coll('agenceFils/hugo/messages');
  assert.ok(msgs.some(m => m.auteur === 'hugo'));
  assert.ok(msgs.filter(m => m.auteur === 'directeur').every(m => m.traite));
  assert.ok(b.store.coll('agenceMissions').some(m => m.titre === 'Audit SEO complet' && m.agent === 'hugo'));
  assert.strictEqual(b.store.get('agenceFils/hugo').enAttente, false);
});

test('fil d\'équipe : le prénom cité choisit l\'agent qui répond', () => {
  const b = bac();
  assert.strictEqual(b.ctx.agChoisirRepondant_('equipe', 'Lucas, vérifie pourquoi la plateforme est lente.'), 'lucas');
  assert.strictEqual(b.ctx.agChoisirRepondant_('equipe', 'Bonjour à tous'), 'camille');
  assert.strictEqual(b.ctx.agChoisirRepondant_('dept-data', 'Des chiffres ?'), 'nathan');
});

test('réunion hebdomadaire : 13 interventions, question du directeur traitée, compte rendu en 13 sections', () => {
  const b = bac();
  b.store.create('eleves', {prenom:'Ana', nom:'Secreta', email:'ana.secreta@example.com', niveau:'A2', status:'active', createdAt:new Date()});
  const id = b.ctx.agCreerReunion_(b.ctx.agConfig_(), 'hebdo', 'Bilan');
  b.store.create('agenceReunions/' + id + '/interventions', {auteur:'directeur', texte:'Sophie, où en sont les leçons ?', ts:new Date(), destinataire:'sophie'});
  passages(b, 1);
  const r = b.store.get('agenceReunions/' + id);
  assert.strictEqual(r.statut, 'terminee');
  const inter = b.store.coll('agenceReunions/' + id + '/interventions');
  assert.strictEqual(inter.filter(i => i.auteur !== 'directeur' && i.type !== 'reponse').length, 13);
  assert.ok(inter.some(i => i.type === 'reponse' && i.auteur === 'sophie'));
  ['Résumé de direction','Évolution de la plateforme','Nouveaux cours et exercices','Corrections techniques','Performances SEO','Évolution du trafic','Évolution des inscriptions','Actions marketing','Qualité pédagogique','Dépenses liées aux agents IA','Problèmes en attente','Décisions à prendre',"Plan d'action"].forEach(t => assert.ok(r.compteRendu.includes(t), t));
  assert.ok(/Inscriptions sur 7 jours : 1/.test(r.compteRendu));
  assert.ok(/Google Analytics ou Matomo non connecté/.test(r.compteRendu));
  /* confidentialité : aucune donnée nominative d'élève n'est envoyée au modèle */
  const envoye = JSON.stringify(b.etat.appels);
  assert.ok(!envoye.includes('ana.secreta') && !envoye.includes('Secreta'));
  const lectureEleves = b.store.requetes.filter(q => q.coll === 'eleves');
  assert.ok(lectureEleves.length && lectureEleves.every(q => JSON.stringify(q.opt.champs) === '["niveau","status","createdAt"]'));
});

test('décisions du directeur : idée approuvée, livrable refusé avec commentaire, action sensible non exécutée', () => {
  const b = bac({config:{missionsParPassage:0}});
  const idee = ajouterMission(b, {statut:'idees'});
  const livrable = ajouterMission(b, {statut:'validation', agent:'emma'});
  const prod = ajouterMission(b, {statut:'validation', agent:'lucas'});
  b.store.create('agenceValidations', {type:'idee', categorie:'idee', titre:'Idée', demandeur:'hugo', mission:idee, statut:'approuvee'});
  b.store.create('agenceValidations', {type:'livrable', categorie:'livrable', titre:'Article', demandeur:'emma', mission:livrable, statut:'refusee', commentaire:'Plus d\'exemples'});
  const vp = b.store.create('agenceValidations', {type:'action', categorie:'production', titre:'Déployer le correctif', demandeur:'lucas', mission:prod, statut:'approuvee'});
  passages(b, 1);
  assert.strictEqual(b.store.get('agenceMissions/' + idee).statut, 'a_faire');
  const l = b.store.get('agenceMissions/' + livrable);
  assert.strictEqual(l.statut, 'a_faire'); assert.ok(/Plus d'exemples/.test(l.noteDirecteur));
  assert.ok(/Exécution manuelle requise/.test(b.store.get('agenceValidations/' + vp).suite));
  assert.ok(b.store.coll('agenceValidations').every(v => v.suiteTraitee));
});

test('moindre privilège : Antoine n\'a pas accès au code, Lucas oui ; l\'observation retire la délégation', () => {
  const b = bac();
  const cfg = b.ctx.agConfig_();
  const noms = (id, mode) => Array.from(b.ctx.agOutilsDe_(id, mode || 'mission', cfg, null), o => o.name);
  assert.ok(!noms('antoine').includes('lire_code'));
  assert.ok(noms('lucas').includes('lire_code'));
  assert.ok(!noms('emma').includes('organiser_reunion') && noms('camille').includes('organiser_reunion'));
  cfg.autonomie = {lea:'observation'};
  assert.ok(!noms('lea').includes('deleguer_mission'));
  assert.throws(() => b.ctx.agExecuterOutil_({agentId:'antoine', outils: b.ctx.agOutilsDe_('antoine','mission',cfg,null)}, 'lire_code', {}), /non autorisé/);
});

test('autonomie « observation » : le livrable va directement au directeur', () => {
  const b = bac({config:{autonomie:{hugo:'observation'}}});
  const id = ajouterMission(b, {});
  passages(b, 1);
  assert.strictEqual(b.store.get('agenceMissions/' + id).statut, 'validation');
  assert.ok(b.store.coll('agenceValidations').some(v => v.mission === id && v.statut === 'en_attente'));
});

test('contrôle qualité de 18 h : Camille accepte un livrable en vérification', () => {
  const b = bac();
  const id = ajouterMission(b, {});
  passages(b, 1);
  b.ctx.AG_DEBUT_ = Date.now();
  b.ctx.agControleQualite_(b.ctx.agConfig_());
  assert.strictEqual(b.store.get('agenceMissions/' + id).statut, 'termine');
  assert.strictEqual(b.store.get('agenceAgents/hugo').stats.missionsTerminees, 1);
});

test('mesure réelle du site enregistrée comme preuve ; chemins externes refusés', () => {
  const b = bac();
  const cfg = b.ctx.agConfig_();
  const ctx = {cfg, agentId:'hugo', nom:'Hugo', mission:null, documents:[], outils: b.ctx.agOutilsDe_('hugo','mission',cfg,null)};
  const r = b.ctx.agExecuterOutil_(ctx, 'mesurer_site', {chemin:''});
  assert.strictEqual(r.mesure.titre, 'FLE');
  assert.strictEqual(r.mesure.viewport, true);
  assert.ok(b.store.get('agenceDocuments/' + r.document_id).type === 'mesure');
  assert.throws(() => b.ctx.agExecuterOutil_(ctx, 'mesurer_site', {chemin:'https://exemple.com'}), /Seul le site/);
});

test('stockage Firestore REST : requête structurée avec masque de champs et sous-collection', () => {
  const b = bac({http: (url, opts) => {
    if(url.includes('firestore.googleapis.com')) return {getResponseCode: () => 200, getContentText: () => JSON.stringify([{document:{name:'projects/p/databases/(default)/documents/agenceFils/hugo/messages/m1', fields:{texte:{stringValue:'ok'}, ts:{timestampValue:'2026-12-20T10:00:00Z'}}}}])};
  }});
  const fsStore = b.ctx.agFirestoreStore_();
  const r = fsStore.query('agenceFils/hugo/messages', {where:[['auteur','==','directeur']], orderBy:['ts','asc'], limit:5, champs:['texte']});
  assert.strictEqual(r[0].id, 'm1'); assert.strictEqual(r[0].texte, 'ok'); assert.ok(r[0].ts instanceof b.ctx.Date || r[0].ts.toISOString);
  const req = b.etat.http.at(-1);
  assert.ok(req.url.endsWith('/documents/agenceFils/hugo:runQuery'));
  const q = JSON.parse(req.opts.payload).structuredQuery;
  assert.strictEqual(q.from[0].collectionId, 'messages');
  assert.strictEqual(q.where.fieldFilter.op, 'EQUAL');
  assert.deepStrictEqual(q.select.fields, [{fieldPath:'texte'}]);
});

let ok = 0;
for(const t of tests){
  try{ t.fn(); ok++; console.log('✓ ' + t.nom); }
  catch(e){ console.log('✗ ' + t.nom + '\n   ' + (e.stack || e).split('\n').slice(0,14).join('\n   ')); }
}
console.log(`\n${ok}/${tests.length} tests réussis`);
process.exit(ok === tests.length ? 0 : 1);
