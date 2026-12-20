/* Test de bout en bout de FLE Headquarters dans Chromium (Playwright).
   Exécution : node tests/agence-ui.test.js [dossier-captures]
   La VRAIE application (index.html et tous ses scripts) est servie localement ; seul le SDK
   Firebase est remplacé par tests/outils/faux-firebase.js et l'Apps Script par une réponse
   simulée. On se connecte en professeure puis on parcourt toute la rubrique. */
const {chromium} = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const RACINE = path.join(__dirname, '..');
const CAPTURES = process.argv[2] || null;
const FAUX = fs.readFileSync(path.join(__dirname, 'outils/faux-firebase.js'), 'utf8');
const TYPES = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.svg':'image/svg+xml'};

const il = (h) => ({__date: new Date(Date.now() - h * 3600e3).toISOString()});
const AGENTS = ['camille','lucas','ines','sophie','antoine','hugo','emma','lea','nathan','gabriel','jade','adam'];
const statuts = {lucas:'travaille', antoine:'travaille', hugo:'presente', gabriel:'bloque'};
const SEED = {
  'agenceConfig/global': {pause:false, budgetMensuelUSD:60, fuseau:'Europe/Paris', modele:'claude-opus-5-5', effort:'medium', missionsParPassage:2, missionsParJourMax:6, rechercheWeb:true, objectifsHebdo:true, ideesHebdo:true, planification:true, autonomie:{lea:'observation'}},
  ['agenceCouts/' + new Date().toISOString().slice(0,7)]: {totalUSD:12.34, appels:87, tokensEntree:900000, tokensSortie:120000, recherchesWeb:6, parAgent:{lucas:3.1, antoine:4.2}},
  'agenceStats/2026-12-19': {date:'2026-12-19', ressourcesAgence:3, ressourcesParNiveau:{A1:2, B1:1}, plateforme:{eleves:{total:42, inscriptions7j:3, inscriptions30j:9, parNiveau:{A1:12, A2:10, B1:8}}, programme:{fiches:28, fichesParNiveau:{A0:4, A1:6, A2:6, B1:6, B2:6}, parcoursElevePublies:5}, ressources:{publiees:14}}},
  'agenceMissions/m1': {titre:'Audit technique hebdomadaire', description:'Analyse du code', agent:'lucas', statut:'en_cours', priorite:2, source:'planificateur', type:'standard', progression:45, preuves:[], creeLe:il(3), majLe:il(0.1)},
  'agenceMissions/m2': {titre:'Leçon : le passé composé (A2)', description:'Leçon complète', agent:'antoine', statut:'en_cours', priorite:1, source:'directeur', type:'lecon', progression:30, preuves:[], creeLe:il(2), majLe:il(0.2)},
  'agenceMissions/m3': {titre:'Rapport qualité', description:'Règles Firestore', agent:'gabriel', statut:'bloquee', priorite:2, source:'camille', type:'standard', blocage:'Accès manquant : console Firebase', preuves:[], creeLe:il(30), majLe:il(1)},
  'agenceMissions/m4': {titre:'Article : réussir le DELF B2', description:'Article', agent:'emma', statut:'termine', priorite:2, source:'planificateur', type:'standard', progression:100, preuves:['d1'], resultat:'Article livré', creeLe:il(50), majLe:il(5)},
  'agenceMissions/m5': {titre:'Audit SEO hebdomadaire', description:'Audit', agent:'hugo', statut:'validation', priorite:2, source:'directeur', type:'standard', progression:90, preuves:['d2'], creeLe:il(20), majLe:il(2)},
  'agenceMissions/m6': {titre:'Badges de régularité', description:'Idée', agent:'jade', statut:'idees', priorite:2, source:'jade', type:'standard', preuves:[], creeLe:il(6), majLe:il(6)},
  'agenceMissions/m7': {titre:'Calendrier éditorial', description:'Plan', agent:'lea', statut:'a_faire', priorite:3, source:'camille', type:'standard', preuves:[], creeLe:il(1), majLe:il(1)},
  'agenceDocuments/d1': {titre:'Réussir le DELF B2', type:'article', agent:'emma', mission:'m4', statut:'valide_interne', niveau:'B2', competence:'production_ecrite', contenu:'# Réussir le DELF B2\n\n**Conseil** : lisez *régulièrement*.\n\n- point 1\n- point 2\n\n<img src=x onerror="window.__XSS=1">\n\n| Épreuve | Durée |\n|---|---|\n| CO | 30 min |', creeLe:il(5)},
  'agenceDocuments/d2': {titre:'Audit SEO — semaine 51', type:'audit', agent:'hugo', mission:'m5', statut:'a_valider', contenu:'## Constats\nTitre de page trop court.', creeLe:il(2)},
  'agenceValidations/v1': {type:'livrable', categorie:'livrable', titre:'Livrable : Audit SEO hebdomadaire', details:'Audit prêt.', document:'d2', demandeur:'hugo', mission:'m5', statut:'en_attente', creeLe:il(2)},
  'agenceValidations/v2': {type:'idee', categorie:'idee', titre:'Badges de régularité', details:'Récompenser 5 jours de pratique.', demandeur:'jade', mission:'m6', statut:'en_attente', evaluation:{impact:4, cout:2, difficulte:2, urgence:3, valeurPedagogique:4, risques:'Pression excessive', score:15}, creeLe:il(6)},
  'agenceValidations/v3': {type:'action', categorie:'production', titre:'Mettre à jour le SDK Firebase', details:'Passage en 12.16', demandeur:'lucas', mission:'', statut:'en_attente', creeLe:il(4)},
  'agenceReunions/r1': {titre:'Réunion hebdomadaire du 18/12/2026', type:'hebdo', statut:'terminee', ordre:['camille','lucas','camille:cloture'], index:3, creeLe:il(48), debut:il(48), compteRendu:'# Réunion hebdomadaire\n## 1. Résumé de direction\nSemaine productive.\n## 6. Évolution du trafic\nDonnée indisponible.'},
  'agenceReunions/r1/interventions/i1': {auteur:'camille', texte:'Bonjour à tous, ouvrons la réunion.', type:'ouverture', ts:il(48)},
  'agenceReunions/r1/interventions/i2': {auteur:'lucas', texte:'Cette semaine : **audit** du code.', type:'presentation', faits:'{"terminees":[]}', ts:il(47.9)},
  'agenceReunions/r1/interventions/i3': {auteur:'directeur', texte:'Merci Lucas.', type:'question', traite:true, ts:il(47.8)},
  'agenceFils/hugo': {dernier:'Audit prêt pour vous.', dernierAuteur:'hugo', nonLuDirecteur:true, maj:il(1)},
  'agenceFils/hugo/messages/x1': {auteur:'hugo', texte:'Audit prêt pour vous.', ts:il(1)},
  'agenceJournal/j1': {type:'mission', message:'Nouvelle mission pour Lucas Bernard', ts:il(3), agent:'camille'}
};
AGENTS.forEach(a => SEED['agenceAgents/' + a] = {statut: statuts[a] || 'disponible', missionId: a === 'lucas' ? 'm1' : a === 'antoine' ? 'm2' : '', missionTitre: a === 'lucas' ? 'Audit technique hebdomadaire' : a === 'antoine' ? 'Leçon : le passé composé (A2)' : '', progression: a === 'lucas' ? 45 : 0, activite: statuts[a] === 'presente' ? 'Attend votre décision : Audit SEO' : '', memoire: a === 'sophie' ? [{note:'Privilégier les situations authentiques', par:'sophie', le:il(10)}] : [], stats:{missionsTerminees: a === 'emma' ? 1 : 0, documents: a === 'emma' ? 1 : 0, idees: a === 'jade' ? 1 : 0}});

function serveur(){
  return new Promise(ok => {
    const s = http.createServer((req, res) => {
      const p = path.join(RACINE, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
      if(!p.startsWith(RACINE) || !fs.existsSync(p) || fs.statSync(p).isDirectory()){ res.writeHead(404); res.end(); return; }
      res.writeHead(200, {'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream'}); fs.createReadStream(p).pipe(res);
    }).listen(0, () => ok(s));
  });
}

(async () => {
  const srv = await serveur();
  const base = `http://localhost:${srv.address().port}/`;
  const navigateur = await chromium.launch();
  const erreurs = [];
  const appelsMoteur = [];
  async function page(options){
    const ctx = await navigateur.newContext(Object.assign({viewport:{width:1440, height:1000}, deviceScaleFactor:1}, options || {}));
    const p = await ctx.newPage();
    p.on('pageerror', e => erreurs.push('pageerror: ' + e.message));
    p.on('console', m => { if(m.type() === 'error') erreurs.push('console: ' + m.text()); });
    await p.addInitScript(s => { window.__SEED = s; }, SEED);
    await p.route(/cdnjs\.cloudflare\.com\/.*firebase-app-compat/, r => r.fulfill({contentType:'text/javascript', body:FAUX}));
    await p.route(/cdnjs\.cloudflare\.com\/.*firebase-(auth|firestore)-compat/, r => r.fulfill({contentType:'text/javascript', body:''}));
    await p.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await p.route(/script\.google\.com/, r => { const d = JSON.parse(r.request().postData() || '{}'); appelsMoteur.push(d);
      const rep = d.action !== 'agence' ? {ok:true} : d.op === 'etat' ? {ok:true, cleApi:true, github:false, declencheur:true, pause:false, budgetRestant:47.66} : d.op === 'reunion' ? {ok:true, reunionId:'r1', statut:'terminee'} : {ok:true, repondants:['hugo'], bilan:{missions:[]}};
      r.fulfill({contentType:'application/json', body:JSON.stringify(rep)}); });
    await p.goto(base);
    await p.click('text=Se connecter');
    await p.fill('#si-email', 'prof@example.com'); await p.fill('#si-pw', 'motdepasse');
    await p.click('#si-btn');
    await p.waitForSelector('#sidebar >> text=FLE Headquarters', {state:'attached'});
    return p;
  }
  const capture = async (p, nom) => { if(CAPTURES) await p.screenshot({path: path.join(CAPTURES, nom + '.png'), fullPage: false}); };
  const tests = [];
  const test = (nom, fn) => tests.push({nom, fn});
  let P;

  test('la rubrique apparaît dans le menu professeure, avec le compteur de décisions', async () => {
    P = await page();
    await P.click('#sidebar >> text=FLE Headquarters');
    await P.waitForSelector('#hq-canvas');
    const onglets = await P.$$eval('.subnav-tab', t => t.map(x => x.textContent.trim()));
    ['Open space','Tableau de bord','Missions (Kanban)','Centre de validation','Messagerie','Réunions','Documents','Réglages'].forEach(o => assert.ok(onglets.some(t => t.startsWith(o)), o));
    assert.ok(/3 décisions en attente/.test(await P.textContent('#hq-tete')));
  });

  test('open space : canvas dessiné, personnages placés selon leur statut réel', async () => {
    await P.waitForFunction(() => { const h = hqOS.persos.hugo; return h && h.x < 6 && h.y > 5 && h.y < 11; }, null, {timeout: 15000}).catch(() => {});
    await P.waitForTimeout(800);
    await capture(P, 'hq-openspace');
    const r = await P.evaluate(() => {
      const c = document.getElementById('hq-canvas'), ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data; let couleurs = new Set();
      for(let i = 0; i < d.length; i += 4 * 997) couleurs.add(d[i] + ',' + d[i+1] + ',' + d[i+2]);
      const P = hqOS.persos;
      return {couleurs: couleurs.size, lucas: [P.lucas.x, P.lucas.y, P.lucas.pose], hugo: [P.hugo.x, P.hugo.y], gabriel: P.gabriel.pose, n: Object.keys(P).length};
    });
    assert.ok(r.couleurs > 40, 'canvas presque vide');
    assert.strictEqual(r.n, 12);
    assert.deepStrictEqual(r.lucas, [15.8, 2.25, 'tape']);   // à son bureau, tape au clavier
    assert.ok(r.hugo[0] < 6 && r.hugo[1] > 5 && r.hugo[1] < 11, 'Hugo doit être dans le bureau du directeur'); // presente
  });

  test('un changement de statut réel déplace le personnage (réunion)', async () => {
    await P.evaluate(() => window.__FAUX.ecrire('agenceAgents/sophie', {statut:'reunion'}, 'merge'));
    await P.waitForTimeout(2600);
    const s = await P.evaluate(() => [hqOS.persos.sophie.x, hqOS.persos.sophie.y]);
    assert.ok(s[0] >= 7 && s[0] <= 13 && s[1] <= 6, 'Sophie doit être dans la salle de réunion : ' + s);
  });

  test('animations décoratives : seulement pour les agents disponibles, et signalées', async () => {
    const r = await P.evaluate(() => { Object.values(hqOS.persos).forEach(p => p.prochain = 0); return new Promise(ok => setTimeout(() => ok(Object.values(hqOS.persos).filter(p => p.decor).map(p => p.id)), 300)); });
    assert.ok(r.length > 0, 'aucune animation décorative');
    assert.ok(!r.some(id => ['lucas','antoine','hugo','gabriel','sophie'].includes(id)), 'animation décorative sur un agent occupé : ' + r);
    await P.uncheck('#hq-decor'); await P.waitForTimeout(200);
    assert.strictEqual(await P.evaluate(() => Object.values(hqOS.persos).filter(p => p.decor).length), 0);
  });

  test('clic sur un personnage : fiche complète et messagerie individuelle', async () => {
    const pos = await P.evaluate(() => { const r = document.getElementById('hq-canvas').getBoundingClientRect(); const p = hqOS.persos.lucas; return [r.left + p.sx, r.top + p.sy - 20]; });
    await P.mouse.click(pos[0], pos[1]);
    await P.waitForSelector('#hq-modale >> text=Lucas Bernard');
    const t = await P.textContent('#hq-fiche');
    ['Développeur Full Stack','Méthodique','Travaille sur une mission','Audit technique hebdomadaire','Progression réelle : 45 %','Missions terminées','Coût IA du mois','Compétences','Objectifs'].forEach(x => assert.ok(t.includes(x), x));
    await capture(P, 'hq-fiche');
    await P.click('#hq-fiche >> role=tab[name="Messagerie"]');
    await P.fill('#hq-fiche-saisie', 'Lucas, vérifie pourquoi la plateforme est lente.');
    await P.press('#hq-fiche-saisie', 'Enter');
    await P.waitForTimeout(400);
    const e = await P.evaluate(() => window.__ECRITURES.filter(x => x.chemin.startsWith('agenceFils/lucas')));
    assert.ok(e.some(x => x.donnees.auteur === 'directeur' && /plateforme est lente/.test(x.donnees.texte) && x.donnees.traite === false));
    assert.ok(e.some(x => x.chemin === 'agenceFils/lucas' && x.donnees.enAttente === true));
    assert.ok(appelsMoteur.some(a => a.op === 'repondre' && a.fil === 'lucas' && a.idToken === 'jeton-test'));
    await P.evaluate(() => window.__FAUX.ecrire('agenceFils/lucas/messages/rep', {auteur:'lucas', texte:'Je lance un **audit de performance** (mission créée).', ts: window.__FAUX.Timestamp.now()}, 'set'));
    await P.waitForSelector('#hq-fiche-msgs >> text=audit de performance');
    await P.keyboard.press('Escape');
    assert.strictEqual(await P.$('#hq-modale'), null);
  });

  test('tableau de bord : indicateurs réels et données indisponibles signalées', async () => {
    await P.click('.subnav-tab >> text=Tableau de bord');
    await P.waitForSelector('.hq-kpis');
    const t = await P.textContent('#hq-vue');
    ['Agents actifs','Missions bloquées','12,34 $','Google Analytics ou Matomo','Search Console','42','28 fiche(s)','Badges de régularité','Calendrier de l\'équipe'].forEach(x => assert.ok(t.includes(x), x));
    await capture(P, 'hq-tableau');
  });

  test('Kanban : 6 colonnes, création d\'une mission par le directeur', async () => {
    await P.click('.subnav-tab >> text=Missions (Kanban)');
    await P.waitForSelector('.hq-kanban');
    const cols = await P.$$eval('.hq-col-t', c => c.map(x => x.textContent.replace(/\d+$/, '').trim()));
    assert.deepStrictEqual(cols, ['Idées','À faire','En cours','En vérification','En attente de ma validation','Terminé']);
    assert.ok((await P.textContent('.hq-kanban')).includes('Bloquée'));
    await capture(P, 'hq-kanban');
    await P.click('text=+ Nouvelle mission');
    await P.selectOption('select[name=agent]', 'sophie');
    await P.fill('input[name=titre]', 'Créer un parcours de français professionnel B1');
    await P.selectOption('select[name=type]', 'lecon');
    await P.click('text=Confier la mission');
    await P.waitForTimeout(300);
    const m = await P.evaluate(() => window.__ECRITURES.find(x => x.chemin.startsWith('agenceMissions/') && x.donnees.titre && x.donnees.titre.includes('professionnel B1')));
    assert.ok(m && m.donnees.source === 'directeur' && m.donnees.statut === 'a_faire' && m.donnees.agent === 'sophie' && m.donnees.type === 'lecon');
  });

  test('centre de validation : approbation en un clic', async () => {
    await P.click('.subnav-tab >> text=Centre de validation');
    await P.waitForSelector('.hq-validation');
    assert.strictEqual(await P.$$eval('.hq-validation', v => v.length), 3);
    assert.ok((await P.textContent('#hq-vue')).includes('Modification en production'));
    await capture(P, 'hq-validations');
    await P.fill('#hq-com-v2', 'Bonne idée, sans pression.');
    await P.click('.hq-validation:has-text("Badges de régularité") >> text=Approuver');
    await P.waitForTimeout(300);
    const v = await P.evaluate(() => window.__FAUX.lire('agenceValidations/v2'));
    assert.strictEqual(v.statut, 'approuvee'); assert.strictEqual(v.commentaire, 'Bonne idée, sans pression.'); assert.ok(v.decideLe);
  });

  test('messagerie collective par département', async () => {
    await P.click('.subnav-tab >> text=Messagerie');
    await P.waitForSelector('.hq-fils');
    const fils = await P.textContent('.hq-fils');
    ['Toute l\'équipe','Développement & qualité','Pédagogie','Marketing, SEO & international','Studio de création','Statistiques','Hugo Martin'].forEach(x => assert.ok(fils.includes(x), x));
    await P.click('.hq-fil:has-text("Hugo Martin")');
    await P.waitForSelector('#hq-msgs >> text=Audit prêt pour vous.');
    await P.click('.hq-fil:has-text("Toute l\'équipe")');
    await P.fill('#hq-saisie', 'Camille, organise une réunion avec toute l\'équipe.');
    await P.click('.hq-conv-saisie >> text=Envoyer');
    await P.waitForTimeout(300);
    assert.ok(appelsMoteur.some(a => a.op === 'repondre' && a.fil === 'equipe'));
    await capture(P, 'hq-messagerie');
  });

  test('réunions : consultation en différé, données utilisées, compte rendu exportable', async () => {
    await P.click('.subnav-tab >> text=Réunions');
    await P.click('text=Réunion hebdomadaire du 18/12/2026');
    await P.waitForSelector('#hq-reunion-msgs >> text=ouvrons la réunion');
    const t = await P.textContent('#hq-vue');
    ['Terminée — consultation en différé','Compte rendu','Exporter en PDF','Résumé de direction','Données réelles utilisées'].forEach(x => assert.ok(t.includes(x), x));
    await capture(P, 'hq-reunion');
    const [popup] = await Promise.all([P.waitForEvent('popup'), P.click('text=Exporter en PDF')]);
    await popup.waitForLoadState();
    assert.ok((await popup.textContent('body')).includes('Résumé de direction'));
    await popup.close();
  });

  test('documents : rendu Markdown sûr (pas d\'injection HTML)', async () => {
    await P.click('.subnav-tab >> text=Documents');
    await P.waitForSelector('#hq-docs table');
    await P.click('text=Réussir le DELF B2');
    await P.waitForSelector('.hq-doc');
    assert.strictEqual(await P.$$eval('.hq-doc img', i => i.length), 0);
    assert.strictEqual(await P.evaluate(() => window.__XSS), undefined);
    assert.ok(await P.$('.hq-doc strong') && await P.$('.hq-doc table'));
    assert.ok((await P.textContent('.hq-doc')).includes('<img src=x'));
    await P.keyboard.press('Escape');
  });

  test('réglages : pause générale, budget, autonomie', async () => {
    await P.click('.subnav-tab >> text=Réglages');
    await P.waitForSelector('text=Niveaux d\'autonomie');
    P.once('dialog', d => d.accept());
    await P.click('#hq-tete >> text=Pause générale');
    await P.waitForSelector('#hq-tete >> text=Agence en pause');
    assert.strictEqual((await P.evaluate(() => window.__FAUX.lire('agenceConfig/global'))).pause, true);
    await P.selectOption('select[aria-label="Autonomie de Emma"]', 'etendue');
    await P.waitForTimeout(200);
    assert.strictEqual((await P.evaluate(() => window.__FAUX.lire('agenceConfig/global'))).autonomie.emma, 'etendue');
    await P.fill('input[name=budget]', '80'); await P.click('#hq-vue >> text=Enregistrer');
    await P.waitForTimeout(200);
    assert.strictEqual((await P.evaluate(() => window.__FAUX.lire('agenceConfig/global'))).budgetMensuelUSD, 80);
    await P.click('#hq-vue >> text=Vérifier le moteur');
    await P.waitForSelector('#hq-vue >> text=Budget restant');
    await capture(P, 'hq-reglages');
    /* en pause, tout le monde est à l'espace détente */
    await P.click('.subnav-tab >> text=Open space'); await P.waitForTimeout(3500);
    const ys = await P.evaluate(() => Object.values(hqOS.persos).map(p => [p.x, p.y]));
    assert.ok(ys.every(([x,y]) => x >= 16 && y >= 11), 'agents hors de l\'espace détente pendant la pause');
  });

  test('mobile : pas de débordement horizontal, open space et messagerie utilisables', async () => {
    const M = await page({viewport:{width:390, height:844}, deviceScaleFactor:2, isMobile:true, hasTouch:true});
    await M.evaluate(() => { teacherTab = 'hq-tableau'; screen = 'teacher'; render(); });
    await M.waitForSelector('.hq-kpis');
    const deb = await M.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(deb <= 1, 'débordement horizontal de ' + deb + ' px');
    await M.evaluate(() => { setTeacherTab('hq-openspace'); });
    await M.waitForTimeout(1200);
    if(CAPTURES) await M.screenshot({path: path.join(CAPTURES, 'hq-mobile.png')});
    const w = await M.evaluate(() => document.getElementById('hq-canvas').getBoundingClientRect().width);
    assert.ok(w > 300 && w <= 390);
    await M.context().close();
  });

  test('aucune erreur JavaScript pendant le parcours', async () => {
    const vraies = erreurs.filter(e => !/favicon|ERR_FAILED|net::|fonts/.test(e));
    assert.deepStrictEqual(vraies, []);
  });

  let ok = 0;
  for(const t of tests){
    try{ await t.fn(); ok++; console.log('✓ ' + t.nom); }
    catch(e){ console.log('✗ ' + t.nom + '\n   ' + String(e.stack || e).split('\n').slice(0, 6).join('\n   ')); if(P && CAPTURES) await P.screenshot({path: path.join(CAPTURES, 'echec.png')}).catch(()=>{}); }
  }
  console.log(`\n${ok}/${tests.length} tests réussis`);
  await navigateur.close(); srv.close();
  process.exit(ok === tests.length ? 0 : 1);
})();
