/* ======================= FLE HEADQUARTERS — OPEN SPACE ISOMÉTRIQUE (2.5D) =======================
   Canvas 2D sans bibliothèque. Personnages et mobilier originaux, dessinés par le code.

   Règle d'honnêteté : la position et la posture de chaque personnage viennent de son statut
   RÉEL (agenceAgents.statut, écrit par le moteur serveur) :
     travaille → à son bureau, tape au clavier, écran allumé ;
     reunion   → à sa place dans la salle de réunion (l'orateur réel parle) ;
     presente  → dans le bureau du directeur, document en main (une décision l'attend) ;
     bloque    → à son bureau, bulle « ! » ;
     pause     → agence en pause : espace détente.
   Seuls les agents « disponibles » peuvent, si l'option est cochée, faire des déplacements
   décoratifs (café, visite à un collègue) : leur anneau au sol devient alors pointillé et
   l'infobulle l'indique. Aucune animation décorative n'est associée à un travail. */

const hqOS = {decor:true, cycle:true, canvas:null, ctx:null, persos:{}, raf:0, dernier:0, survol:null, echelle:1, ox:0, oy:0, w:0, h:0, reduit:false};
try{ const p = JSON.parse(localStorage.getItem('hqOS') || '{}'); if(typeof p.decor === 'boolean') hqOS.decor = p.decor; if(typeof p.cycle === 'boolean') hqOS.cycle = p.cycle; }catch(e){}
function hqOSPrefs(){ try{ localStorage.setItem('hqOS', JSON.stringify({decor:hqOS.decor, cycle:hqOS.cycle})); }catch(e){} hqOpenspaceMaj(); }

const OS_TW = 56, OS_TH = 28, OS_W = 24, OS_H = 18;
const OS_SALLES = [
  {cle:'direction', nom:'Bureau de la direction', x0:0, y0:0, x1:6, y1:5, sol:'#E9DDCB', lien:['hq-messagerie','dept-direction']},
  {cle:'reunion', nom:'Salle de réunion', x0:6, y0:0, x1:13, y1:6, sol:'#DDE4EA', lien:['hq-reunions']},
  {cle:'dev', nom:'Pôle développement', x0:13, y0:0, x1:24, y1:6, sol:'#D8E0EB', lien:['hq-messagerie','dept-tech']},
  {cle:'dg', nom:'Votre bureau', x0:0, y0:5, x1:6, y1:11, sol:'#EBD9C3', lien:['hq-validations']},
  {cle:'pedagogie', nom:'Pôle pédagogique', x0:6, y0:6, x1:15, y1:11, sol:'#DCE8DE', lien:['hq-messagerie','dept-pedagogie']},
  {cle:'studio', nom:'Studio de création', x0:15, y0:6, x1:20, y1:11, sol:'#F2E2DC', lien:['hq-messagerie','dept-creation']},
  {cle:'stats', nom:'Salle des statistiques', x0:20, y0:6, x1:24, y1:11, sol:'#D6EAE5', lien:['hq-tableau']},
  {cle:'biblio', nom:'Bibliothèque pédagogique', x0:0, y0:11, x1:6, y1:18, sol:'#EAE2D2', lien:['hq-documents']},
  {cle:'marketing', nom:'Pôle marketing & SEO', x0:6, y0:11, x1:16, y1:18, sol:'#E1E4EF', lien:['hq-messagerie','dept-marketing']},
  {cle:'detente', nom:'Espace détente', x0:16, y0:11, x1:24, y1:18, sol:'#F0E6D4', lien:null}
];
const OS_BUREAUX = {
  camille:[2.2,2.2], lucas:[15,2.6], gabriel:[19.5,2.6], sophie:[7.6,8.2], antoine:[10.2,8.2], jade:[12.8,8.2],
  ines:[16.8,8.2], nathan:[21.2,8.6], hugo:[7.8,13.4], emma:[10.4,13.4], lea:[13,13.4], adam:[10.4,16]
};
const OS_REUNION = (() => {
  const s = [[7.2,3.3]];
  [8.2,9.1,10,10.9,11.8].forEach(x => s.push([x,1.6])); [8.2,9.1,10,10.9,11.8].forEach(x => s.push([x,4.9])); s.push([12.6,3.3]);
  return s;
})();
const OS_VISITE_DG = [[2.4,9.9],[3.5,9.9],[1.3,9.9],[4.6,10.1],[3,10.6],[4.2,10.6]];
const OS_DETENTE = [[18,13.2],[19.2,13.9],[21.2,13.6],[17.6,15.8],[19,16.4],[20.4,16],[22.2,15.2],[22.6,16.6],[18.4,14.8],[21.4,14.6],[23,13.8],[17,14.4]];

/* ---------- Projection ---------- */
function osP(gx, gy, gz){ return [hqOS.ox + (gx - gy) * OS_TW / 2 * hqOS.echelle, hqOS.oy + (gx + gy) * OS_TH / 2 * hqOS.echelle - (gz||0) * hqOS.echelle]; }
function osInverse(mx, my){ const a = (mx - hqOS.ox) / (OS_TW / 2 * hqOS.echelle), b = (my - hqOS.oy) / (OS_TH / 2 * hqOS.echelle); return [(a + b) / 2, (b - a) / 2]; }
function osPoly(ctx, pts, fond, trait){ ctx.beginPath(); pts.forEach((p,i) => i ? ctx.lineTo(p[0],p[1]) : ctx.moveTo(p[0],p[1])); ctx.closePath(); if(fond){ ctx.fillStyle = fond; ctx.fill(); } if(trait){ ctx.strokeStyle = trait; ctx.lineWidth = 1; ctx.stroke(); } }
function osTeinte(hex, f){
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if(f < 0){ r *= 1+f; g *= 1+f; b *= 1+f; } else { r += (255-r)*f; g += (255-g)*f; b += (255-b)*f; }
  return `rgb(${r|0},${g|0},${b|0})`;
}
/* Boîte isométrique : [gx,gx+w] × [gy,gy+d], hauteur h (unités écran à l'échelle 1). */
function osBoite(ctx, gx, gy, w, d, h, couleur, z){
  z = z || 0;
  const A = osP(gx+w, gy, z+h), B = osP(gx+w, gy+d, z+h), C = osP(gx, gy+d, z+h), D = osP(gx, gy, z+h);
  const B0 = osP(gx+w, gy+d, z), C0 = osP(gx, gy+d, z), A0 = osP(gx+w, gy, z);
  osPoly(ctx, [C, B, B0, C0], osTeinte(couleur, -0.18));
  osPoly(ctx, [B, A, A0, B0], osTeinte(couleur, -0.32));
  osPoly(ctx, [D, A, B, C], couleur);
}

/* ---------- Ciel et lumière ---------- */
function osHeure(){
  const tz = (HQ.config && HQ.config.fuseau) || 'Europe/Paris';
  try{ const p = new Intl.DateTimeFormat('en-GB', {timeZone:tz, hour:'2-digit', minute:'2-digit', hourCycle:'h23'}).formatToParts(new Date()); return Number(p.find(x=>x.type==='hour').value) + Number(p.find(x=>x.type==='minute').value)/60; }catch(e){ return 12; }
}
function osNuit(){ if(!hqOS.cycle) return 0; const h = osHeure(); if(h >= 8 && h <= 18) return 0; if(h >= 21 || h <= 5) return 1; return h < 8 ? (8-h)/3 : (h-18)/3; }
function osCiel(ctx, x0, y0, x1, y1, nuit){
  const g = ctx.createLinearGradient(0, Math.min(y0,y1) - 60*hqOS.echelle, 0, Math.max(y0,y1));
  if(nuit > 0.6){ g.addColorStop(0,'#141B33'); g.addColorStop(1,'#2C3A63'); }
  else if(nuit > 0.1){ g.addColorStop(0,'#4D5D8F'); g.addColorStop(1,'#F2A97E'); }
  else { g.addColorStop(0,'#8EC5E8'); g.addColorStop(1,'#DDF0FA'); }
  return g;
}

/* ---------- Décor ---------- */
function osMurs(ctx, nuit){
  const H = 92, mur = '#F4EFE7';
  /* mur arrière gauche (x = 0) et arrière droit (y = 0) */
  osPoly(ctx, [osP(0,0,H), osP(0,OS_H,H), osP(0,OS_H,0), osP(0,0,0)], osTeinte(mur,-0.08));
  osPoly(ctx, [osP(0,0,H), osP(OS_W,0,H), osP(OS_W,0,0), osP(0,0,0)], osTeinte(mur,-0.02));
  const ciel = osCiel(ctx, 0, osP(0,0,H)[1], 0, osP(0,0,0)[1], nuit);
  const fenetre = (a, b, axe) => {
    for(let i = a; i < b; i += 2.2){
      const pts = axe === 'x' ? [osP(i+0.25,0,H-14), osP(i+1.95,0,H-14), osP(i+1.95,0,22), osP(i+0.25,0,22)] : [osP(0,i+0.25,H-14), osP(0,i+1.95,H-14), osP(0,i+1.95,22), osP(0,i+0.25,22)];
      osPoly(ctx, pts, ciel, 'rgba(90,90,90,.35)');
      const m = axe === 'x' ? [osP(i+1.1,0,H-14), osP(i+1.1,0,22)] : [osP(0,i+1.1,H-14), osP(0,i+1.1,22)];
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2*hqOS.echelle; ctx.beginPath(); ctx.moveTo(m[0][0],m[0][1]); ctx.lineTo(m[1][0],m[1][1]); ctx.stroke();
      if(nuit > 0.6){ ctx.fillStyle = 'rgba(255,255,230,.8)'; for(let k = 0; k < 3; k++){ const p = axe === 'x' ? osP(i+0.5+k*0.5,0,H-24-k*9) : osP(0,i+0.5+k*0.5,H-24-k*9); ctx.fillRect(p[0],p[1],1.5,1.5); } }
    }
  };
  fenetre(0.4, OS_W - 1, 'x'); fenetre(0.4, OS_H - 1, 'y');
  /* plinthe */
  osPoly(ctx, [osP(0,0,5), osP(OS_W,0,5), osP(OS_W,0,0), osP(0,0,0)], '#CFC6B8');
  osPoly(ctx, [osP(0,0,5), osP(0,OS_H,5), osP(0,OS_H,0), osP(0,0,0)], '#C2B9AB');
}
function osSols(ctx){
  OS_SALLES.forEach(s => {
    osPoly(ctx, [osP(s.x0,s.y0), osP(s.x1,s.y0), osP(s.x1,s.y1), osP(s.x0,s.y1)], s.sol);
    ctx.strokeStyle = 'rgba(0,0,0,.035)'; ctx.lineWidth = 1;
    for(let x = s.x0+1; x < s.x1; x++){ const a = osP(x,s.y0), b = osP(x,s.y1); ctx.beginPath(); ctx.moveTo(a[0],a[1]); ctx.lineTo(b[0],b[1]); ctx.stroke(); }
  });
  /* tapis du bureau du directeur */
  osPoly(ctx, [osP(1,6.2), osP(5,6.2), osP(5,10.4), osP(1,10.4)], 'rgba(140,90,75,.22)');
  /* cloisons vitrées basses */
  ctx.lineWidth = 2*hqOS.echelle; ctx.strokeStyle = 'rgba(120,150,170,.45)';
  OS_SALLES.forEach(s => { [[s.x1,s.y0,s.x1,s.y1],[s.x0,s.y1,s.x1,s.y1]].forEach(([a,b,c,d]) => { if(c >= OS_W && a >= OS_W) return; if(d >= OS_H && b >= OS_H) return;
    const p = osP(a,b,16), q = osP(c,d,16); ctx.beginPath(); ctx.moveTo(p[0],p[1]); ctx.lineTo(q[0],q[1]); ctx.stroke(); }); });
}
const OS_NOMS_COURTS = {direction:'Direction', reunion:'Réunion', dev:'Dév.', dg:'Votre bureau', pedagogie:'Pédagogie', studio:'Studio', stats:'Stats', biblio:'Biblio.', marketing:'Marketing & SEO', detente:'Détente'};
function osLibelles(ctx){
  const petit = hqOS.w < 520, taille = petit ? 9 : Math.max(9, 11*hqOS.echelle);
  ctx.font = `600 ${taille}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center';
  OS_SALLES.forEach(s => { const p = osP(s.x0 + 0.5 + (s.x1 - s.x0) * 0.5, s.y1 - 0.45); const t = petit ? OS_NOMS_COURTS[s.cle] : s.nom; const w = ctx.measureText(t).width + 10;
    const x = Math.min(Math.max(p[0], w/2 + 3), hqOS.w - w/2 - 3), h = taille + 6;
    ctx.fillStyle = 'rgba(255,255,255,.82)'; ctx.beginPath(); ctx.roundRect(x-w/2, p[1]-h/2, w, h, 6); ctx.fill();
    ctx.fillStyle = '#34423D'; ctx.fillText(t, x, p[1] + taille*0.36); });
}
function osPlante(ctx, gx, gy, t, taille){
  taille = taille || 1;
  osBoite(ctx, gx-0.22, gy-0.22, 0.44, 0.44, 14*taille, '#B9805F');
  const p = osP(gx, gy, 14*taille), e = hqOS.echelle * taille;
  const v = Math.sin(t/1400 + gx) * 1.2 * e;
  [['#4E7D5B',0,-14,11],['#5F9A6D',-7,-8,8],['#3F6B4C',7,-9,8],['#6FAE7C',2,-22,7]].forEach(([c,dx,dy,r]) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(p[0]+dx*e+v, p[1]+dy*e, r*e, 0, Math.PI*2); ctx.fill(); });
}
function osEcran(ctx, gx, gy, allume, t, style){
  const p = osP(gx, gy, 30), e = hqOS.echelle;
  ctx.fillStyle = '#2A2F36'; ctx.fillRect(p[0]-1.5*e, p[1], 3*e, 8*e);
  ctx.fillStyle = '#20252B'; ctx.beginPath(); ctx.roundRect(p[0]-13*e, p[1]-18*e, 26*e, 17*e, 2*e); ctx.fill();
  ctx.fillStyle = allume ? '#BFE3F5' : '#3A4350'; ctx.fillRect(p[0]-11*e, p[1]-16*e, 22*e, 13*e);
  if(allume){
    if(style === 'graph'){ ctx.fillStyle = '#2A9D8F'; [5,9,6,11].forEach((hh,i) => ctx.fillRect(p[0]-9*e+i*5*e, p[1]-4*e-hh*e, 3*e, hh*e)); }
    else { ctx.fillStyle = 'rgba(40,70,110,.6)'; for(let i = 0; i < 4; i++){ const l = (6 + ((i*7 + Math.floor(t/400)) % 9)) * e; ctx.fillRect(p[0]-9*e, p[1]-14*e+i*3*e, l, 1.4*e); } }
    ctx.fillStyle = 'rgba(190,230,250,.18)'; ctx.beginPath(); ctx.ellipse(p[0], p[1]+4*e, 22*e, 9*e, 0, 0, Math.PI*2); ctx.fill();
  }
}
function osBureau(ctx, gx, gy, allume, t, style, couleur){
  osBoite(ctx, gx, gy, 1.6, 0.85, 26, couleur || '#C9A27E');
  osEcran(ctx, gx + 0.8, gy + 0.3, allume, t, style);
  const p = osP(gx + 1.25, gy + 0.55, 26), e = hqOS.echelle;
  ctx.fillStyle = '#E8E4DC'; ctx.fillRect(p[0]-5*e, p[1]-1*e, 8*e, 2.5*e); // clavier
  ctx.fillStyle = '#F7F3EA'; ctx.beginPath(); ctx.arc(osP(gx+0.25, gy+0.5, 26)[0], osP(gx+0.25, gy+0.5, 26)[1]-2*e, 2.2*e, 0, Math.PI*2); ctx.fill(); // tasse
}
function osChaise(ctx, gx, gy, couleur){ osBoite(ctx, gx-0.25, gy-0.25, 0.5, 0.5, 12, couleur || '#4A5560'); osBoite(ctx, gx-0.25, gy-0.3, 0.5, 0.08, 26, couleur || '#4A5560', 12); }

/* Objets du décor (mobilier) : liste {profondeur, dessin}. */
function osMobilier(t){
  const L = [], add = (gx, gy, f) => L.push({p: gx + gy, f});
  const travaille = id => hqStatutAgent(id) === 'travaille';
  Object.entries(OS_BUREAUX).forEach(([id, [x,y]]) => {
    add(x + 0.8, y - 0.55, ctx => osChaise(ctx, x + 0.8, y - 0.45));
    add(x + 1.2, y + 0.6, ctx => osBureau(ctx, x, y, travaille(id) || hqStatutAgent(id) === 'bloque', t, id === 'nathan' ? 'graph' : 'code', id === 'camille' ? '#A97C5A' : null));
  });
  /* votre bureau : grand bureau, fauteuil, drapeau, plante */
  add(2.6, 6.9, ctx => osBoite(ctx, 1.6, 7.6, 0.6, 0.6, 30, '#3E3A38'));
  add(3.6, 8.6, ctx => { osBoite(ctx, 1.2, 8, 3, 1.1, 28, '#7A5236'); osEcran(ctx, 2.7, 8.4, true, t, 'graph'); });
  add(5.3, 6.1, ctx => osPlante(ctx, 5.3, 5.6, t, 1.2));
  /* salle de réunion */
  add(9.9, 3.3, ctx => { osBoite(ctx, 7.9, 2.4, 4.3, 1.8, 24, '#EDEAE4'); });
  OS_REUNION.forEach(([x,y]) => add(x - 0.1, y - 0.25, ctx => osChaise(ctx, x, y - (y < 3 ? 0.1 : -0.1), '#6B7A8A')));
  add(12.5, 0.6, ctx => { const a = osP(8,0.05,80), b = osP(12,0.05,80), c = osP(12,0.05,40), d = osP(8,0.05,40); osPoly(ctx, [a,b,c,d], '#1E2630'); const reu = HQ.reunions.find(r => r.statut === 'en_cours');
    osPoly(ctx, [osP(8.2,0.06,77), osP(11.8,0.06,77), osP(11.8,0.06,43), osP(8.2,0.06,43)], reu ? '#2F4858' : '#2A323C');
    if(reu){ const m = osP(10,0.06,62); ctx.fillStyle = '#fff'; ctx.font = `600 ${9*hqOS.echelle}px Inter`; ctx.textAlign = 'center'; ctx.fillText('RÉUNION EN COURS', m[0], m[1]); } });
  /* salle des statistiques : grand écran avec les VRAIS compteurs de missions */
  add(23.6, 6.5, ctx => {
    const a = osP(23.95,6.4,82), b = osP(23.95,10.6,82), c = osP(23.95,10.6,38), d = osP(23.95,6.4,38);
    osPoly(ctx, [a,b,c,d], '#1C2A30');
    const S = ['a_faire','en_cours','verification','validation','termine'], col = ['#98C1D9','#4A6FA5','#E9C46A','#F4A261','#2A9D8F'];
    const n = S.map(s => HQ.missions.filter(m => m.statut === s).length), mx = Math.max(1, ...n);
    S.forEach((s,i) => { const y = 6.8 + i * 0.75, hh = 6 + n[i] / mx * 30; osPoly(ctx, [osP(23.94,y,42+hh), osP(23.94,y+0.45,42+hh), osP(23.94,y+0.45,42), osP(23.94,y,42)], col[i]); });
  });
  /* studio : chevalet et tablette */
  add(18.8, 9.6, ctx => { osBoite(ctx, 18.4, 9.3, 0.15, 0.6, 46, '#8B6B4A'); osPoly(ctx, [osP(18.3,9.2,58), osP(18.3,10.1,58), osP(18.3,10.1,30), osP(18.3,9.2,30)], '#FDFBF7', 'rgba(0,0,0,.2)'); const p = osP(18.3,9.6,46); ctx.fillStyle = '#F28C7A'; ctx.beginPath(); ctx.arc(p[0], p[1], 5*hqOS.echelle, 0, 7); ctx.fill(); });
  /* pôle pédagogique : tableau blanc */
  add(14.6, 6.4, ctx => { osPoly(ctx, [osP(14.9,6.4,70), osP(14.9,9.4,70), osP(14.9,9.4,36), osP(14.9,6.4,36)], '#FBFBF8', 'rgba(0,0,0,.25)'); const p = osP(14.9,7.2,62); ctx.fillStyle = '#3D5A80'; ctx.font = `${8*hqOS.echelle}px Inter`; ctx.fillText('A1 → C2', p[0], p[1]); });
  /* bibliothèque : étagères et table de lecture */
  for(let i = 0; i < 3; i++){ const x = 0.4 + i * 1.8; add(x + 0.8, 11.3, ctx => { osBoite(ctx, x, 11.15, 1.6, 0.5, 64, '#8A6A4F'); for(let r = 0; r < 4; r++) for(let k = 0; k < 6; k++){ const p = osP(x + 0.2 + k*0.22, 11.65, 8 + r*14); ctx.fillStyle = ['#C0392B','#2F4858','#E9C46A','#55786C','#8E7DBE','#F4A261'][(k+r+i)%6]; ctx.fillRect(p[0], p[1]-11*hqOS.echelle, 3.5*hqOS.echelle, 10*hqOS.echelle); } }); }
  add(3, 15, ctx => { osBoite(ctx, 1.8, 14.2, 2.4, 1.2, 22, '#B48A64'); osBoite(ctx, 2.4, 14.5, 0.5, 0.35, 4, '#F2E6C8', 22); });
  /* détente : comptoir, machine à café (vapeur), canapé, table basse */
  add(23, 12.2, ctx => { osBoite(ctx, 21.6, 11.3, 2.2, 0.8, 30, '#E0D5C3'); osBoite(ctx, 22.6, 11.4, 0.55, 0.5, 22, '#3B3B3B', 30); const p = osP(22.85, 11.6, 52); ctx.fillStyle = '#E63946'; ctx.beginPath(); ctx.arc(p[0], p[1]+6*hqOS.echelle, 1.6*hqOS.echelle, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.5*hqOS.echelle; for(let k = 0; k < 2; k++){ const o = ((t/30) + k*12) % 24; ctx.globalAlpha = 1 - o/24; ctx.beginPath(); ctx.moveTo(p[0]+k*4, p[1]-o*hqOS.echelle); ctx.quadraticCurveTo(p[0]+k*4+3, p[1]-o*hqOS.echelle-4, p[0]+k*4, p[1]-o*hqOS.echelle-8); ctx.stroke(); } ctx.globalAlpha = 1; });
  add(18.6, 17.3, ctx => { osBoite(ctx, 16.6, 16.9, 3.2, 0.9, 16, '#55786C'); osBoite(ctx, 16.6, 17.5, 3.2, 0.3, 30, '#4A6B5F'); });
  add(19.8, 15.3, ctx => osBoite(ctx, 19.2, 14.9, 1.2, 0.7, 12, '#C9A27E'));
  /* plantes */
  [[5.6,0.5],[12.6,0.5],[23.4,0.6],[0.6,4.6],[14.6,10.4],[19.6,6.5],[5.5,17.4],[15.5,17.4],[23.4,17.2],[16.4,11.6],[6.4,10.5]].forEach(([x,y]) => add(x, y, ctx => osPlante(ctx, x, y, t)));
  return L;
}

/* ---------- Personnages ---------- */
function osDessinerPerso(ctx, sx, sy, look, pose, t, e, options){
  options = options || {};
  const phase = t / 160 + (options.decalage || 0);
  const marche = pose === 'marche', assis = ['assis','tape','ecoute','parle-assis'].includes(pose);
  const respir = Math.sin(t/700 + (options.decalage||0)) * 0.6 * e;
  const rebond = marche ? Math.abs(Math.sin(phase)) * 2 * e : 0;
  const base = sy - rebond;
  if(!options.portrait){ ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.beginPath(); ctx.ellipse(sx, sy, 10*e, 4*e, 0, 0, Math.PI*2); ctx.fill(); }
  /* jambes */
  ctx.fillStyle = look.bas;
  const hJ = assis ? 6 : 14;
  const dj = marche ? Math.sin(phase) * 3.5 * e : 0;
  ctx.beginPath(); ctx.roundRect(sx - 6*e + dj, base - hJ*e, 5*e, hJ*e, 2*e); ctx.fill();
  ctx.beginPath(); ctx.roundRect(sx + 1*e - dj, base - hJ*e, 5*e, hJ*e, 2*e); ctx.fill();
  ctx.fillStyle = '#2B2B2B'; ctx.fillRect(sx - 6.5*e + dj, base - 2*e, 6*e, 2.5*e); ctx.fillRect(sx + 0.5*e - dj, base - 2*e, 6*e, 2.5*e);
  const hautBuste = base - hJ*e - 20*e + respir;
  /* buste avec dégradé (volume) */
  const g = ctx.createLinearGradient(sx - 10*e, 0, sx + 10*e, 0);
  g.addColorStop(0, osTeinte(look.haut, 0.15)); g.addColorStop(1, osTeinte(look.haut, -0.25));
  ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(sx - 9.5*e, hautBuste, 19*e, 21*e, [7*e, 7*e, 3*e, 3*e]); ctx.fill();
  ctx.fillStyle = look.accent; ctx.beginPath(); ctx.moveTo(sx - 3.5*e, hautBuste + 0.5*e); ctx.lineTo(sx, hautBuste + 5*e); ctx.lineTo(sx + 3.5*e, hautBuste + 0.5*e); ctx.closePath(); ctx.fill();
  /* bras */
  const bras = (cote, angle, avantBras) => {
    const ex = sx + cote * 9*e, ey = hautBuste + 3*e;
    ctx.strokeStyle = osTeinte(look.haut, -0.1); ctx.lineWidth = 4.5*e; ctx.lineCap = 'round';
    const mx = ex + Math.sin(angle) * 9*e * cote, my = ey + Math.cos(angle) * 9*e;
    ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(mx, my); ctx.stroke();
    const fx = mx + Math.sin(avantBras) * 7*e * cote, fy = my + Math.cos(avantBras) * 7*e;
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(fx, fy); ctx.stroke();
    ctx.fillStyle = look.peau; ctx.beginPath(); ctx.arc(fx, fy, 2.4*e, 0, 7); ctx.fill();
    return [fx, fy];
  };
  if(pose === 'tape'){ const k = Math.sin(t/90); bras(-1, 0.5, 1.4 + k*0.15); bras(1, 0.5, 1.4 - k*0.15); }
  else if(pose === 'presente'){ bras(-1, 0.15, 0.1); const m = bras(1, 1.2, 2.2); ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = '#9AA'; ctx.lineWidth = 0.8; ctx.fillRect(m[0]-1*e, m[1]-10*e, 8*e, 10*e); ctx.strokeRect(m[0]-1*e, m[1]-10*e, 8*e, 10*e); ctx.fillStyle = '#9AA'; for(let i = 0; i < 3; i++) ctx.fillRect(m[0]+0.5*e, m[1]-8*e+i*2.5*e, 5*e, 0.8*e); }
  else if(pose === 'parle' || pose === 'parle-assis'){ bras(-1, 0.2, 0.2); bras(1, 0.9 + Math.sin(t/260)*0.35, 1.8); }
  else if(pose === 'cafe'){ bras(-1, 0.15, 0.1); const m = bras(1, 0.6, 2.4); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(m[0]-2*e, m[1]-5*e, 4.5*e, 5*e); }
  else { const s = marche ? Math.sin(phase) * 0.45 : 0; bras(-1, 0.12 + s, 0.12 + s); bras(1, 0.12 - s, 0.12 - s); }
  /* cou et tête */
  const tx = sx, ty = hautBuste - 8.5*e;
  ctx.fillStyle = osTeinte(look.peau, -0.1); ctx.fillRect(sx - 2.5*e, hautBuste - 3*e, 5*e, 4*e);
  const cheveux = look.cheveux, style = look.coiffure;
  if(style === 'long' || style === 'queue' || style === 'carre'){ ctx.fillStyle = osTeinte(cheveux, -0.1); ctx.beginPath(); ctx.roundRect(tx - 9.5*e, ty - 4*e, 19*e, style === 'long' ? 20*e : style === 'carre' ? 13*e : 10*e, 5*e); ctx.fill(); }
  if(style === 'queue'){ ctx.fillStyle = cheveux; ctx.beginPath(); ctx.ellipse(tx + 9*e, ty + 4*e, 3*e, 7*e, -0.3, 0, 7); ctx.fill(); }
  const gt = ctx.createRadialGradient(tx - 3*e, ty - 3*e, 1*e, tx, ty, 10*e);
  gt.addColorStop(0, osTeinte(look.peau, 0.18)); gt.addColorStop(1, osTeinte(look.peau, -0.12));
  ctx.fillStyle = gt; ctx.beginPath(); ctx.ellipse(tx, ty, 8.5*e, 9*e, 0, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = osTeinte(look.peau, -0.08); ctx.beginPath(); ctx.arc(tx - 8.5*e, ty + 1*e, 2*e, 0, 7); ctx.arc(tx + 8.5*e, ty + 1*e, 2*e, 0, 7); ctx.fill();
  /* cheveux (dessus) */
  ctx.fillStyle = cheveux;
  ctx.beginPath(); ctx.ellipse(tx, ty - 4*e, style === 'rase' ? 8.3*e : 9.2*e, style === 'rase' ? 5*e : 6.5*e, 0, Math.PI, Math.PI*2); ctx.fill();
  if(style !== 'rase'){ ctx.beginPath(); ctx.ellipse(tx - 2*e, ty - 4*e, 7*e, 3*e, -0.2, 0, Math.PI); ctx.fill(); }
  if(style === 'chignon'){ ctx.beginPath(); ctx.arc(tx + 1*e, ty - 12*e, 4.2*e, 0, 7); ctx.fill(); }
  if(style === 'boucles'){ for(let i = 0; i < 7; i++){ ctx.beginPath(); ctx.arc(tx - 8*e + i*2.7*e, ty - 7*e - Math.sin(i)*1.5*e, 3*e, 0, 7); ctx.fill(); } }
  if(style === 'couettes'){ ctx.beginPath(); ctx.ellipse(tx - 10*e, ty - 1*e, 3*e, 5*e, 0.4, 0, 7); ctx.ellipse(tx + 10*e, ty - 1*e, 3*e, 5*e, -0.4, 0, 7); ctx.fill(); ctx.fillStyle = look.accent; ctx.fillRect(tx - 10.5*e, ty - 6*e, 2.5*e, 2*e); ctx.fillRect(tx + 8*e, ty - 6*e, 2.5*e, 2*e); }
  if(look.barbe){ ctx.fillStyle = osTeinte(cheveux, 0.05); ctx.globalAlpha = 0.75; ctx.beginPath(); ctx.ellipse(tx, ty + 5*e, 6.5*e, 4*e, 0, 0, Math.PI); ctx.fill(); ctx.globalAlpha = 1; }
  /* visage */
  const cligne = (Math.floor(t/120 + (options.decalage||0)*37) % 38) === 0;
  ctx.fillStyle = '#2B2420';
  if(cligne){ ctx.fillRect(tx - 4*e, ty + 0.5*e, 2.6*e, 0.8*e); ctx.fillRect(tx + 1.5*e, ty + 0.5*e, 2.6*e, 0.8*e); }
  else { ctx.beginPath(); ctx.arc(tx - 2.8*e, ty + 0.8*e, 1.15*e, 0, 7); ctx.arc(tx + 2.8*e, ty + 0.8*e, 1.15*e, 0, 7); ctx.fill(); }
  if(look.lunettes){ ctx.strokeStyle = '#2B2B2B'; ctx.lineWidth = 0.9*e; ctx.beginPath(); ctx.arc(tx - 2.8*e, ty + 0.8*e, 2.6*e, 0, 7); ctx.moveTo(tx + 5.4*e, ty + 0.8*e); ctx.arc(tx + 2.8*e, ty + 0.8*e, 2.6*e, 0, 7); ctx.moveTo(tx - 0.2*e, ty + 0.8*e); ctx.lineTo(tx + 0.2*e, ty + 0.8*e); ctx.stroke(); }
  ctx.fillStyle = 'rgba(230,120,110,.35)'; ctx.beginPath(); ctx.arc(tx - 5*e, ty + 3.2*e, 1.6*e, 0, 7); ctx.arc(tx + 5*e, ty + 3.2*e, 1.6*e, 0, 7); ctx.fill();
  ctx.strokeStyle = '#7A3E33'; ctx.lineWidth = 0.9*e; ctx.beginPath();
  if(pose === 'parle' || pose === 'parle-assis'){ ctx.ellipse(tx, ty + 4.6*e, 1.6*e, 1.1*e + Math.abs(Math.sin(t/110))*0.8*e, 0, 0, 7); }
  else ctx.arc(tx, ty + 3.4*e, 2.3*e, 0.2*Math.PI, 0.8*Math.PI);
  ctx.stroke();
  return ty - 12*e;
}

/* Portrait (fiche, listes) : buste agrandi sur fond de la couleur du département. */
function hqDessinerPortrait(c, a){
  if(!c || !a || !c.getContext) return;
  const ctx = c.getContext('2d'), w = c.width, h = c.height;
  ctx.clearRect(0, 0, w, h);
  ctx.save(); ctx.beginPath(); ctx.arc(w/2, h/2, w/2, 0, 7); ctx.clip();
  const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, osTeinte(AGENCE_DEPTS[a.dept].couleur, 0.75)); g.addColorStop(1, osTeinte(AGENCE_DEPTS[a.dept].couleur, 0.45));
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const e = w / 44;
  osDessinerPerso(ctx, w/2, h + 13*e, a.look, 'debout', 0, e, {portrait:true});
  ctx.restore();
}

/* ---------- État cible de chaque personnage, déduit des données réelles ---------- */
function osCible(id){
  const s = hqStatutAgent(id), b = OS_BUREAUX[id], siege = [b[0] + 0.8, b[1] - 0.35];
  if(s === 'reunion'){ const i = AGENCE_EQUIPE.findIndex(a => a.id === id); const reu = HQ.reunions.find(r => r.statut === 'en_cours'); return {pos: OS_REUNION[i], pose: reu && reu.orateur === id ? 'parle-assis' : 'ecoute', reel:true}; }
  if(s === 'presente'){ const qui = AGENCE_EQUIPE.filter(a => hqStatutAgent(a.id) === 'presente').map(a => a.id); return {pos: OS_VISITE_DG[Math.max(0, qui.indexOf(id)) % OS_VISITE_DG.length], pose:'presente', reel:true}; }
  if(s === 'pause'){ const i = AGENCE_EQUIPE.findIndex(a => a.id === id); return {pos: OS_DETENTE[i % OS_DETENTE.length], pose:'cafe', reel:true}; }
  if(s === 'travaille') return {pos: siege, pose:'tape', reel:true};
  if(s === 'bloque') return {pos: siege, pose:'assis', reel:true};
  return {pos: siege, pose:'assis', reel:true};
}
function hqOpenspaceMaj(){
  if(!hqOS.canvas) return;
  AGENCE_EQUIPE.forEach((a, i) => {
    const c = osCible(a.id);
    let p = hqOS.persos[a.id];
    if(!p){ p = hqOS.persos[a.id] = {id:a.id, x:c.pos[0], y:c.pos[1], chemin:[], pose:c.pose, decor:null, prochain: performance.now() + 8000 + Math.random()*25000, decalage:i*1.7}; }
    const statut = hqStatutAgent(a.id);
    /* Une activité réelle annule immédiatement toute animation décorative. */
    if(p.decor && (statut !== 'disponible' || !hqOS.decor)){ p.decor = null; }
    if(!p.decor) osAller(p, c.pos, c.pose);
  });
}
function osAller(p, pos, pose){
  const fin = p.chemin.length ? p.chemin[p.chemin.length - 1] : [p.x, p.y];
  p.poseFinale = pose;
  if(Math.abs(fin[0] - pos[0]) < 0.01 && Math.abs(fin[1] - pos[1]) < 0.01){ if(!p.chemin.length) p.pose = pose; return; }
  if(hqOS.reduit){ p.x = pos[0]; p.y = pos[1]; p.chemin = []; p.pose = pose; return; }
  /* trajet en L, le long des axes de la grille */
  p.chemin = [[pos[0], p.y], [pos[0], pos[1]]];
}
function osDecor(p, maintenant){
  if(!hqOS.decor || hqOS.reduit || hqStatutAgent(p.id) !== 'disponible') return;
  if(p.decor){
    if(!p.chemin.length && maintenant > p.decor.jusqua){
      if(p.decor.etape === 'aller'){ const b = OS_BUREAUX[p.id]; p.decor = {etape:'retour', jusqua:0, nom:p.decor.nom}; osAller(p, [b[0] + 0.8, b[1] - 0.35], 'assis'); }
      else { p.decor = null; p.prochain = maintenant + 20000 + Math.random()*40000; }
    }
    return;
  }
  if(maintenant < p.prochain) return;
  if(Math.random() < 0.55){
    const spot = OS_DETENTE[Math.floor(Math.random()*OS_DETENTE.length)];
    p.decor = {etape:'aller', jusqua: maintenant + 9000 + Math.random()*9000, nom:'pause café'};
    osAller(p, spot, 'cafe');
  } else {
    const autres = AGENCE_EQUIPE.filter(a => a.id !== p.id); const c = autres[Math.floor(Math.random()*autres.length)];
    const b = OS_BUREAUX[c.id];
    p.decor = {etape:'aller', jusqua: maintenant + 7000 + Math.random()*6000, nom:'discussion avec ' + c.prenom};
    osAller(p, [b[0] + 1.9, b[1] + 0.2], 'parle');
  }
}
function osAvancer(p, dt){
  if(!p.chemin.length){ p.pose = p.poseFinale || p.pose; return; }
  const [tx, ty] = p.chemin[0], v = 2.4 * dt / 1000;
  const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
  if(d <= v){ p.x = tx; p.y = ty; p.chemin.shift(); if(!p.chemin.length) p.pose = p.poseFinale; }
  else { p.x += dx / d * v; p.y += dy / d * v; p.pose = 'marche'; }
}

/* ---------- Boucle de rendu ---------- */
function osDimensionner(){
  const c = hqOS.canvas; if(!c) return;
  const largeur = c.parentElement.clientWidth || 900;
  const ratio = window.devicePixelRatio || 1;
  const echelle = Math.min(1.3, largeur / ((OS_W + OS_H) * OS_TW / 2 + 40));
  const hauteur = Math.round(((OS_W + OS_H) * OS_TH / 2 + 130) * echelle);
  c.style.width = largeur + 'px'; c.style.height = hauteur + 'px';
  c.width = Math.round(largeur * ratio); c.height = Math.round(hauteur * ratio);
  hqOS.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  hqOS.echelle = echelle; hqOS.w = largeur; hqOS.h = hauteur;
  hqOS.ox = largeur / 2 + (OS_H - OS_W) * OS_TW / 4 * echelle; hqOS.oy = 112 * echelle;
}
function osDessiner(t){
  const ctx = hqOS.ctx, nuit = osNuit();
  ctx.clearRect(0, 0, hqOS.w, hqOS.h);
  osMurs(ctx, nuit); osSols(ctx);
  const items = osMobilier(t);
  Object.values(hqOS.persos).forEach(p => items.push({p: p.x + p.y, f: c => osPerso(c, p, t)}));
  items.sort((a, b) => a.p - b.p).forEach(i => i.f(ctx));
  osLibelles(ctx);
  if(nuit > 0){ ctx.fillStyle = `rgba(20,28,60,${0.28 * nuit})`; ctx.fillRect(0, 0, hqOS.w, hqOS.h); }
  /* bulles au premier plan */
  Object.values(hqOS.persos).forEach(p => osBulle(ctx, p, t));
}
function osPerso(ctx, p, t){
  const a = agenceAgent(p.id), [sx, sy] = osP(p.x, p.y), e = hqOS.echelle * 0.95;
  const statut = hqStatutAgent(p.id);
  const couleurs = {travaille:'#3D7DD8', reunion:'#8E6CC0', presente:'#E09F3E', bloque:'#C0392B', pause:'#8A8F94', disponible:'#9AA3A0'};
  /* anneau au sol : plein = réel, pointillés = décoratif */
  ctx.save(); ctx.strokeStyle = couleurs[statut] || '#9AA3A0'; ctx.lineWidth = 2.2*e;
  if(p.decor) ctx.setLineDash([3*e, 3*e]);
  ctx.beginPath(); ctx.ellipse(sx, sy, 13*e, 5.5*e, 0, 0, Math.PI*2); ctx.stroke(); ctx.restore();
  if(hqOS.survol === p.id){ ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(sx, sy, 15*e, 6.5*e, 0, 0, 7); ctx.fill(); }
  p.tete = osDessinerPerso(ctx, sx, sy, a.look, p.pose, t, e, {decalage:p.decalage});
  p.sx = sx; p.sy = sy;
}
function osBulle(ctx, p, t){
  if(p.sx == null) return;
  const a = agenceAgent(p.id), d = HQ.agents[p.id] || {}, statut = hqStatutAgent(p.id), e = hqOS.echelle;
  let icone = null, fond = '#fff';
  const fil = HQ.fils[p.id] || {};
  if(statut === 'bloque'){ icone = '!'; fond = '#C0392B'; }
  else if(statut === 'presente'){ icone = '📄'; }
  else if(fil.nonLuDirecteur && fil.dernierAuteur === p.id){ icone = '✉'; }
  else if(p.pose === 'parle-assis'){ icone = '💬'; }
  else if(statut === 'travaille' && Math.floor(t/600) % 2 === 0){ icone = '⌨'; }
  const y = p.tete - 6*e + Math.sin(t/300) * 1.5*e;
  if(icone){
    ctx.fillStyle = fond; ctx.strokeStyle = 'rgba(0,0,0,.15)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(p.sx - 9*e, y - 16*e, 18*e, 15*e, 5*e); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p.sx - 3*e, y - 1.5*e); ctx.lineTo(p.sx, y + 3*e); ctx.lineTo(p.sx + 3*e, y - 1.5*e); ctx.fill();
    ctx.fillStyle = fond === '#fff' ? '#303B38' : '#fff'; ctx.font = `700 ${10*e}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillText(icone, p.sx, y - 5*e);
  }
  if(hqOS.survol === p.id || statut === 'travaille' || statut === 'presente'){
    ctx.font = `600 ${9.5*e}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center';
    const nom = a.prenom, w = ctx.measureText(nom).width + 10;
    ctx.fillStyle = 'rgba(48,59,56,.85)'; ctx.beginPath(); ctx.roundRect(p.sx - w/2, p.sy + 7*e, w, 13*e, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(nom, p.sx, p.sy + 16.5*e);
  }
}
function osBoucle(t){
  if(!hqOS.canvas || !document.body.contains(hqOS.canvas)){ hqOS.canvas = null; hqOS.raf = 0; return; }
  const dt = Math.min(100, t - (hqOS.dernier || t)); hqOS.dernier = t;
  Object.values(hqOS.persos).forEach(p => { osDecor(p, t); osAvancer(p, dt); });
  osDessiner(t);
  hqOS.raf = requestAnimationFrame(osBoucle);
}
function osPersoSous(mx, my){
  let meilleur = null, dmin = 1e9;
  Object.values(hqOS.persos).forEach(p => { if(p.sx == null) return; const dx = mx - p.sx, dy = my - (p.sy - 22*hqOS.echelle); const d = dx*dx/(14*14) + dy*dy/(30*30); if(d < 1.2 / (hqOS.echelle*hqOS.echelle) && d < dmin){ dmin = d; meilleur = p; } });
  return meilleur;
}
function hqOpenspaceMonter(canvas){
  if(!canvas) return;
  hqOS.canvas = canvas; hqOS.ctx = canvas.getContext('2d');
  hqOS.reduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  hqOS.persos = {};
  osDimensionner(); hqOpenspaceMaj();
  if(!hqOS.ecouteTaille){ hqOS.ecouteTaille = true; window.addEventListener('resize', () => { if(hqOS.canvas) osDimensionner(); }); }
  const bulle = document.getElementById('hq-infobulle');
  canvas.addEventListener('mousemove', ev => {
    const r = canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const p = osPersoSous(mx, my);
    hqOS.survol = p ? p.id : null;
    const [gx, gy] = osInverse(mx, my);
    const salle = !p && OS_SALLES.find(s => gx >= s.x0 && gx < s.x1 && gy >= s.y0 && gy < s.y1);
    canvas.style.cursor = p || (salle && salle.lien) ? 'pointer' : 'default';
    if(!bulle) return;
    if(p){
      const a = agenceAgent(p.id), d = HQ.agents[p.id] || {}, s = hqStatutAgent(p.id), info = AGENCE_STATUTS_AGENT[s] || AGENCE_STATUTS_AGENT.disponible;
      bulle.innerHTML = `<strong>${esc(a.prenom)} ${esc(a.nom)}</strong><br>${esc(a.role)}<br><span>${esc(info.label)}</span>${d.activite ? '<br>' + esc(d.activite) : ''}${p.decor ? `<br><em>Animation décorative (${esc(p.decor.nom)}) — aucun travail en cours</em>` : ''}`;
      bulle.hidden = false; bulle.style.left = Math.min(mx + 14, r.width - 230) + 'px'; bulle.style.top = (my + 14) + 'px';
    } else if(salle){ bulle.innerHTML = `<strong>${esc(salle.nom)}</strong>${salle.lien ? '<br>Cliquer pour ouvrir' : ''}`; bulle.hidden = false; bulle.style.left = Math.min(mx + 14, r.width - 230) + 'px'; bulle.style.top = (my + 14) + 'px'; }
    else bulle.hidden = true;
  });
  canvas.addEventListener('mouseleave', () => { hqOS.survol = null; if(bulle) bulle.hidden = true; });
  canvas.addEventListener('click', ev => {
    const r = canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const p = osPersoSous(mx, my);
    if(p){ hqOuvrirFiche(p.id); return; }
    const [gx, gy] = osInverse(mx, my);
    const salle = OS_SALLES.find(s => gx >= s.x0 && gx < s.x1 && gy >= s.y0 && gy < s.y1);
    if(salle && salle.lien){ if(salle.lien[1]) HQ.ui.fil = salle.lien[1]; setTeacherTab(salle.lien[0]); }
  });
  if(!hqOS.raf) hqOS.raf = requestAnimationFrame(osBoucle);
}
