/* ======================= FLE HEADQUARTERS — INTERFACE DU DIRECTEUR =======================
   Rubrique privée de l'espace professeure (même contrôle d'accès que le reste : navGuard +
   règles Firestore isTeacher()). Le navigateur LIT l'état de l'agence en temps réel et
   n'écrit que ce que les règles autorisent : messages du directeur, missions du directeur,
   décisions, réglages, autonomie. Tout le travail des agents est fait par le moteur
   serveur (apps-script/Agence.gs). Rien n'est simulé ici : les animations purement
   décoratives de l'open space sont signalées comme telles (js/27-agence-openspace.js). */

const HQ = {
  pret:false, ecoutes:[], agents:{}, config:null, missions:[], validations:[], couts:null,
  reunions:[], fils:{}, stats:[], moteur:null, vue:null,
  ui:{kanbanAgent:'', fil:'equipe', reunion:null, docFiltre:{type:'', agent:'', statut:''}, doc:null, fiche:null, ficheOnglet:'apercu'},
  ecoutesLocales:{}
};
const HQ_TABS = ['hq-openspace','hq-tableau','hq-kanban','hq-validations','hq-messagerie','hq-reunions','hq-documents','hq-reglages'];
const HQ_TYPES_DOC = {lecon:'Leçon', exercice:'Exercice', examen:'Examen blanc', article:'Article', guide:'Guide', faq:'FAQ', audit:'Audit', rapport:'Rapport', correctif:'Correctif', maquette:'Maquette', publication_sociale:'Publication sociale', newsletter:'Newsletter', etude:'Étude', plan:'Plan / idée', compte_rendu:'Compte rendu', mesure:'Mesure', autre:'Autre'};
const HQ_STATUT_DOC = {brouillon:'Brouillon', en_relecture:'En relecture', corrections:'Corrections demandées', a_valider:'À valider', valide_interne:'Validé (interne)', valide:'Validé par vous', refuse:'Refusé', remplace:'Remplacé', mesure:'Mesure', publie_interne:'Interne'};
const HQ_CATEGORIES = {idee:'Idée', livrable:'Livrable', publication_contenu:'Publication de contenu', production:'Modification en production', suppression:'Suppression de données', depense:'Dépense', publication_externe:'Publication externe', email:'Envoi d\'e-mail', tarifs:'Tarifs', donnees_personnelles:'Données personnelles', transformation_majeure:'Transformation majeure'};
const HQ_ROUTINES = [
  {h:'8 h', jours:'Lun–ven', txt:'Analyse, incidents, priorités, attribution des missions (Camille)'},
  {h:'12 h', jours:'Tous les jours', txt:'Point d\'avancement et blocages (sans IA, chiffres réels)'},
  {h:'17 h', jours:'Vendredi', txt:'Réunion hebdomadaire et compte rendu'},
  {h:'18 h', jours:'Tous les jours', txt:'Contrôle qualité des livrables et mise à jour du tableau de bord'},
  {h:'9 h', jours:'Samedi', txt:'Veille pédagogique, technologique et concurrentielle'},
  {h:'10 h', jours:'Dimanche', txt:'Maintenance légère'},
  {h:'toutes les 10 min', jours:'En continu', txt:'File de missions, messages, réunions, décisions, reprises'}
];
const HQ_THEMES = ['Réunion stratégique & objectifs','Améliorations techniques et pédagogiques','Contenus & SEO','Développement, marketing, innovation','Tests, vérifications & bilan','Veille','Maintenance & préparation'];

/* ---------- Utilitaires ---------- */
function hqDate(v){ if(!v) return null; if(v.toDate) return v.toDate(); if(v instanceof Date) return v; const d = new Date(v); return isNaN(d) ? null : d; }
function hqQuand(v){
  const d = hqDate(v); if(!d) return '—';
  const s = (Date.now() - d.getTime()) / 1000;
  if(s < 60) return "à l'instant"; if(s < 3600) return `il y a ${Math.floor(s/60)} min`; if(s < 86400) return `il y a ${Math.floor(s/3600)} h`;
  return d.toLocaleDateString('fr-FR', {day:'2-digit', month:'short'}) + ' ' + d.toLocaleTimeString('fr-FR', {hour:'2-digit', minute:'2-digit'});
}
function hqNom(id){ if(id === 'directeur') return 'Vous'; const a = agenceAgent(id); return a ? a.prenom + ' ' + a.nom : ({planificateur:'Planificateur', circuit:'Circuit de validation'}[id] || id || '—'); }
function hqPrenom(id){ if(id === 'directeur') return 'Vous'; const a = agenceAgent(id); return a ? a.prenom : hqNom(id); }
function hqMois(){ const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0'); }
function hqUSD(n){ return (Number(n)||0).toLocaleString('fr-FR', {minimumFractionDigits:2, maximumFractionDigits:2}) + ' $'; }
function hqBadge(texte, ton){ return `<span class="hq-badge hq-badge-${ton||'neutre'}">${esc(texte)}</span>`; }
function hqStatutAgent(id){ const a = HQ.agents[id] || {}; return (HQ.config && HQ.config.pause) ? 'pause' : (a.statut || 'disponible'); }

/* Markdown minimal et sûr : tout est échappé, puis un sous-ensemble est mis en forme. */
function hqMarkdown(src){
  const lignes = String(src || '').replace(/\r/g,'').split('\n');
  let html = '', liste = null, code = false, tableau = [];
  const inline = t => esc(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  const fermerListe = () => { if(liste){ html += `</${liste}>`; liste = null; } };
  const fermerTableau = () => {
    if(!tableau.length) return;
    const rangs = tableau.filter(l => !/^\s*\|?\s*:?-{2,}/.test(l)).map(l => l.trim().replace(/^\||\|$/g,'').split('|'));
    html += '<div class="hq-table-wrap"><table class="hq-table">' + rangs.map((r,i) => '<tr>' + r.map(c => i === 0 ? `<th>${inline(c.trim())}</th>` : `<td>${inline(c.trim())}</td>`).join('') + '</tr>').join('') + '</table></div>';
    tableau = [];
  };
  for(const l of lignes){
    if(/^```/.test(l)){ fermerListe(); fermerTableau(); html += code ? '</code></pre>' : '<pre class="hq-pre"><code>'; code = !code; continue; }
    if(code){ html += esc(l) + '\n'; continue; }
    if(/^\s*\|.*\|\s*$/.test(l)){ fermerListe(); tableau.push(l); continue; } else fermerTableau();
    let m;
    if((m = l.match(/^(#{1,4})\s+(.*)/))){ fermerListe(); const n = Math.min(6, m[1].length + 1); html += `<h${n}>${inline(m[2])}</h${n}>`; continue; }
    if((m = l.match(/^\s*[-*]\s+(.*)/))){ if(liste !== 'ul'){ fermerListe(); html += '<ul>'; liste = 'ul'; } html += `<li>${inline(m[1])}</li>`; continue; }
    if((m = l.match(/^\s*\d+[.)]\s+(.*)/))){ if(liste !== 'ol'){ fermerListe(); html += '<ol>'; liste = 'ol'; } html += `<li>${inline(m[1])}</li>`; continue; }
    if(/^\s*>\s?/.test(l)){ fermerListe(); html += `<blockquote>${inline(l.replace(/^\s*>\s?/,''))}</blockquote>`; continue; }
    if(!l.trim()){ fermerListe(); continue; }
    fermerListe(); html += `<p>${inline(l)}</p>`;
  }
  fermerListe(); fermerTableau(); if(code) html += '</code></pre>';
  return html;
}

/* ---------- Données temps réel ---------- */
function hqDemarrer(){
  if(HQ.pret || !db) return;
  HQ.pret = true;
  const erreur = (quoi) => (e) => { console.error('HQ ' + quoi, e); HQ.erreur = (e && e.code === 'permission-denied') ? "Accès refusé par Firestore : publiez la nouvelle version de firestore.rules (voir docs/AGENCE.md)." : ('Lecture impossible (' + quoi + ').'); hqRafraichir(); };
  const ecoute = (ref, fn, quoi) => HQ.ecoutes.push(ref.onSnapshot(fn, erreur(quoi)));
  ecoute(db.collection('agenceAgents'), s => { HQ.agents = {}; s.forEach(d => HQ.agents[d.id] = d.data()); hqRafraichir(); }, 'agents');
  ecoute(db.collection('agenceConfig').doc('global'), d => { HQ.config = d.exists ? d.data() : null; hqRafraichir(); }, 'configuration');
  ecoute(db.collection('agenceMissions').orderBy('majLe','desc').limit(400), s => { HQ.missions = s.docs.map(d => ({id:d.id, ...d.data()})); hqRafraichir(); }, 'missions');
  ecoute(db.collection('agenceValidations').orderBy('creeLe','desc').limit(150), s => { HQ.validations = s.docs.map(d => ({id:d.id, ...d.data()})); hqRafraichir(); }, 'validations');
  ecoute(db.collection('agenceCouts').doc(hqMois()), d => { HQ.couts = d.exists ? d.data() : null; hqRafraichir(); }, 'coûts');
  ecoute(db.collection('agenceReunions').orderBy('creeLe','desc').limit(30), s => { HQ.reunions = s.docs.map(d => ({id:d.id, ...d.data()})); hqRafraichir(); }, 'réunions');
  ecoute(db.collection('agenceFils'), s => { HQ.fils = {}; s.forEach(d => HQ.fils[d.id] = d.data()); hqRafraichir(); }, 'messagerie');
  ecoute(db.collection('agenceStats').orderBy('date','desc').limit(14), s => { HQ.stats = s.docs.map(d => d.data()); hqRafraichir(); }, 'statistiques');
}
function hqArreter(){ HQ.ecoutes.forEach(f => { try{ f(); }catch(e){} }); HQ.ecoutes = []; HQ.pret = false; Object.values(HQ.ecoutesLocales).forEach(f => { try{ f(); }catch(e){} }); HQ.ecoutesLocales = {}; }
function hqEcouteLocale(cle, ref, fn){
  if(HQ.ecoutesLocales[cle]) HQ.ecoutesLocales[cle]();
  HQ.ecoutesLocales[cle] = ref.onSnapshot(fn, e => console.error('HQ ' + cle, e));
}
function hqValidationsEnAttente(){ return HQ.validations.filter(v => v.statut === 'en_attente'); }

let hqRafraichirPrevu = false;
function hqRafraichir(){
  if(hqRafraichirPrevu) return;
  hqRafraichirPrevu = true;
  requestAnimationFrame(() => {
    hqRafraichirPrevu = false;
    if(typeof screen === 'undefined' || screen !== 'teacher' || HQ_TABS.indexOf(teacherTab) < 0) return;
    const tete = document.getElementById('hq-tete'); if(tete) tete.innerHTML = hqTeteHTML();
    if(typeof hqOpenspaceMaj === 'function') hqOpenspaceMaj();
    /* Les vues avec saisie ne sont pas redessinées entières (focus et texte préservés). */
    const vue = HQ.vue;
    const actif = document.activeElement;
    const saisie = actif && /INPUT|TEXTAREA|SELECT/.test(actif.tagName) && actif.closest('#hq-vue');
    if(vue === 'hq-messagerie'){ hqMessagerieListe(); return; }
    if(vue === 'hq-reunions' && HQ.ui.reunion){ hqReunionTete(); return; }
    if(vue === 'hq-openspace'){ hqOpenspaceCote(); }
    else if(!saisie){ const fn = HQ_VUES[vue]; if(fn) fn(); }
    if(HQ.ui.fiche) hqFicheMaj();
  });
}

/* ---------- Écriture (limitée par les règles) ---------- */
async function hqMoteur(op, extra){
  try{ return await callDriveScript({action:'agence', op, ...(extra||{})}); }
  catch(e){ return {ok:false, error:e.message || String(e)}; }
}
async function hqCreerMission(agent, titre, description, priorite, type){
  if(!agent || !titre.trim()) throw new Error('Agent et titre obligatoires.');
  await db.collection('agenceMissions').add({
    titre:titre.trim().slice(0,200), description:String(description||'').slice(0,6000), agent, statut:'a_faire', priorite:Number(priorite)||2,
    source:'directeur', type: type === 'lecon' ? 'lecon' : 'standard', circuitEtape:-1, progression:0, tentatives:0, preuves:[],
    creeLe:firebase.firestore.FieldValue.serverTimestamp(), majLe:firebase.firestore.FieldValue.serverTimestamp()
  });
}
async function hqEnvoyerMessage(fil, texte, destinataire){
  texte = String(texte||'').trim(); if(!texte) return;
  const ts = firebase.firestore.FieldValue.serverTimestamp();
  const lot = db.batch();
  lot.set(db.collection('agenceFils').doc(fil).collection('messages').doc(), {auteur:'directeur', texte:texte.slice(0,4000), ts, traite:false});
  lot.set(db.collection('agenceFils').doc(fil), {enAttente:true, dernier:texte.slice(0,140), dernierAuteur:'directeur', maj:ts, nonLuDirecteur:false}, {merge:true});
  await lot.commit();
  hqAttente[fil] = Date.now(); hqMessagerieListe();
  const r = await hqMoteur('repondre', {fil});
  delete hqAttente[fil];
  if(!r.ok) hqToast("Message enregistré. Réponse au prochain passage du moteur (10 min au plus) : " + r.error, 'warning');
  hqMessagerieListe();
}
const hqAttente = {};
async function hqDecider(id, decision){
  const champ = document.getElementById('hq-com-' + id);
  const commentaire = champ ? champ.value.trim().slice(0,2000) : '';
  try{
    await db.collection('agenceValidations').doc(id).update({statut: decision, commentaire, decideLe: firebase.firestore.FieldValue.serverTimestamp()});
    hqToast(decision === 'approuvee' ? 'Approuvé. Les agents en tiennent compte au prochain passage.' : 'Refusé.' + (commentaire ? ' Votre commentaire est transmis.' : ''), 'success');
  }catch(e){ hqToast('Décision non enregistrée : ' + e.message, 'danger'); }
}
async function hqConfig(patch){
  try{ await db.collection('agenceConfig').doc('global').set(patch, {merge:true}); hqToast('Réglage enregistré.', 'success'); }
  catch(e){ hqToast('Réglage non enregistré : ' + e.message, 'danger'); }
}
function hqToast(msg, ton){
  let z = document.getElementById('hq-toasts');
  if(!z){ z = document.createElement('div'); z.id = 'hq-toasts'; z.className = 'hq-toasts'; z.setAttribute('role','status'); z.setAttribute('aria-live','polite'); document.body.appendChild(z); }
  const t = document.createElement('div'); t.className = 'hq-toast hq-toast-' + (ton||'info'); t.textContent = msg; z.appendChild(t);
  setTimeout(() => t.remove(), 6000);
}

/* ---------- En-tête commun : état de l'agence ---------- */
function hqTeteHTML(){
  const c = HQ.config;
  const consomme = HQ.couts ? HQ.couts.totalUSD : 0, budget = c ? (c.budgetMensuelUSD || 0) : 0;
  const pct = budget ? Math.min(100, Math.round(consomme / budget * 100)) : 0;
  const actifs = AGENCE_EQUIPE.filter(a => ['travaille','reunion'].includes(hqStatutAgent(a.id))).length;
  const enAttente = hqValidationsEnAttente().length;
  const etat = !c ? hqBadge('Moteur non installé', 'warning') : c.pause ? hqBadge('Agence en pause', 'warning') : hqBadge('Agence active', 'success');
  return `
    <div class="hq-tete-etat">${etat}
      <span class="hq-kpi-mini"><strong>${actifs}</strong> agent${actifs>1?'s':''} actif${actifs>1?'s':''}</span>
      <button type="button" class="hq-kpi-mini hq-lien" onclick="setTeacherTab('hq-validations')"><strong>${enAttente}</strong> décision${enAttente>1?'s':''} en attente</button>
      <span class="hq-kpi-mini" title="Coût estimé à partir des jetons facturés">IA : <strong>${hqUSD(consomme)}</strong> / ${hqUSD(budget)}
        <span class="hq-jauge" aria-hidden="true"><span style="width:${pct}%" class="${pct>=90?'hq-jauge-rouge':pct>=70?'hq-jauge-orange':''}"></span></span></span>
    </div>
    ${c ? `<button type="button" class="btn ${c.pause ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="hqBasculerPause()">${c.pause ? '▶ Relancer l\'agence' : '⏸ Pause générale'}</button>` : ''}`;
}
async function hqBasculerPause(){
  const c = HQ.config || {};
  if(!c.pause && !confirm("Mettre TOUTE l'agence en pause ? Aucun agent ne travaillera (missions, messages, réunions) jusqu'à la reprise.")) return;
  await hqConfig({pause: !c.pause});
}

/* ---------- Coquille commune des onglets ---------- */
function hqCoquille(vue){
  hqDemarrer();
  HQ.vue = vue;
  const body = document.getElementById('teacher-body'); if(!body) return;
  body.innerHTML = `
    ${HQ.erreur ? `<div class="hq-alerte" role="alert">${esc(HQ.erreur)}</div>` : ''}
    <div class="hq-tete" id="hq-tete">${hqTeteHTML()}</div>
    <div id="hq-vue" class="hq-vue"></div>`;
  HQ_VUES[vue]();
}

/* ======================= OPEN SPACE ======================= */
function hqVueOpenspace(){
  const v = document.getElementById('hq-vue'); if(!v) return;
  v.innerHTML = `
    <div class="hq-openspace-grille">
      <section class="hq-carte hq-scene-carte" aria-label="Open space interactif">
        <div class="hq-scene-outils">
          <label class="hq-interrupteur"><input type="checkbox" id="hq-decor" ${hqOS.decor ? 'checked' : ''} onchange="hqOS.decor=this.checked; hqOSPrefs()"> Animations décoratives</label>
          <label class="hq-interrupteur"><input type="checkbox" id="hq-nuit" ${hqOS.cycle ? 'checked' : ''} onchange="hqOS.cycle=this.checked; hqOSPrefs()"> Cycle jour / nuit</label>
        </div>
        <div class="hq-scene" id="hq-scene"><canvas id="hq-canvas" role="img" aria-label="Vue isométrique du siège : chaque personnage est placé selon son activité réelle. La liste accessible des collaborateurs se trouve à côté."></canvas>
          <div class="hq-infobulle" id="hq-infobulle" hidden></div></div>
        <p class="hq-legende"><span class="hq-leg-reel"></span> Contour plein : activité réelle lue dans le moteur · <span class="hq-leg-decor"></span> Pointillés : animation décorative (aucun travail associé) · Cliquez sur un personnage pour ouvrir sa fiche, sur une salle pour y aller.</p>
      </section>
      <aside class="hq-carte hq-cote" id="hq-cote" aria-label="Collaborateurs"></aside>
    </div>`;
  hqOpenspaceCote();
  if(typeof hqOpenspaceMonter === 'function') hqOpenspaceMonter(document.getElementById('hq-canvas'));
}
function hqOpenspaceCote(){
  const cote = document.getElementById('hq-cote'); if(!cote) return;
  cote.innerHTML = `<h2 class="hq-h2">L'équipe</h2><ul class="hq-liste-agents">` + AGENCE_EQUIPE.map(a => {
    const s = hqStatutAgent(a.id), info = AGENCE_STATUTS_AGENT[s] || AGENCE_STATUTS_AGENT.disponible, d = HQ.agents[a.id] || {};
    return `<li><button type="button" class="hq-agent-ligne" onclick="hqOuvrirFiche('${a.id}')">
      <canvas class="hq-portrait-mini" width="40" height="40" data-portrait="${a.id}" aria-hidden="true"></canvas>
      <span class="hq-agent-txt"><strong>${esc(a.prenom)} ${esc(a.nom)}</strong><span>${esc(a.role)}</span>
      <span class="hq-agent-etat">${hqBadge(info.label, info.ton)}${d.missionTitre ? ` <span class="hq-dim">${esc(d.missionTitre)}</span>` : ''}</span></span></button></li>`;
  }).join('') + `</ul>`;
  hqPortraits(cote);
}
function hqPortraits(racine){ (racine || document).querySelectorAll('canvas[data-portrait]').forEach(c => { if(typeof hqDessinerPortrait === 'function') hqDessinerPortrait(c, agenceAgent(c.dataset.portrait)); }); }

/* ======================= TABLEAU DE BORD ======================= */
function hqVueTableau(){
  const v = document.getElementById('hq-vue'); if(!v) return;
  const M = HQ.missions, n = s => M.filter(m => m.statut === s).length;
  const actifs = AGENCE_EQUIPE.filter(a => ['travaille','reunion'].includes(hqStatutAgent(a.id))).length;
  const dernier = HQ.stats[0] || null, plateforme = dernier && dernier.plateforme;
  const aValider = hqValidationsEnAttente();
  const docsAValider = aValider.filter(x => x.document);
  const idees = HQ.validations.filter(x => x.type === 'idee').slice(0, 8);
  const journalAlertes = HQ.missions.filter(m => m.statut === 'bloquee').slice(0, 6);
  const niv = ['A0','A1','A2','B1','B2','C1','C2'];
  const fichesNiv = plateforme && plateforme.programme ? plateforme.programme.fichesParNiveau || {} : null;
  const agenceNiv = dernier ? dernier.ressourcesParNiveau || {} : null;
  const maxNiv = Math.max(1, ...niv.map(x => (fichesNiv ? fichesNiv[x]||0 : 0) + (agenceNiv ? agenceNiv[x]||0 : 0)));
  const reu = HQ.reunions.find(r => r.statut === 'en_cours' || r.statut === 'planifiee');
  v.innerHTML = `
    <div class="hq-kpis">
      ${hqKpi('Agents actifs', actifs + ' / 12', 'en mission ou en réunion maintenant')}
      ${hqKpi('Missions en cours', n('en_cours') + n('a_faire'), n('a_faire') + ' en file')}
      ${hqKpi('Missions terminées', n('termine'), 'avec preuve vérifiable')}
      ${hqKpi('Missions bloquées', n('bloquee'), n('bloquee') ? 'à débloquer' : 'aucune', n('bloquee') ? 'danger' : '')}
      ${hqKpi('Décisions en attente', aValider.length, 'centre de validation', aValider.length ? 'warning' : '')}
      ${hqKpi('Budget IA du mois', hqUSD(HQ.couts ? HQ.couts.totalUSD : 0), 'sur ' + hqUSD(HQ.config ? HQ.config.budgetMensuelUSD : 0))}
    </div>
    <div class="hq-grille-2">
      <section class="hq-carte"><h2 class="hq-h2">Notifications importantes</h2>
        ${reu ? `<p class="hq-notif">${hqBadge('Réunion','info')} ${esc(reu.titre)} — ${reu.statut === 'en_cours' ? 'en cours' : 'planifiée'} <button class="btn btn-ghost btn-sm" onclick="HQ.ui.reunion='${reu.id}'; setTeacherTab('hq-reunions')">Suivre</button></p>` : ''}
        ${HQ.couts && HQ.couts.alerteBudget ? `<p class="hq-notif">${hqBadge('Budget','danger')} Budget mensuel atteint : les agents sont arrêtés.</p>` : ''}
        ${journalAlertes.map(m => `<p class="hq-notif">${hqBadge('Bloquée','danger')} <strong>${esc(hqPrenom(m.agent))}</strong> — ${esc(m.titre)}<br><span class="hq-dim">${esc(m.blocage || m.erreur || '')}</span></p>`).join('')}
        ${aValider.slice(0,4).map(x => `<p class="hq-notif">${hqBadge(HQ_CATEGORIES[x.categorie] || 'Décision','warning')} ${esc(x.titre)} <span class="hq-dim">— ${esc(hqPrenom(x.demandeur))}</span></p>`).join('')}
        ${!reu && !journalAlertes.length && !aValider.length ? '<p class="hq-vide">Rien d\'urgent.</p>' : ''}
      </section>
      <section class="hq-carte"><h2 class="hq-h2">Calendrier de l'équipe</h2>${hqCalendrierHTML()}</section>
    </div>
    <div class="hq-grille-3">
      <section class="hq-carte"><h2 class="hq-h2">Fréquentation du site</h2>
        <p class="hq-indispo">Donnée indisponible : Google Analytics ou Matomo n'est pas connecté.</p><p class="hq-dim">Voir docs/AGENCE.md › Accès manquants.</p></section>
      <section class="hq-carte"><h2 class="hq-h2">Positionnement SEO</h2>
        <p class="hq-indispo">Positions et clics indisponibles : Google Search Console n'est pas connectée.</p>
        ${hqDerniersDocs('hugo')}</section>
      <section class="hq-carte"><h2 class="hq-h2">État technique</h2>
        ${HQ.moteur ? `<ul class="hq-check">
          <li>${HQ.moteur.cleApi ? '✅' : '❌'} Clé API Claude ${HQ.moteur.cleApi ? 'présente (côté serveur)' : 'absente'}</li>
          <li>${HQ.moteur.declencheur ? '✅' : '❌'} Déclencheur toutes les 10 min ${HQ.moteur.declencheur ? 'installé' : 'absent'}</li>
          <li>${HQ.moteur.github ? '✅' : 'ℹ️'} Jeton GitHub ${HQ.moteur.github ? 'présent' : 'absent (lecture anonyme du code public)'}</li></ul>`
          : `<p class="hq-dim">État du moteur non vérifié.</p>`}
        <button class="btn btn-ghost btn-sm" onclick="hqVerifierMoteur()">Vérifier le moteur</button>
        ${hqDerniersDocs('lucas')}${hqDerniersDocs('gabriel')}</section>
    </div>
    <div class="hq-grille-2">
      <section class="hq-carte"><h2 class="hq-h2">Cours et répartition CECRL</h2>
        ${plateforme && plateforme.programme ? `<p>${plateforme.programme.fiches} fiche(s) du programme · ${plateforme.programme.parcoursElevePublies} parcours élève publié(s) · ${plateforme.ressources ? plateforme.ressources.publiees + ' ressource(s) publiée(s)' : ''} · ${dernier.ressourcesAgence || 0} ressource(s) créée(s) par l'agence</p>
          <div class="hq-barres" role="img" aria-label="Répartition par niveau">${niv.map(x => { const a = fichesNiv[x]||0, b = agenceNiv[x]||0; return `<div class="hq-barre"><span class="hq-barre-val">${a+b}</span><span class="hq-barre-pile"><span class="hq-barre-a" style="height:${a/maxNiv*100}%" title="Programme : ${a}"></span><span class="hq-barre-b" style="height:${b/maxNiv*100}%" title="Agence : ${b}"></span></span><span class="hq-barre-lbl">${x}</span></div>`; }).join('')}</div>
          <p class="hq-legende"><span class="hq-pastille hq-barre-a"></span> Programme pédagogique · <span class="hq-pastille hq-barre-b"></span> Ressources de l'agence · instantané du ${esc(dernier.date)}</p>`
          : '<p class="hq-indispo">Instantané pas encore généré (le moteur le produit chaque jour à 18 h).</p>'}
      </section>
      <section class="hq-carte"><h2 class="hq-h2">Apprenants</h2>
        ${plateforme && plateforme.eleves ? `<p><strong>${plateforme.eleves.total}</strong> élève(s) · <strong>${plateforme.eleves.inscriptions7j}</strong> inscription(s) sur 7 jours · <strong>${plateforme.eleves.inscriptions30j}</strong> sur 30 jours</p>
          <p class="hq-dim">Par niveau : ${Object.entries(plateforme.eleves.parNiveau||{}).map(([k,x]) => esc(k) + ' ' + x).join(' · ')}</p>` : '<p class="hq-indispo">Instantané pas encore généré.</p>'}
        <p class="hq-indispo">Progression détaillée des apprenants : non agrégée (l'agence ne lit pas les données personnelles).</p>
      </section>
    </div>
    <div class="hq-grille-2">
      <section class="hq-carte"><h2 class="hq-h2">Documents à valider</h2>
        ${docsAValider.length ? docsAValider.slice(0,6).map(x => `<p class="hq-notif"><button class="hq-lien" onclick="hqOuvrirDocument('${x.document}')">${esc(x.titre)}</button> <span class="hq-dim">— ${esc(hqPrenom(x.demandeur))}</span></p>`).join('') + `<button class="btn btn-ghost btn-sm" onclick="setTeacherTab('hq-validations')">Centre de validation</button>` : '<p class="hq-vide">Aucun document en attente.</p>'}</section>
      <section class="hq-carte"><h2 class="hq-h2">Idées proposées par les agents</h2>
        ${idees.length ? idees.map(x => `<p class="hq-notif">${x.statut === 'en_attente' ? hqBadge('À décider','warning') : x.statut === 'approuvee' ? hqBadge('Acceptée','success') : hqBadge('Refusée','neutre')} ${esc(x.titre)} <span class="hq-dim">— ${esc(hqPrenom(x.demandeur))}${x.evaluation ? ' · score ' + x.evaluation.score : ''}</span></p>`).join('') : '<p class="hq-vide">Aucune idée pour le moment.</p>'}</section>
    </div>`;
}
function hqKpi(titre, valeur, sous, ton){ return `<div class="hq-kpi ${ton ? 'hq-kpi-' + ton : ''}"><span class="hq-kpi-t">${esc(titre)}</span><strong class="hq-kpi-v">${esc(String(valeur))}</strong><span class="hq-kpi-s">${esc(sous||'')}</span></div>`; }
function hqDerniersDocs(agent){
  const m = HQ.missions.filter(x => x.agent === agent && x.statut === 'termine').slice(0,2);
  return m.length ? `<p class="hq-dim">Derniers livrables de ${esc(hqPrenom(agent))} :</p><ul class="hq-mini-liste">` + m.map(x => `<li><button class="hq-lien" onclick="hqOuvrirMission('${x.id}')">${esc(x.titre)}</button></li>`).join('') + '</ul>' : '';
}
function hqCalendrierHTML(){
  const tz = (HQ.config && HQ.config.fuseau) || 'Europe/Paris';
  const jourLocal = Number(new Intl.DateTimeFormat('en-GB', {timeZone:tz, weekday:'short'}).format(new Date()).replace(/Mon|Tue|Wed|Thu|Fri|Sat|Sun/, j => ({Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6,Sun:7})[j]));
  const jours = ['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'];
  return `<p class="hq-dim">Fuseau : ${esc(tz)}</p><ol class="hq-semaine">` + jours.map((j,i) => `<li class="${i+1 === jourLocal ? 'hq-aujourdhui' : ''}"><strong>${j}</strong> ${esc(HQ_THEMES[i])}${i === 4 ? ' · <em>réunion 17 h</em>' : ''}</li>`).join('') + '</ol>' +
    `<details class="hq-details"><summary>Routines automatiques</summary><ul class="hq-mini-liste">${HQ_ROUTINES.map(r => `<li><strong>${esc(r.h)}</strong> (${esc(r.jours)}) — ${esc(r.txt)}</li>`).join('')}</ul></details>`;
}
async function hqVerifierMoteur(){
  const r = await hqMoteur('etat');
  if(r.ok){ HQ.moteur = r; hqToast('Moteur joignable.', 'success'); }
  else { HQ.moteur = null; hqToast('Moteur injoignable : ' + r.error, 'danger'); }
  hqRafraichir();
}

/* ======================= KANBAN ======================= */
function hqVueKanban(){
  const v = document.getElementById('hq-vue'); if(!v) return;
  const filtre = HQ.ui.kanbanAgent;
  const M = HQ.missions.filter(m => !filtre || m.agent === filtre);
  const col = s => s === 'en_cours' ? M.filter(m => m.statut === 'en_cours' || m.statut === 'bloquee') : M.filter(m => m.statut === s);
  v.innerHTML = `
    <div class="hq-barre-outils">
      <label>Agent <select onchange="HQ.ui.kanbanAgent=this.value; hqVueKanban()"><option value="">Toute l'équipe</option>${AGENCE_EQUIPE.map(a => `<option value="${a.id}" ${filtre===a.id?'selected':''}>${esc(a.prenom)} ${esc(a.nom)}</option>`).join('')}</select></label>
      <button class="btn btn-primary btn-sm" onclick="hqFormMission()">+ Nouvelle mission</button>
    </div>
    <p class="hq-dim">Vous pouvez remettre une mission en idée ou en file, la classer, changer sa priorité ou son agent. Le passage en « Terminé » ne se fait que par le moteur, avec une preuve.</p>
    <div class="hq-kanban">${AGENCE_COLONNES.map(c => {
      const cartes = col(c.id).sort((a,b) => (a.priorite||2)-(b.priorite||2));
      const deposable = ['idees','a_faire'].includes(c.id);
      return `<section class="hq-col" ${deposable ? `ondragover="event.preventDefault(); this.classList.add('hq-col-survol')" ondragleave="this.classList.remove('hq-col-survol')" ondrop="hqDeposer(event,'${c.id}', this)"` : ''} aria-label="${esc(c.label)}">
        <h2 class="hq-col-t">${esc(c.label)} <span class="hq-compte">${cartes.length}</span></h2>
        ${cartes.slice(0,60).map(hqCarteMission).join('') || '<p class="hq-vide">—</p>'}
        ${cartes.length > 60 ? `<p class="hq-dim">+ ${cartes.length-60} autres</p>` : ''}
      </section>`; }).join('')}</div>`;
}
function hqCarteMission(m){
  const a = agenceAgent(m.agent);
  return `<article class="hq-carte-mission ${m.statut === 'bloquee' ? 'hq-bloquee' : ''}" draggable="true" ondragstart="event.dataTransfer.setData('text/plain','${m.id}')">
    <button type="button" class="hq-carte-btn" onclick="hqOuvrirMission('${m.id}')">
      <span class="hq-carte-haut">${a ? `<span class="hq-pastille-agent" style="background:${a.look.haut}">${esc(a.prenom[0])}</span>` : ''}<span>${esc(a ? a.prenom : m.agent)}</span>
        ${m.priorite === 1 ? hqBadge('Haute','danger') : m.priorite === 3 ? hqBadge('Basse','neutre') : ''}
        ${m.statut === 'bloquee' ? hqBadge('Bloquée','danger') : ''}${m.type === 'lecon' ? hqBadge('Leçon','info') : m.type === 'relecture' ? hqBadge('Relecture','info') : ''}</span>
      <strong class="hq-carte-titre">${esc(m.titre)}</strong>
      ${['en_cours','verification','validation'].includes(m.statut) || m.progression ? `<span class="hq-progress" aria-label="Progression ${m.progression||0} %"><span style="width:${m.progression||0}%"></span></span>` : ''}
      <span class="hq-dim">${(m.preuves||[]).length ? (m.preuves.length + ' preuve(s) · ') : ''}${hqQuand(m.majLe)}</span>
    </button></article>`;
}
async function hqDeposer(ev, statut, el){
  ev.preventDefault(); el.classList.remove('hq-col-survol');
  const id = ev.dataTransfer.getData('text/plain');
  const m = HQ.missions.find(x => x.id === id); if(!m) return;
  if(['en_cours'].includes(m.statut)){ hqToast('Mission en cours d\'exécution : attendez la fin du passage.', 'warning'); return; }
  try{ await db.collection('agenceMissions').doc(id).update({statut, majLe:firebase.firestore.FieldValue.serverTimestamp()}); }
  catch(e){ hqToast('Déplacement refusé : ' + e.message, 'danger'); }
}
function hqFormMission(agentDefaut){
  hqModale('Nouvelle mission', `
    <form class="hq-form" onsubmit="event.preventDefault(); hqSoumettreMission(this)">
      <label>Agent<select name="agent" required>${AGENCE_EQUIPE.map(a => `<option value="${a.id}" ${agentDefaut===a.id?'selected':''}>${esc(a.prenom)} ${esc(a.nom)} — ${esc(a.role)}</option>`).join('')}</select></label>
      <label>Titre<input name="titre" required maxlength="200"></label>
      <label>Description<textarea name="description" rows="5" maxlength="6000" placeholder="Objectif, contexte, livrable attendu…"></textarea></label>
      <div class="hq-form-ligne"><label>Priorité<select name="priorite"><option value="1">Haute</option><option value="2" selected>Normale</option><option value="3">Basse</option></select></label>
      <label>Type<select name="type"><option value="standard">Mission</option><option value="lecon">Leçon (circuit de validation croisée)</option></select></label></div>
      <p class="hq-dim">Le livrable d'une mission que vous confiez revient toujours dans votre centre de validation.</p>
      <div class="hq-form-actions"><button type="button" class="btn btn-ghost" onclick="hqFermerModale()">Annuler</button><button class="btn btn-primary">Confier la mission</button></div>
    </form>`);
}
async function hqSoumettreMission(f){
  try{ await hqCreerMission(f.agent.value, f.titre.value, f.description.value, f.priorite.value, f.type.value); hqFermerModale(); hqToast('Mission confiée. Elle sera prise en charge au prochain passage du moteur.', 'success'); }
  catch(e){ hqToast('Mission non créée : ' + e.message, 'danger'); }
}
function hqOuvrirMission(id){
  const m = HQ.missions.find(x => x.id === id);
  if(!m){ hqToast('Mission introuvable dans les 400 plus récentes.', 'warning'); return; }
  const modifiable = m.statut !== 'en_cours';
  hqModale(m.titre, `
    <p>${hqBadge((AGENCE_COLONNES.find(c => c.id === m.statut) || {label: m.statut === 'bloquee' ? 'Bloquée' : m.statut === 'archivee' ? 'Classée' : m.statut}).label, m.statut === 'bloquee' ? 'danger' : 'info')}
      <strong>${esc(hqNom(m.agent))}</strong> · source : ${esc(hqNom(m.source))} · créée ${esc(hqQuand(m.creeLe))}</p>
    ${m.progression ? `<span class="hq-progress hq-progress-l"><span style="width:${m.progression}%"></span></span><p class="hq-dim">Progression : ${m.progression} % (calculée par le moteur à chaque étape réelle)</p>` : ''}
    <h3 class="hq-h3">Description</h3><div class="hq-md">${hqMarkdown(m.description || '—')}</div>
    ${m.resultat ? `<h3 class="hq-h3">Résultat</h3><div class="hq-md">${hqMarkdown(m.resultat)}</div>` : ''}
    ${m.resultatsMesurables ? `<p><strong>Résultats mesurables :</strong> ${esc(m.resultatsMesurables)}</p>` : ''}
    ${m.controle ? `<p><strong>Contrôle qualité :</strong> ${esc(m.controle)}</p>` : ''}
    ${m.blocage ? `<p class="hq-alerte">${esc(m.blocage)}${m.accesManquant ? '<br>Accès manquant : ' + esc(m.accesManquant) : ''}</p>` : ''}
    ${m.erreur && m.statut !== 'termine' ? `<p class="hq-dim">Dernière erreur : ${esc(m.erreur)}</p>` : ''}
    <h3 class="hq-h3">Preuves</h3>${(m.preuves||[]).length ? '<ul class="hq-mini-liste">' + m.preuves.map(p => `<li><button class="hq-lien" onclick="hqOuvrirDocument('${esc(p)}')">Document ${esc(p)}</button></li>`).join('') + '</ul>' : '<p class="hq-dim">Aucune preuve pour le moment.</p>'}
    ${modifiable ? `<form class="hq-form" onsubmit="event.preventDefault(); hqModifierMission('${m.id}', this)">
      <div class="hq-form-ligne">
        <label>Statut<select name="statut"><option value="">(inchangé)</option><option value="idees">Idées</option><option value="a_faire">À faire</option><option value="archivee">Classer (archiver)</option></select></label>
        <label>Priorité<select name="priorite">${[1,2,3].map(p => `<option value="${p}" ${m.priorite===p?'selected':''}>${['','Haute','Normale','Basse'][p]}</option>`).join('')}</select></label>
        <label>Agent<select name="agent">${AGENCE_EQUIPE.map(a => `<option value="${a.id}" ${m.agent===a.id?'selected':''}>${esc(a.prenom)}</option>`).join('')}</select></label></div>
      <label>Note du directeur (transmise à l'agent)<textarea name="note" rows="2" maxlength="2000">${esc(m.noteDirecteur||'')}</textarea></label>
      <div class="hq-form-actions"><button class="btn btn-primary btn-sm">Enregistrer</button></div></form>` : '<p class="hq-dim">Mission en cours d\'exécution : modification possible après ce passage.</p>'}`);
}
async function hqModifierMission(id, f){
  const patch = {priorite:Number(f.priorite.value), agent:f.agent.value, noteDirecteur:f.note.value.slice(0,2000), majLe:firebase.firestore.FieldValue.serverTimestamp()};
  if(f.statut.value) patch.statut = f.statut.value;
  try{ await db.collection('agenceMissions').doc(id).update(patch); hqFermerModale(); hqToast('Mission mise à jour.', 'success'); }
  catch(e){ hqToast('Modification refusée : ' + e.message, 'danger'); }
}

/* ======================= CENTRE DE VALIDATION ======================= */
function hqVueValidations(){
  const v = document.getElementById('hq-vue'); if(!v) return;
  const att = hqValidationsEnAttente();
  const dec = HQ.validations.filter(x => x.statut !== 'en_attente').slice(0, 30);
  v.innerHTML = `
    <p class="hq-dim">Vous êtes le décisionnaire final. Approuver une action sensible (production, e-mail, publication externe…) l'<strong>autorise</strong> ; aucun agent n'a d'outil pour l'exécuter lui-même : l'exécution reste manuelle.</p>
    <h2 class="hq-h2">En attente (${att.length})</h2>
    ${att.length ? att.map(hqCarteValidation).join('') : '<p class="hq-vide">Aucune décision en attente.</p>'}
    <h2 class="hq-h2">Décisions récentes</h2>
    ${dec.length ? `<ul class="hq-mini-liste">${dec.map(x => `<li>${x.statut === 'approuvee' ? hqBadge('Approuvé','success') : hqBadge('Refusé','neutre')} ${esc(x.titre)} <span class="hq-dim">— ${esc(hqPrenom(x.demandeur))} · ${esc(hqQuand(x.decideLe || x.creeLe))}${x.suite ? ' · ' + esc(x.suite) : ''}</span></li>`).join('')}</ul>` : '<p class="hq-vide">—</p>'}`;
}
function hqCarteValidation(x){
  const e = x.evaluation;
  const sensible = !['idee','livrable','publication_contenu'].includes(x.categorie);
  return `<article class="hq-carte hq-validation ${sensible ? 'hq-sensible' : ''}">
    <div class="hq-validation-tete">${hqBadge(HQ_CATEGORIES[x.categorie] || x.categorie, sensible ? 'danger' : x.type === 'idee' ? 'info' : 'warning')}
      <strong>${esc(x.titre)}</strong><span class="hq-dim">${esc(hqNom(x.demandeur))} · ${esc(hqQuand(x.creeLe))}</span></div>
    <div class="hq-md">${hqMarkdown(x.details || '')}</div>
    ${e ? `<dl class="hq-eval">${[['Impact',e.impact],['Coût',e.cout],['Difficulté',e.difficulte],['Urgence',e.urgence],['Valeur pédagogique',e.valeurPedagogique]].map(([k,n]) => `<div><dt>${k}</dt><dd><span class="hq-points" aria-label="${n} sur 5">${'●'.repeat(n||0)}${'○'.repeat(5-(n||0))}</span></dd></div>`).join('')}<div><dt>Score</dt><dd><strong>${e.score}</strong></dd></div></dl>${e.risques ? `<p><strong>Risques :</strong> ${esc(e.risques)}</p>` : ''}` : ''}
    ${x.document ? `<p><button class="btn btn-ghost btn-sm" onclick="hqOuvrirDocument('${esc(x.document)}')">Lire le document</button></p>` : ''}
    <label class="hq-com">Commentaire (facultatif ; en cas de refus, la mission est reprise selon vos remarques)<textarea id="hq-com-${x.id}" rows="2" maxlength="2000"></textarea></label>
    <div class="hq-form-actions"><button class="btn btn-secondary" onclick="hqDecider('${x.id}','refusee')">Refuser</button><button class="btn btn-primary" onclick="hqDecider('${x.id}','approuvee')">Approuver</button></div>
  </article>`;
}

/* ======================= MESSAGERIE ======================= */
function hqFilsListe(){
  const depts = Object.keys(AGENCE_DEPTS).map(d => ({id:'dept-' + d, label:AGENCE_DEPTS[d].label, groupe:'Départements'}));
  return [{id:'equipe', label:'Toute l\'équipe', groupe:'Collectif'}].concat(depts).concat(AGENCE_EQUIPE.map(a => ({id:a.id, label:a.prenom + ' ' + a.nom, groupe:'Messagerie individuelle'})));
}
function hqVueMessagerie(){
  const v = document.getElementById('hq-vue'); if(!v) return;
  const fil = HQ.ui.fil;
  let groupe = '';
  v.innerHTML = `<div class="hq-messagerie">
    <nav class="hq-fils" aria-label="Conversations">${hqFilsListe().map(f => {
      const t = f.groupe !== groupe ? `<p class="hq-fils-groupe">${esc(f.groupe)}</p>` : ''; groupe = f.groupe;
      const d = HQ.fils[f.id] || {};
      return t + `<button type="button" class="hq-fil ${fil === f.id ? 'hq-fil-actif' : ''}" onclick="hqOuvrirFil('${f.id}')" aria-current="${fil === f.id}">${esc(f.label)}${d.nonLuDirecteur && d.dernierAuteur !== 'directeur' ? ' <span class="hq-point" aria-label="non lu"></span>' : ''}<span class="hq-dim">${esc(d.dernier || '')}</span></button>`; }).join('')}</nav>
    <section class="hq-conv" aria-label="Conversation">
      <div class="hq-conv-msgs" id="hq-msgs" aria-live="polite"></div>
      <form class="hq-conv-saisie" onsubmit="event.preventDefault(); const t=this.texte; hqEnvoyerMessage('${fil}', t.value); t.value='';">
        <label class="sr-only" for="hq-saisie">Votre message</label>
        <textarea id="hq-saisie" name="texte" rows="2" maxlength="4000" placeholder="${fil === 'equipe' ? 'Ex. : Camille, organise une réunion avec toute l\'équipe.' : 'Écrivez naturellement…'}" onkeydown="if(event.key==='Enter' && !event.shiftKey){ event.preventDefault(); this.form.requestSubmit(); }"></textarea>
        <button class="btn btn-primary">Envoyer</button></form>
    </section></div>`;
  hqEcouterFil(fil, 'hq-msgs');
}
function hqOuvrirFil(fil){ HQ.ui.fil = fil; hqVueMessagerie(); }
function hqEcouterFil(fil, cible){
  HQ.filMessages = HQ.filMessages || {};
  hqEcouteLocale('fil-' + cible, db.collection('agenceFils').doc(fil).collection('messages').orderBy('ts','asc').limitToLast(150), s => {
    HQ.filMessages[fil] = s.docs.map(d => ({id:d.id, ...d.data()}));
    hqAfficherMessages(fil, cible);
    if((HQ.fils[fil] || {}).nonLuDirecteur) db.collection('agenceFils').doc(fil).set({nonLuDirecteur:false}, {merge:true}).catch(()=>{});
  });
}
function hqMessagerieListe(){ if(HQ.vue === 'hq-messagerie') hqAfficherMessages(HQ.ui.fil, 'hq-msgs'); if(HQ.ui.fiche) hqAfficherMessages(HQ.ui.fiche, 'hq-fiche-msgs'); }
function hqAfficherMessages(fil, cible){
  const z = document.getElementById(cible); if(!z) return;
  const msgs = (HQ.filMessages || {})[fil] || [];
  const enBas = z.scrollHeight - z.scrollTop - z.clientHeight < 60;
  z.innerHTML = (msgs.length ? msgs.map(m => {
    const moi = m.auteur === 'directeur';
    return `<div class="hq-msg ${moi ? 'hq-msg-moi' : ''}">${moi ? '' : `<canvas class="hq-portrait-mini" width="32" height="32" data-portrait="${esc(m.auteur)}" aria-hidden="true"></canvas>`}
      <div class="hq-msg-bulle"><span class="hq-msg-auteur">${esc(hqNom(m.auteur))} · ${esc(hqQuand(m.ts))}</span><div class="hq-md">${hqMarkdown(m.texte)}</div></div></div>`;
  }).join('') : '<p class="hq-vide">Aucun message. Écrivez naturellement : l\'agent répond et crée les missions nécessaires.</p>') +
    (hqAttente[fil] ? `<p class="hq-ecrit" role="status">${esc(hqPrenom(AGENCE_EQUIPE.some(a => a.id === fil) ? fil : 'camille'))} rédige une réponse…</p>` : '');
  hqPortraits(z);
  if(enBas || hqAttente[fil]) z.scrollTop = z.scrollHeight;
}

/* ======================= RÉUNIONS ======================= */
function hqVueReunions(){
  const v = document.getElementById('hq-vue'); if(!v) return;
  if(HQ.ui.reunion){ hqVueReunion(HQ.ui.reunion); return; }
  v.innerHTML = `
    <div class="hq-barre-outils"><button class="btn btn-primary btn-sm" onclick="hqLancerReunion()">Lancer une réunion maintenant</button>
      <span class="hq-dim">Réunion automatique chaque vendredi à 17 h (fuseau ${esc((HQ.config||{}).fuseau || 'Europe/Paris')}).</span></div>
    ${HQ.reunions.length ? `<ul class="hq-reunions">${HQ.reunions.map(r => `<li><button class="hq-reunion-ligne" onclick="HQ.ui.reunion='${r.id}'; hqVueReunions()">
      ${r.statut === 'terminee' ? hqBadge('Terminée','neutre') : r.statut === 'en_cours' ? hqBadge('En cours','info') : hqBadge('Planifiée','warning')}
      <strong>${esc(r.titre)}</strong><span class="hq-dim">${esc(hqQuand(r.debut || r.creeLe))}</span></button></li>`).join('')}</ul>` : '<p class="hq-vide">Aucune réunion pour le moment.</p>'}`;
}
async function hqLancerReunion(id){
  const objet = id ? null : prompt('Objet de la réunion :', 'Point d\'équipe');
  if(!id && objet === null) return;
  hqToast('Réunion en préparation : les agents interviennent les uns après les autres.', 'info');
  const r = await hqMoteur('reunion', id ? {reunionId:id} : {objet});
  if(!r.ok){ hqToast('Le moteur la fera avancer au prochain passage : ' + r.error, 'warning'); return; }
  HQ.ui.reunion = r.reunionId; if(HQ.vue === 'hq-reunions') hqVueReunions();
}
function hqVueReunion(id){
  const v = document.getElementById('hq-vue'); if(!v) return;
  const r = HQ.reunions.find(x => x.id === id);
  if(!r){ v.innerHTML = '<p class="hq-vide">Réunion introuvable.</p>'; return; }
  v.innerHTML = `
    <button class="btn btn-ghost btn-sm" onclick="HQ.ui.reunion=null; hqVueReunions()">← Toutes les réunions</button>
    <div id="hq-reunion-tete"></div>
    <div class="hq-grille-reunion">
      <section class="hq-carte hq-salle" aria-label="Conversation de la réunion"><div class="hq-conv-msgs hq-reunion-msgs" id="hq-reunion-msgs" aria-live="polite"></div>
        ${r.statut !== 'terminee' ? `<form class="hq-conv-saisie" onsubmit="event.preventDefault(); hqIntervenir('${r.id}', this)">
          <label class="sr-only" for="hq-dest">Destinataire</label><select id="hq-dest" name="dest"><option value="">À tous (Camille répond)</option>${AGENCE_EQUIPE.map(a => `<option value="${a.id}">${esc(a.prenom)}</option>`).join('')}</select>
          <label class="sr-only" for="hq-interv">Votre intervention</label><textarea id="hq-interv" name="texte" rows="2" maxlength="3000" placeholder="Posez une question, demandez une explication, modifiez une priorité, attribuez une mission…"></textarea>
          <button class="btn btn-primary">Intervenir</button></form>` : ''}
      </section>
      <aside class="hq-carte"><h2 class="hq-h2">Décisions de la réunion</h2><div id="hq-reunion-decisions"></div>
        <button class="btn btn-ghost btn-sm" onclick="hqFormMission()">+ Attribuer une mission</button>
        <button class="btn btn-ghost btn-sm" onclick="setTeacherTab('hq-kanban')">Modifier les priorités (Kanban)</button></aside>
    </div>
    ${r.compteRendu ? `<section class="hq-carte"><div class="hq-barre-outils"><h2 class="hq-h2">Compte rendu</h2><button class="btn btn-secondary btn-sm" onclick="hqExporterPDF('Compte rendu', HQ.reunions.find(x=>x.id==='${r.id}').compteRendu)">Exporter en PDF</button></div><div class="hq-md hq-cr">${hqMarkdown(r.compteRendu)}</div></section>` : ''}`;
  hqReunionTete();
  hqEcouteLocale('reunion', db.collection('agenceReunions').doc(id).collection('interventions').orderBy('ts','asc'), s => {
    HQ.interventions = s.docs.map(d => ({id:d.id, ...d.data()}));
    const z = document.getElementById('hq-reunion-msgs'); if(!z) return;
    z.innerHTML = HQ.interventions.length ? HQ.interventions.map(i => {
      const moi = i.auteur === 'directeur';
      return `<div class="hq-msg ${moi ? 'hq-msg-moi' : ''}">${moi ? '' : `<canvas class="hq-portrait-mini" width="36" height="36" data-portrait="${esc(i.auteur)}" aria-hidden="true"></canvas>`}
        <div class="hq-msg-bulle"><span class="hq-msg-auteur">${esc(hqNom(i.auteur))}${i.destinataire ? ' → ' + esc(hqPrenom(i.destinataire)) : ''} · ${esc(hqQuand(i.ts))}${i.type === 'ouverture' ? ' · ouverture' : i.type === 'cloture' ? ' · clôture' : ''}</span><div class="hq-md">${hqMarkdown(i.texte)}</div>
        ${i.faits ? `<details class="hq-details"><summary>Données réelles utilisées</summary><pre class="hq-pre">${esc(i.faits)}</pre></details>` : ''}</div></div>`;
    }).join('') : '<p class="hq-vide">La réunion n\'a pas encore commencé.</p>';
    hqPortraits(z); z.scrollTop = z.scrollHeight;
  });
}
function hqReunionTete(){
  const r = HQ.reunions.find(x => x.id === HQ.ui.reunion); const t = document.getElementById('hq-reunion-tete'); if(!r || !t) return;
  const total = (r.ordre || []).length || 13;
  t.innerHTML = `<h2 class="hq-h2">${esc(r.titre)}</h2>
    <p>${r.statut === 'terminee' ? hqBadge('Terminée — consultation en différé','neutre') : r.statut === 'en_cours' ? hqBadge('En cours','info') : hqBadge('Planifiée','warning')}
    ${r.statut !== 'terminee' ? ` Intervention ${Math.min(total, (r.index||0)+1)} / ${total}${r.orateur ? ' · parole : ' + esc(hqPrenom(r.orateur)) : ''} <button class="btn btn-ghost btn-sm" onclick="hqLancerReunion('${r.id}')">Faire avancer maintenant</button>` : ''}</p>
    ${r.statut !== 'terminee' ? `<span class="hq-progress hq-progress-l"><span style="width:${Math.round((r.index||0)/total*100)}%"></span></span>` : ''}`;
  const d = document.getElementById('hq-reunion-decisions');
  if(d){ const liees = HQ.validations.filter(x => x.reunion === r.id); d.innerHTML = liees.length ? liees.map(x => x.statut === 'en_attente' ? hqCarteValidation(x) : `<p>${x.statut === 'approuvee' ? hqBadge('Acceptée','success') : hqBadge('Refusée','neutre')} ${esc(x.titre)}</p>`).join('') : '<p class="hq-vide">Les propositions faites pendant la réunion apparaissent ici : acceptez-les ou refusez-les en un clic.</p>'; }
}
async function hqIntervenir(id, f){
  const texte = f.texte.value.trim(); if(!texte) return;
  try{
    await db.collection('agenceReunions').doc(id).collection('interventions').add({auteur:'directeur', texte:texte.slice(0,3000), destinataire:f.dest.value || '', traite:false, ts:firebase.firestore.FieldValue.serverTimestamp()});
    await db.collection('agenceReunions').doc(id).update({questionsEnAttente:true});
    f.texte.value = '';
    const r = await hqMoteur('reunion', {reunionId:id});
    if(!r.ok) hqToast('Intervention enregistrée ; réponse au prochain passage : ' + r.error, 'warning');
  }catch(e){ hqToast('Intervention non enregistrée : ' + e.message, 'danger'); }
}
function hqExporterPDF(titre, markdown){
  const w = window.open('', '_blank');
  if(!w){ hqToast('Autorisez les fenêtres surgissantes pour exporter en PDF.', 'warning'); return; }
  w.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${esc(titre)}</title><style>
    body{font-family:Inter,system-ui,sans-serif;color:#303B38;max-width:780px;margin:32px auto;padding:0 24px;line-height:1.55;font-size:14px}
    h2,h3{color:#2F4858;border-bottom:1px solid #E3DFD7;padding-bottom:4px;margin-top:24px} h2{font-size:22px} table{border-collapse:collapse} td,th{border:1px solid #ccc;padding:4px 8px}
    pre{white-space:pre-wrap;background:#F3F2EE;padding:8px} .entete{color:#5F6B67;font-size:12px;border-bottom:2px solid #55786C;padding-bottom:8px;margin-bottom:16px}
    @media print{body{margin:0}}</style></head><body><div class="entete">FLE Headquarters — Prof Melissa Radde · document généré le ${new Date().toLocaleString('fr-FR')}</div>${hqMarkdown(markdown)}
    <script>window.onload=()=>{window.print();}<\/script></body></html>`);
  w.document.close();
}

/* ======================= DOCUMENTS ======================= */
function hqVueDocuments(){
  const v = document.getElementById('hq-vue'); if(!v) return;
  const f = HQ.ui.docFiltre;
  v.innerHTML = `<div class="hq-barre-outils">
      <label>Type<select onchange="HQ.ui.docFiltre.type=this.value; hqChargerDocuments()"><option value="">Tous</option>${Object.entries(HQ_TYPES_DOC).map(([k,l]) => `<option value="${k}" ${f.type===k?'selected':''}>${l}</option>`).join('')}</select></label>
      <label>Auteur<select onchange="HQ.ui.docFiltre.agent=this.value; hqChargerDocuments()"><option value="">Tous</option>${AGENCE_EQUIPE.map(a => `<option value="${a.id}" ${f.agent===a.id?'selected':''}>${esc(a.prenom)}</option>`).join('')}</select></label>
      <label>Statut<select onchange="HQ.ui.docFiltre.statut=this.value; hqAfficherDocuments()"><option value="">Tous</option>${Object.entries(HQ_STATUT_DOC).map(([k,l]) => `<option value="${k}" ${f.statut===k?'selected':''}>${l}</option>`).join('')}</select></label></div>
    <div id="hq-docs"><p class="hq-vide">Chargement…</p></div>`;
  hqChargerDocuments();
}
async function hqChargerDocuments(){
  const f = HQ.ui.docFiltre;
  let q = db.collection('agenceDocuments');
  /* Un seul filtre d'égalité côté serveur (pas d'index composite requis), le reste en local. */
  if(f.agent) q = q.where('agent','==',f.agent); else if(f.type) q = q.where('type','==',f.type); else q = q.orderBy('creeLe','desc');
  try{
    const s = await q.limit(120).get();
    HQ.documents = s.docs.map(d => ({id:d.id, ...d.data()})).sort((a,b) => (hqDate(b.creeLe)||0) - (hqDate(a.creeLe)||0));
  }catch(e){ HQ.documents = []; hqToast('Documents illisibles : ' + e.message, 'danger'); }
  hqAfficherDocuments();
}
function hqAfficherDocuments(){
  const z = document.getElementById('hq-docs'); if(!z) return;
  const f = HQ.ui.docFiltre;
  const docs = (HQ.documents || []).filter(d => (!f.type || d.type === f.type) && (!f.statut || d.statut === f.statut));
  z.innerHTML = docs.length ? `<div class="hq-table-wrap"><table class="hq-table"><thead><tr><th>Titre</th><th>Type</th><th>Auteur</th><th>Niveau</th><th>Statut</th><th>Créé</th></tr></thead><tbody>${docs.map(d => `<tr>
    <td><button class="hq-lien" onclick="hqOuvrirDocument('${d.id}')">${esc(d.titre)}</button></td><td>${esc(HQ_TYPES_DOC[d.type] || d.type)}</td><td>${esc(hqPrenom(d.agent))}</td><td>${esc(d.niveau || '')}</td>
    <td>${hqBadge(HQ_STATUT_DOC[d.statut] || d.statut, d.statut === 'valide' ? 'success' : d.statut === 'a_valider' ? 'warning' : 'neutre')}</td><td>${esc(hqQuand(d.creeLe))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hq-vide">Aucun document : les livrables des agents apparaîtront ici, chacun relié à sa mission.</p>';
}
async function hqOuvrirDocument(id){
  try{
    const s = await db.collection('agenceDocuments').doc(id).get();
    if(!s.exists){ hqToast('Document introuvable.', 'warning'); return; }
    const d = {id, ...s.data()};
    HQ.ui.doc = d;
    hqModale(d.titre, `
      <p>${hqBadge(HQ_TYPES_DOC[d.type] || d.type, 'info')} ${hqBadge(HQ_STATUT_DOC[d.statut] || d.statut, 'neutre')} par <strong>${esc(hqNom(d.agent))}</strong> · ${esc(hqQuand(d.creeLe))}${d.niveau ? ' · niveau ' + esc(d.niveau) : ''}${d.competence ? ' · ' + esc(d.competence.replace(/_/g,' ')) : ''}</p>
      ${d.seo ? `<p class="hq-dim"><strong>SEO :</strong> ${esc(d.seo.titre||'')} — ${esc(d.seo.description||'')} ${(d.seo.motsCles||[]).map(k => hqBadge(k,'neutre')).join(' ')}</p>` : ''}
      ${(d.relectures||[]).length ? `<details class="hq-details" open><summary>Validation croisée (${d.relectures.length}/6)</summary><ul class="hq-mini-liste">${d.relectures.map(r => `<li>${r.verdict === 'valide' ? '✅' : '✏️'} <strong>${esc(hqPrenom(r.agent))}</strong> : ${esc(r.commentaires)}</li>`).join('')}</ul></details>` : ''}
      <div class="hq-md hq-doc">${hqMarkdown(d.contenu)}</div>
      <div class="hq-form-actions"><button class="btn btn-secondary btn-sm" onclick="hqExporterPDF(HQ.ui.doc.titre, '# ' + HQ.ui.doc.titre + '\\n\\n' + HQ.ui.doc.contenu)">Exporter en PDF</button>${d.mission ? `<button class="btn btn-ghost btn-sm" onclick="hqOuvrirMission('${d.mission}')">Voir la mission</button>` : ''}</div>`, 'large');
  }catch(e){ hqToast('Lecture impossible : ' + e.message, 'danger'); }
}

/* ======================= RÉGLAGES ======================= */
function hqVueReglages(){
  const v = document.getElementById('hq-vue'); if(!v) return;
  const c = Object.assign({budgetMensuelUSD:60, fuseau:'Europe/Paris', modele:'claude-opus-5-5', effort:'medium', missionsParPassage:2, missionsParJourMax:6, rechercheWeb:true, objectifsHebdo:true, ideesHebdo:true, planification:true, autonomie:{}}, HQ.config || {});
  const pa = (HQ.couts && HQ.couts.parAgent) || {};
  const fuseaux = ['Europe/Paris','America/Sao_Paulo','Europe/Lisbon','America/New_York','America/Montreal','Africa/Casablanca','Asia/Tokyo','UTC'];
  if(c.fuseau && fuseaux.indexOf(c.fuseau) < 0) fuseaux.unshift(c.fuseau);
  v.innerHTML = `
    ${!HQ.config ? `<div class="hq-alerte" role="alert">Le moteur n'a pas encore été installé : exécutez <code>agenceInstaller</code> dans l'éditeur Apps Script (docs/AGENCE.md). Vous pouvez néanmoins préparer les réglages.</div>` : ''}
    <div class="hq-grille-2">
      <section class="hq-carte"><h2 class="hq-h2">Fonctionnement</h2>
        <form class="hq-form" onsubmit="event.preventDefault(); hqEnregistrerReglages(this)">
          <div class="hq-form-ligne"><label>Budget mensuel IA (USD)<input name="budget" type="number" min="0" max="5000" step="1" value="${c.budgetMensuelUSD}"></label>
          <label>Fuseau horaire<select name="fuseau">${fuseaux.map(z => `<option ${z===c.fuseau?'selected':''}>${z}</option>`).join('')}</select></label></div>
          <div class="hq-form-ligne"><label>Modèle<select name="modele">${[['claude-opus-5-5','Claude Opus 5.5 (recommandé)'],['claude-sonnet-5-5','Claude Sonnet 5.5 (moins cher)'],['claude-haiku-5-5','Claude Haiku 5.5 (très économique)']].map(([k,l]) => `<option value="${k}" ${k===c.modele?'selected':''}>${l}</option>`).join('')}</select></label>
          <label>Effort de réflexion<select name="effort">${['low','medium','high'].map(k => `<option value="${k}" ${k===c.effort?'selected':''}>${{low:'Faible',medium:'Moyen',high:'Élevé'}[k]}</option>`).join('')}</select></label></div>
          <div class="hq-form-ligne"><label>Missions par passage (10 min)<input name="parPassage" type="number" min="0" max="4" value="${c.missionsParPassage}"></label>
          <label>Missions créées par Camille / jour<input name="parJour" type="number" min="0" max="20" value="${c.missionsParJourMax}"></label></div>
          <label class="hq-interrupteur"><input type="checkbox" name="planification" ${c.planification?'checked':''}> Routines planifiées (8 h, 12 h, 18 h, réunion du vendredi, samedi, dimanche)</label>
          <label class="hq-interrupteur"><input type="checkbox" name="objectifs" ${c.objectifsHebdo?'checked':''}> Objectifs hebdomadaires automatiques (5 ressources, 3 articles, audits…)</label>
          <label class="hq-interrupteur"><input type="checkbox" name="idees" ${c.ideesHebdo?'checked':''}> Une idée argumentée par agent et par semaine</label>
          <label class="hq-interrupteur"><input type="checkbox" name="web" ${c.rechercheWeb?'checked':''}> Recherche web pour la veille (0,01 $ par recherche)</label>
          <div class="hq-form-actions"><button class="btn btn-primary">Enregistrer</button></div>
        </form></section>
      <section class="hq-carte"><h2 class="hq-h2">Niveaux d'autonomie</h2>
        <p class="hq-dim"><strong>Observation</strong> : propose et rédige, ne délègue pas, tout livrable vous est soumis. <strong>Standard</strong> : livrables contrôlés par Camille. <strong>Étendue</strong> : livrables courants acceptés sans contrôle (les leçons gardent leur circuit). Les actions sensibles exigent toujours votre accord.</p>
        <table class="hq-table"><tbody>${AGENCE_EQUIPE.map(a => `<tr><td>${esc(a.prenom)} ${esc(a.nom)}</td><td><select aria-label="Autonomie de ${esc(a.prenom)}" onchange="hqAutonomie('${a.id}', this.value)">${['observation','standard','etendue'].map(k => `<option value="${k}" ${(c.autonomie[a.id]||'standard')===k?'selected':''}>${{observation:'Observation',standard:'Standard',etendue:'Étendue'}[k]}</option>`).join('')}</select></td><td class="hq-dim">${hqUSD(pa[a.id]||0)} ce mois</td></tr>`).join('')}</tbody></table></section>
    </div>
    <div class="hq-grille-2">
      <section class="hq-carte"><h2 class="hq-h2">Moteur</h2>
        <p class="hq-dim">Les secrets (clé API Claude, jeton GitHub éventuel) restent dans les propriétés du script Apps Script, jamais dans le navigateur.</p>
        <button class="btn btn-ghost btn-sm" onclick="hqVerifierMoteur()">Vérifier le moteur</button>
        <button class="btn btn-ghost btn-sm" onclick="hqPassageManuel()">Lancer un passage maintenant</button>
        ${HQ.moteur ? `<ul class="hq-check"><li>${HQ.moteur.cleApi?'✅':'❌'} Clé API</li><li>${HQ.moteur.declencheur?'✅':'❌'} Déclencheur</li><li>Budget restant : ${hqUSD(HQ.moteur.budgetRestant)}</li></ul>` : ''}
        ${HQ.couts ? `<p>Ce mois : ${HQ.couts.appels||0} appels · ${(HQ.couts.tokensEntree||0).toLocaleString('fr-FR')} jetons en entrée · ${(HQ.couts.tokensSortie||0).toLocaleString('fr-FR')} en sortie · ${HQ.couts.recherchesWeb||0} recherches web</p>` : '<p class="hq-dim">Aucune consommation ce mois-ci.</p>'}
      </section>
      <section class="hq-carte"><h2 class="hq-h2">Journal d'activité</h2><div id="hq-journal"><p class="hq-vide">Chargement…</p></div></section>
    </div>`;
  hqEcouteLocale('journal', db.collection('agenceJournal').orderBy('ts','desc').limit(80), s => {
    const z = document.getElementById('hq-journal'); if(!z) return;
    z.innerHTML = s.empty ? '<p class="hq-vide">Journal vide.</p>' : '<ul class="hq-journal">' + s.docs.map(d => { const j = d.data(); return `<li><span class="hq-dim">${esc(hqQuand(j.ts))}</span> ${hqBadge(j.type, j.type === 'erreur' || j.type === 'budget' ? 'danger' : 'neutre')} ${esc(j.message)}</li>`; }).join('') + '</ul>';
  });
}
async function hqEnregistrerReglages(f){
  await hqConfig({budgetMensuelUSD:Math.max(0, Number(f.budget.value)||0), fuseau:f.fuseau.value, modele:f.modele.value, effort:f.effort.value,
    missionsParPassage:Math.max(0, Math.min(4, Number(f.parPassage.value)||0)), missionsParJourMax:Math.max(0, Math.min(20, Number(f.parJour.value)||0)),
    planification:f.planification.checked, objectifsHebdo:f.objectifs.checked, ideesHebdo:f.idees.checked, rechercheWeb:f.web.checked});
}
async function hqAutonomie(agent, niveau){ const a = Object.assign({}, (HQ.config||{}).autonomie || {}); a[agent] = niveau; await hqConfig({autonomie:a}); }
async function hqPassageManuel(){
  hqToast('Passage lancé (jusqu\'à quelques minutes)…', 'info');
  const r = await hqMoteur('passage');
  hqToast(r.ok ? 'Passage terminé : ' + ((r.bilan && r.bilan.missions) || []).length + ' mission(s) traitée(s).' : 'Passage impossible : ' + r.error, r.ok ? 'success' : 'danger');
}

/* ======================= FICHE D'UN COLLABORATEUR ======================= */
function hqOuvrirFiche(id){
  const a = agenceAgent(id); if(!a) return;
  hqDemarrer();
  HQ.ui.fiche = id; HQ.ui.ficheOnglet = HQ.ui.ficheOnglet || 'apercu';
  hqModale(`${a.prenom} ${a.nom}`, `<div id="hq-fiche"></div>`, 'large', () => { HQ.ui.fiche = null; if(HQ.ecoutesLocales['fil-hq-fiche-msgs']){ HQ.ecoutesLocales['fil-hq-fiche-msgs'](); delete HQ.ecoutesLocales['fil-hq-fiche-msgs']; } });
  db.collection('agenceDocuments').where('agent','==',id).limit(60).get().then(s => { HQ.ficheDocs = s.docs.map(d => ({id:d.id, ...d.data()})).sort((x,y) => (hqDate(y.creeLe)||0) - (hqDate(x.creeLe)||0)); hqFicheMaj(); }).catch(() => { HQ.ficheDocs = []; });
  hqFicheMaj(true);
}
function hqFicheMaj(premier){
  const id = HQ.ui.fiche, z = document.getElementById('hq-fiche'); if(!id || !z) return;
  const a = agenceAgent(id), d = HQ.agents[id] || {}, s = hqStatutAgent(id), info = AGENCE_STATUTS_AGENT[s] || AGENCE_STATUTS_AGENT.disponible;
  const M = HQ.missions.filter(m => m.agent === id);
  const terminees = M.filter(m => m.statut === 'termine'), prochaines = M.filter(m => m.statut === 'a_faire'), bloquees = M.filter(m => m.statut === 'bloquee');
  const props = HQ.validations.filter(v => v.demandeur === id);
  const st = d.stats || {}, cout = ((HQ.couts||{}).parAgent || {})[id] || 0;
  const onglet = HQ.ui.ficheOnglet;
  const cur = d.missionId ? HQ.missions.find(m => m.id === d.missionId) : null;
  const ongletsHTML = [['apercu','Aperçu'],['missions','Missions'],['documents','Documents'],['memoire','Mémoire'],['messages','Messagerie']].map(([k,l]) => `<button type="button" role="tab" aria-selected="${onglet===k}" class="hq-onglet ${onglet===k?'hq-onglet-actif':''}" onclick="HQ.ui.ficheOnglet='${k}'; hqFicheMaj(true)">${l}</button>`).join('');
  const entete = `<div class="hq-fiche-tete"><canvas class="hq-portrait" width="120" height="120" data-portrait="${id}" aria-hidden="true"></canvas>
    <div><p class="hq-fiche-role">${esc(a.emoji)} ${esc(a.role)} · ${esc(AGENCE_DEPTS[a.dept].label)}</p><p>${esc(a.personnalite)}</p>
    <p>${hqBadge(info.label, info.ton)} ${d.activite ? `<span class="hq-dim">${esc(d.activite)}</span>` : ''}</p>
    ${cur || d.missionTitre ? `<p><strong>Mission en cours :</strong> ${esc(d.missionTitre || (cur && cur.titre) || '')}</p><span class="hq-progress hq-progress-l"><span style="width:${(cur ? cur.progression : d.progression) || 0}%"></span></span><p class="hq-dim">Progression réelle : ${(cur ? cur.progression : d.progression) || 0} %</p>` : '<p class="hq-dim">Aucune mission en cours d\'exécution.</p>'}</div></div>
    <div class="hq-onglets" role="tablist">${ongletsHTML}</div>`;
  let corps = '';
  if(onglet === 'apercu'){
    corps = `<dl class="hq-indicateurs">
        <div><dt>Missions terminées</dt><dd>${terminees.length}</dd></div><div><dt>Documents produits</dt><dd>${st.documents||0}</dd></div>
        <div><dt>Idées proposées</dt><dd>${st.idees||0}</dd></div><div><dt>Bloquées</dt><dd>${bloquees.length}</dd></div>
        <div><dt>En file</dt><dd>${prochaines.length}</dd></div><div><dt>Coût IA du mois</dt><dd>${hqUSD(cout)}</dd></div></dl>
      <h3 class="hq-h3">Missions</h3><ul class="hq-mini-liste">${a.missions.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <h3 class="hq-h3">Compétences</h3><p>${a.competences.map(x => hqBadge(x,'neutre')).join(' ')}</p>
      <h3 class="hq-h3">Objectifs</h3><ul class="hq-mini-liste">${a.objectifs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <h3 class="hq-h3">Propositions</h3>${props.length ? '<ul class="hq-mini-liste">' + props.slice(0,10).map(v => `<li>${v.statut === 'en_attente' ? hqBadge('À décider','warning') : v.statut === 'approuvee' ? hqBadge('Acceptée','success') : hqBadge('Refusée','neutre')} ${esc(v.titre)}</li>`).join('') + '</ul>' : '<p class="hq-dim">Aucune proposition.</p>'}
      <div class="hq-form-actions"><button class="btn btn-primary btn-sm" onclick="hqFormMission('${id}')">Confier une mission à ${esc(a.prenom)}</button></div>`;
  } else if(onglet === 'missions'){
    const bloc = (titre, arr) => `<h3 class="hq-h3">${titre} (${arr.length})</h3>` + (arr.length ? '<ul class="hq-mini-liste">' + arr.slice(0,25).map(m => `<li><button class="hq-lien" onclick="hqOuvrirMission('${m.id}')">${esc(m.titre)}</button> <span class="hq-dim">${esc(hqQuand(m.majLe))}${(m.preuves||[]).length ? ' · ' + m.preuves.length + ' preuve(s)' : ''}</span></li>`).join('') + '</ul>' : '<p class="hq-dim">—</p>');
    corps = bloc('Prochaines missions', prochaines) + bloc('Bloquées', bloquees) + bloc('Tâches terminées', terminees) +
      bloc('Historique de travail', M.slice().sort((x,y) => (hqDate(y.majLe)||0) - (hqDate(x.majLe)||0)));
  } else if(onglet === 'documents'){
    const docs = HQ.ficheDocs || [];
    corps = docs.length ? '<ul class="hq-mini-liste">' + docs.map(x => `<li><button class="hq-lien" onclick="hqOuvrirDocument('${x.id}')">${esc(x.titre)}</button> <span class="hq-dim">${esc(HQ_TYPES_DOC[x.type]||x.type)} · ${esc(HQ_STATUT_DOC[x.statut]||x.statut)} · ${esc(hqQuand(x.creeLe))}</span></li>`).join('') + '</ul>' : '<p class="hq-vide">Aucun document produit pour le moment.</p>';
  } else if(onglet === 'memoire'){
    const mem = (d.memoire || []).slice().reverse();
    corps = `<p class="hq-dim">Mémoire professionnelle : notes que ${esc(a.prenom)} a choisi de retenir (60 dernières).</p>` + (mem.length ? '<ul class="hq-mini-liste">' + mem.map(n => `<li>${esc(n.note)} <span class="hq-dim">${esc(hqQuand(n.le))}</span></li>`).join('') + '</ul>' : '<p class="hq-vide">Mémoire vide.</p>');
  } else if(onglet === 'messages'){
    if(!premier && document.getElementById('hq-fiche-msgs')) return;
    corps = `<section class="hq-conv hq-conv-fiche"><div class="hq-conv-msgs" id="hq-fiche-msgs" aria-live="polite"></div>
      <form class="hq-conv-saisie" onsubmit="event.preventDefault(); const t=this.texte; hqEnvoyerMessage('${id}', t.value); t.value='';">
      <label class="sr-only" for="hq-fiche-saisie">Message à ${esc(a.prenom)}</label><textarea id="hq-fiche-saisie" name="texte" rows="2" maxlength="4000" placeholder="${esc(a.prenom)}, …" onkeydown="if(event.key==='Enter' && !event.shiftKey){ event.preventDefault(); this.form.requestSubmit(); }"></textarea><button class="btn btn-primary">Envoyer</button></form></section>`;
  }
  /* Saisie en cours dans la fiche : on ne remplace que l'en-tête. */
  const saisie = document.activeElement && z.contains(document.activeElement) && /TEXTAREA|INPUT|SELECT/.test(document.activeElement.tagName);
  if(saisie && !premier) return;
  z.innerHTML = entete + `<div class="hq-fiche-corps" role="tabpanel">${corps}</div>`;
  hqPortraits(z);
  if(onglet === 'messages') hqEcouterFil(id, 'hq-fiche-msgs');
}

/* ---------- Fenêtre modale accessible ---------- */
let hqModaleRetour = null, hqModaleFermeture = null;
function hqModale(titre, html, taille, onFermer){
  hqFermerModale(true);
  hqModaleRetour = document.activeElement; hqModaleFermeture = onFermer || null;
  const fond = document.createElement('div');
  fond.className = 'hq-modale-fond'; fond.id = 'hq-modale';
  fond.innerHTML = `<div class="hq-modale ${taille === 'large' ? 'hq-modale-large' : ''}" role="dialog" aria-modal="true" aria-labelledby="hq-modale-titre">
    <div class="hq-modale-tete"><h2 id="hq-modale-titre">${esc(titre)}</h2><button type="button" class="hq-fermer" onclick="hqFermerModale()" aria-label="Fermer">×</button></div>
    <div class="hq-modale-corps">${html}</div></div>`;
  fond.addEventListener('click', e => { if(e.target === fond) hqFermerModale(); });
  fond.addEventListener('keydown', e => { if(e.key === 'Escape') hqFermerModale(); });
  document.body.appendChild(fond);
  const f = fond.querySelector('.hq-fermer'); if(f) f.focus();
}
function hqFermerModale(silencieux){
  const m = document.getElementById('hq-modale'); if(!m) return;
  m.remove();
  if(hqModaleFermeture){ const f = hqModaleFermeture; hqModaleFermeture = null; f(); }
  if(!silencieux && hqModaleRetour && hqModaleRetour.focus) hqModaleRetour.focus();
}

/* ---------- Enregistrement des onglets ---------- */
const HQ_VUES = {
  'hq-openspace':hqVueOpenspace, 'hq-tableau':hqVueTableau, 'hq-kanban':hqVueKanban, 'hq-validations':hqVueValidations,
  'hq-messagerie':hqVueMessagerie, 'hq-reunions':hqVueReunions, 'hq-documents':hqVueDocuments, 'hq-reglages':hqVueReglages
};
Object.keys(HQ_VUES).forEach(t => registerTeacherTab(t, () => hqCoquille(t)));
/* Compteur du menu : décisions en attente (lu par 15-navigation.js). */
function hqNbDecisions(){ return HQ.pret ? hqValidationsEnAttente().length : 0; }
