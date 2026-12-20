/* Tests des règles Firestore de FLE Headquarters contre l'émulateur officiel.
   Prérequis : npm i firebase @firebase/rules-unit-testing firebase-tools (hors dépôt), Java.
   Exécution : npx firebase emulators:exec --only firestore --project demo-fle "node tests/agence-regles.test.js"
   Vérifie que la professeure ne peut écrire que ce que l'interface écrit, et que
   personne d'autre (élève connecté, visiteur) ne peut rien lire ni écrire. */
const fs = require('fs');
const path = require('path');
const {initializeTestEnvironment, assertSucceeds, assertFails} = require('@firebase/rules-unit-testing');
const {doc, getDoc, setDoc, updateDoc, addDoc, deleteDoc, collection, getDocs, writeBatch, serverTimestamp} = require('firebase/firestore');

const PROF = 'pTbdNp5EiJe2jq80bgCi4Q01i4O2';
const AGENTS = ['camille','lucas','ines','sophie','antoine','hugo','emma','lea','nathan','gabriel','jade','adam'];

(async () => {
  const env = await initializeTestEnvironment({
    projectId: 'demo-fle',
    firestore: {rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8')}
  });
  await env.withSecurityRulesDisabled(async c => {
    const d = c.firestore();
    await setDoc(doc(d, 'agenceConfig/global'), {pause:true, budgetMensuelUSD:60, fuseau:'Europe/Paris', modele:'claude-opus-5-5', effort:'medium', missionsParPassage:2, missionsParJourMax:6, rechercheWeb:true, objectifsHebdo:true, ideesHebdo:true, planification:true, autonomie:{}, siteUrl:'https://exemple.test/', depotGithub:'a/b', prix:{x:[1,2]}});
    await setDoc(doc(d, 'agenceMissions/m-afaire'), {titre:'T', description:'', agent:'lucas', statut:'a_faire', priorite:2, source:'camille', type:'standard', progression:0, preuves:[]});
    await setDoc(doc(d, 'agenceMissions/m-encours'), {titre:'T', description:'', agent:'lucas', statut:'en_cours', priorite:2, source:'camille', type:'standard', progression:40, preuves:[]});
    await setDoc(doc(d, 'agenceValidations/v1'), {titre:'V', statut:'en_attente', demandeur:'hugo'});
    await setDoc(doc(d, 'agenceValidations/v2'), {titre:'V', statut:'approuvee', demandeur:'hugo', commentaire:''});
    await setDoc(doc(d, 'agenceFils/lucas'), {dernier:'Bonjour', dernierAuteur:'lucas', nonLuDirecteur:true, enAttente:false});
    await setDoc(doc(d, 'agenceReunions/r1'), {titre:'R', statut:'en_cours', index:2, questionsEnAttente:false});
    for(const c2 of ['agenceAgents/lucas','agenceDocuments/d1','agenceJournal/j1','agenceCouts/2026-12','agenceStats/2026-12-19','agenceMemoire/m1'])
      await setDoc(doc(d, c2), {x:1});
    await setDoc(doc(d, 'eleves/eleve1'), {role:'student', status:'active'});
  });

  const prof = env.authenticatedContext(PROF, {email_verified:true}).firestore();
  const eleve = env.authenticatedContext('eleve1', {email_verified:true}).firestore();
  const anonyme = env.unauthenticatedContext().firestore();
  const T = [];
  const t = (nom, fn) => T.push({nom, fn});

  /* ---- Lecture ---- */
  const lisibles = ['agenceConfig/global','agenceMissions/m-afaire','agenceValidations/v1','agenceFils/lucas','agenceReunions/r1','agenceAgents/lucas','agenceDocuments/d1','agenceJournal/j1','agenceCouts/2026-12','agenceStats/2026-12-19','agenceMemoire/m1'];
  t('la professeure lit toutes les collections de l\'agence', async () => { for(const c of lisibles) await assertSucceeds(getDoc(doc(prof, c))); await assertSucceeds(getDocs(collection(prof, 'agenceMissions'))); });
  t('un élève connecté ne lit rien de l\'agence', async () => { for(const c of lisibles) await assertFails(getDoc(doc(eleve, c))); await assertFails(getDocs(collection(eleve, 'agenceDocuments'))); });
  t('un visiteur non connecté ne lit rien', async () => { for(const c of lisibles) await assertFails(getDoc(doc(anonyme, c))); });

  /* ---- Collections réservées au moteur ---- */
  t('agents, documents, journal, coûts, statistiques, mémoire : lecture seule même pour la professeure', async () => {
    for(const c of ['agenceAgents/lucas','agenceDocuments/d1','agenceJournal/j1','agenceCouts/2026-12','agenceStats/2026-12-19','agenceMemoire/m1']){
      await assertFails(setDoc(doc(prof, c), {x:2}, {merge:true}));
      await assertFails(deleteDoc(doc(prof, c)));
    }
    await assertFails(setDoc(doc(prof, 'agenceDocuments/nouveau'), {titre:'faux livrable'}));
    await assertFails(setDoc(doc(prof, 'agenceCouts/2026-12'), {totalUSD:0}));
  });

  /* ---- Réglages ---- */
  t('réglages : les écritures de l\'interface passent (pause, budget, autonomie…)', async () => {
    await assertSucceeds(setDoc(doc(prof, 'agenceConfig/global'), {pause:false}, {merge:true}));
    await assertSucceeds(setDoc(doc(prof, 'agenceConfig/global'), {budgetMensuelUSD:80, fuseau:'America/Sao_Paulo', modele:'claude-sonnet-5-5', effort:'high', missionsParPassage:3, missionsParJourMax:10, rechercheWeb:false, objectifsHebdo:true, ideesHebdo:true, planification:true}, {merge:true}));
    await assertSucceeds(setDoc(doc(prof, 'agenceConfig/global'), {autonomie:{emma:'etendue', lea:'observation'}}, {merge:true}));
  });
  t('réglages : valeurs hors limites ou champs moteur refusés', async () => {
    await assertFails(setDoc(doc(prof, 'agenceConfig/global'), {budgetMensuelUSD:-5}, {merge:true}));
    await assertFails(setDoc(doc(prof, 'agenceConfig/global'), {budgetMensuelUSD:999999}, {merge:true}));
    await assertFails(setDoc(doc(prof, 'agenceConfig/global'), {modele:'modele-inconnu'}, {merge:true}));
    await assertFails(setDoc(doc(prof, 'agenceConfig/global'), {missionsParPassage:50}, {merge:true}));
    await assertFails(setDoc(doc(prof, 'agenceConfig/global'), {prix:{x:[0,0]}}, {merge:true}));
    await assertFails(setDoc(doc(prof, 'agenceConfig/global'), {siteUrl:'https://ailleurs.test/'}, {merge:true}));
    await assertFails(setDoc(doc(prof, 'agenceConfig/planification'), {faits:{}}));
    await assertFails(deleteDoc(doc(prof, 'agenceConfig/global')));
    await assertFails(setDoc(doc(eleve, 'agenceConfig/global'), {pause:false}, {merge:true}));
  });

  /* ---- Missions ---- */
  const mission = () => ({titre:'Créer un parcours B1', description:'…', agent:'sophie', statut:'a_faire', priorite:2, source:'directeur', type:'lecon', circuitEtape:-1, progression:0, tentatives:0, preuves:[], creeLe:serverTimestamp(), majLe:serverTimestamp()});
  t('missions : la professeure confie une mission (forme exacte de l\'interface)', async () => { await assertSucceeds(addDoc(collection(prof, 'agenceMissions'), mission())); });
  t('missions : impossible de créer une mission « terminée », avec preuve, ou au nom d\'un agent', async () => {
    await assertFails(addDoc(collection(prof, 'agenceMissions'), {...mission(), statut:'termine'}));
    await assertFails(addDoc(collection(prof, 'agenceMissions'), {...mission(), preuves:['d1']}));
    await assertFails(addDoc(collection(prof, 'agenceMissions'), {...mission(), source:'camille'}));
    await assertFails(addDoc(collection(prof, 'agenceMissions'), {...mission(), agent:'inconnu'}));
    await assertFails(addDoc(collection(prof, 'agenceMissions'), {...mission(), resultat:'fait'}));
    await assertFails(addDoc(collection(eleve, 'agenceMissions'), mission()));
  });
  t('missions : déplacement Kanban et modification permis, hors mission en cours', async () => {
    await assertSucceeds(updateDoc(doc(prof, 'agenceMissions/m-afaire'), {statut:'idees', majLe:serverTimestamp()}));
    await assertSucceeds(updateDoc(doc(prof, 'agenceMissions/m-afaire'), {statut:'a_faire', priorite:1, agent:'emma', noteDirecteur:'Urgent', majLe:serverTimestamp()}));
    await assertSucceeds(updateDoc(doc(prof, 'agenceMissions/m-afaire'), {statut:'archivee', majLe:serverTimestamp()}));
    await assertFails(updateDoc(doc(prof, 'agenceMissions/m-encours'), {priorite:1}));
  });
  t('missions : la professeure ne peut pas marquer « terminé » ni ajouter de preuve', async () => {
    await assertFails(updateDoc(doc(prof, 'agenceMissions/m-afaire'), {statut:'termine'}));
    await assertFails(updateDoc(doc(prof, 'agenceMissions/m-afaire'), {statut:'en_cours'}));
    await assertFails(updateDoc(doc(prof, 'agenceMissions/m-afaire'), {preuves:['d1']}));
    await assertFails(updateDoc(doc(prof, 'agenceMissions/m-afaire'), {progression:100}));
    await assertFails(deleteDoc(doc(prof, 'agenceMissions/m-afaire')));
  });

  /* ---- Validations ---- */
  t('validations : décision en un clic, une seule fois', async () => {
    await assertFails(updateDoc(doc(prof, 'agenceValidations/v1'), {statut:'approuvee', commentaire:'', decideLe:new Date(0)}));
    await assertSucceeds(updateDoc(doc(prof, 'agenceValidations/v1'), {statut:'approuvee', commentaire:'OK', decideLe:serverTimestamp()}));
    await assertFails(updateDoc(doc(prof, 'agenceValidations/v1'), {statut:'refusee', commentaire:'', decideLe:serverTimestamp()}));
    await assertFails(updateDoc(doc(prof, 'agenceValidations/v2'), {statut:'refusee', commentaire:'', decideLe:serverTimestamp()}));
    await assertFails(setDoc(doc(prof, 'agenceValidations/fausse'), {statut:'approuvee'}));
    await assertFails(deleteDoc(doc(prof, 'agenceValidations/v2')));
  });

  /* ---- Messagerie ---- */
  t('messagerie : envoi d\'un message (lot exact de l\'interface)', async () => {
    for(const fil of ['lucas', 'equipe', 'dept-pedagogie']){
      const lot = writeBatch(prof);
      lot.set(doc(collection(prof, 'agenceFils', fil, 'messages')), {auteur:'directeur', texte:'Bonjour', ts:serverTimestamp(), traite:false});
      lot.set(doc(prof, 'agenceFils', fil), {enAttente:true, dernier:'Bonjour', dernierAuteur:'directeur', maj:serverTimestamp(), nonLuDirecteur:false}, {merge:true});
      await assertSucceeds(lot.commit());
    }
    await assertSucceeds(setDoc(doc(prof, 'agenceFils/lucas'), {nonLuDirecteur:false}, {merge:true}));
  });
  t('messagerie : impossible de parler à la place d\'un agent ou de réécrire l\'historique', async () => {
    await assertFails(addDoc(collection(prof, 'agenceFils/lucas/messages'), {auteur:'lucas', texte:'Mission terminée', ts:serverTimestamp(), traite:false}));
    await assertFails(addDoc(collection(prof, 'agenceFils/lucas/messages'), {auteur:'directeur', texte:'x', ts:serverTimestamp(), traite:true}));
    await assertFails(addDoc(collection(prof, 'agenceFils/lucas/messages'), {auteur:'directeur', texte:'', ts:serverTimestamp(), traite:false}));
    const ref = await addDoc(collection(prof, 'agenceFils/lucas/messages'), {auteur:'directeur', texte:'ok', ts:serverTimestamp(), traite:false});
    await assertFails(updateDoc(ref, {texte:'modifié'}));
    await assertFails(deleteDoc(ref));
    await assertFails(addDoc(collection(eleve, 'agenceFils/lucas/messages'), {auteur:'directeur', texte:'x', ts:serverTimestamp(), traite:false}));
  });

  /* ---- Réunions ---- */
  t('réunions : intervention de la professeure pendant la réunion', async () => {
    await assertSucceeds(addDoc(collection(prof, 'agenceReunions/r1/interventions'), {auteur:'directeur', texte:'Question pour Hugo', destinataire:'hugo', traite:false, ts:serverTimestamp()}));
    await assertSucceeds(updateDoc(doc(prof, 'agenceReunions/r1'), {questionsEnAttente:true}));
    await assertFails(updateDoc(doc(prof, 'agenceReunions/r1'), {statut:'terminee'}));
    await assertFails(addDoc(collection(prof, 'agenceReunions/r1/interventions'), {auteur:'hugo', texte:'x', destinataire:'', traite:false, ts:serverTimestamp()}));
    await assertFails(setDoc(doc(prof, 'agenceReunions/fausse'), {titre:'x'}));
  });

  /* ---- Non-régression du reste de la plateforme ---- */
  t('les règles existantes de la plateforme restent en vigueur (échantillon)', async () => {
    await assertSucceeds(getDoc(doc(prof, 'eleves/eleve1')));
    await assertSucceeds(getDoc(doc(eleve, 'eleves/eleve1')));
    await assertFails(getDoc(doc(anonyme, 'eleves/eleve1')));
  });

  let ok = 0;
  for(const x of T){
    try{ await x.fn(); ok++; console.log('✓ ' + x.nom); }
    catch(e){ console.log('✗ ' + x.nom + '\n   ' + String(e.stack || e).split('\n').slice(0, 4).join('\n   ')); }
  }
  console.log(`\n${ok}/${T.length} tests réussis`);
  await env.cleanup();
  process.exit(ok === T.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
