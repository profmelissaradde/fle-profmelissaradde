/* Faux SDK Firebase « compat » en mémoire, pour tester l'interface dans un vrai navigateur
   sans projet Firebase. Couvre la partie de l'API utilisée par la plateforme : auth
   (connexion professeure), Firestore (collection/doc/sous-collections, where, orderBy,
   limit, limitToLast, onSnapshot, get, add, set/merge, update, batch, transactions,
   FieldValue, Timestamp). Données initiales : window.__SEED = { 'chemin/doc': {...} }.
   Toutes les écritures sont tracées dans window.__ECRITURES. */
(function(){
  const store = new Map();
  const ecouteurs = new Set();
  window.__ECRITURES = [];
  class Timestamp {
    constructor(ms){ this._ms = ms; }
    static now(){ return new Timestamp(Date.now()); }
    static fromDate(d){ return new Timestamp(d.getTime()); }
    static fromMillis(ms){ return new Timestamp(ms); }
    toDate(){ return new Date(this._ms); }
    toMillis(){ return this._ms; }
    valueOf(){ return this._ms; }
    get seconds(){ return Math.floor(this._ms / 1000); }
  }
  const SENTINELLE = {serverTimestamp:'__ts', delete:'__del'};
  const FieldValue = {
    serverTimestamp: () => ({__fv:'ts'}),
    delete: () => ({__fv:'del'}),
    arrayUnion: (...v) => ({__fv:'union', v}),
    increment: n => ({__fv:'inc', n})
  };
  const reviver = v => {
    if(v && typeof v === 'object' && v.__date) return new Timestamp(Date.parse(v.__date));
    if(Array.isArray(v)) return v.map(reviver);
    if(v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k,x]) => [k, reviver(x)]));
    return v;
  };
  Object.entries(window.__SEED || {}).forEach(([p, d]) => store.set(p, reviver(d)));
  const copie = v => v instanceof Timestamp ? v : Array.isArray(v) ? v.map(copie) : (v && typeof v === 'object') ? Object.fromEntries(Object.entries(v).map(([k,x]) => [k, copie(x)])) : v;
  function appliquer(avant, patch, fusion){
    const res = fusion ? copie(avant || {}) : {};
    Object.entries(patch).forEach(([k, v]) => {
      if(v && v.__fv === 'ts') res[k] = Timestamp.now();
      else if(v && v.__fv === 'del') delete res[k];
      else if(v && v.__fv === 'union') res[k] = Array.from(new Set([...(res[k] || []), ...v.v]));
      else if(v && v.__fv === 'inc') res[k] = (res[k] || 0) + v.n;
      else if(k.includes('.')){ const [a, ...b] = k.split('.'); res[a] = appliquer(res[a] || {}, {[b.join('.')]: v}, true); }
      else res[k] = copie(v);
    });
    return res;
  }
  let notifPrevue = false;
  function notifier(){ if(notifPrevue) return; notifPrevue = true; setTimeout(() => { notifPrevue = false; ecouteurs.forEach(f => { try{ f(); }catch(e){ console.error(e); } }); }, 0); }
  function ecrire(chemin, donnees, mode){
    const avant = store.get(chemin);
    if(mode === 'update' && !avant) throw Object.assign(new Error('No document to update: ' + chemin), {code:'not-found'});
    const apres = appliquer(avant, donnees, mode !== 'set');
    store.set(chemin, apres);
    window.__ECRITURES.push({chemin, mode, donnees: JSON.parse(JSON.stringify(donnees, (k, v) => v instanceof Timestamp ? v.toDate().toISOString() : v))});
    notifier();
  }
  function snapDoc(chemin){
    const d = store.get(chemin), id = chemin.split('/').pop();
    return {id, exists: !!d, ref: new DocRef(chemin), data: () => d ? copie(d) : undefined, get: k => d ? d[k] : undefined};
  }
  const cmp = (a, b) => { a = a instanceof Timestamp ? a._ms : a; b = b instanceof Timestamp ? b._ms : b; return a > b ? 1 : a < b ? -1 : 0; };
  class Query {
    constructor(chemin, opts){ this.chemin = chemin; this.o = Object.assign({where:[], order:[], limit:0, last:0}, opts || {}); }
    _q(p){ return new Query(this.chemin, Object.assign({}, this.o, p)); }
    where(f, op, v){ return this._q({where: this.o.where.concat([[f, op, v]])}); }
    orderBy(f, dir){ return this._q({order: this.o.order.concat([[f, dir || 'asc']])}); }
    limit(n){ return this._q({limit:n}); }
    limitToLast(n){ return this._q({last:n}); }
    startAfter(){ return this; }
    _docs(){
      const prof = this.chemin.split('/').length;
      let r = [...store.keys()].filter(p => p.startsWith(this.chemin + '/') && p.split('/').length === prof + 1).map(snapDoc);
      this.o.where.forEach(([f, op, v]) => { r = r.filter(s => { const x = s.data()[f];
        if(op === '==') return cmp(x, v) === 0 && x !== undefined; if(op === '!=') return x !== v; if(op === 'in') return v.includes(x);
        if(op === 'array-contains') return Array.isArray(x) && x.includes(v);
        if(x === undefined || x === null) return false;
        if(op === '>=') return cmp(x, v) >= 0; if(op === '<=') return cmp(x, v) <= 0; if(op === '>') return cmp(x, v) > 0; if(op === '<') return cmp(x, v) < 0; return true; }); });
      if(this.o.order.length){
        r = r.filter(s => this.o.order.every(([f]) => s.data()[f] !== undefined));
        r.sort((a, b) => { for(const [f, d] of this.o.order){ const c = cmp(a.data()[f], b.data()[f]); if(c) return d === 'desc' ? -c : c; } return 0; });
      }
      if(this.o.limit) r = r.slice(0, this.o.limit);
      if(this.o.last) r = r.slice(-this.o.last);
      return r;
    }
    _snap(){ const docs = this._docs(); return {docs, empty: !docs.length, size: docs.length, forEach: f => docs.forEach(f), docChanges: () => docs.map(d => ({type:'added', doc:d}))}; }
    get(){ return Promise.resolve(this._snap()); }
    onSnapshot(ok){ const f = () => ok(this._snap()); ecouteurs.add(f); setTimeout(f, 0); return () => ecouteurs.delete(f); }
  }
  let auto = 0;
  class CollRef extends Query {
    constructor(chemin){ super(chemin); this.id = chemin.split('/').pop(); }
    doc(id){ return new DocRef(this.chemin + '/' + (id || ('auto' + Date.now().toString(36) + (++auto)))); }
    add(d){ const r = this.doc(); ecrire(r.path, d, 'set'); return Promise.resolve(r); }
  }
  class DocRef {
    constructor(chemin){ this.path = chemin; this.id = chemin.split('/').pop(); }
    collection(c){ return new CollRef(this.path + '/' + c); }
    get(){ return Promise.resolve(snapDoc(this.path)); }
    set(d, o){ ecrire(this.path, d, o && o.merge ? 'merge' : 'set'); return Promise.resolve(); }
    update(d){ try{ ecrire(this.path, d, 'update'); return Promise.resolve(); }catch(e){ return Promise.reject(e); } }
    delete(){ store.delete(this.path); window.__ECRITURES.push({chemin:this.path, mode:'delete'}); notifier(); return Promise.resolve(); }
    onSnapshot(ok){ const f = () => ok(snapDoc(this.path)); ecouteurs.add(f); setTimeout(f, 0); return () => ecouteurs.delete(f); }
  }
  const firestore = {
    collection: c => new CollRef(c),
    collectionGroup: c => new Query(c),
    batch(){ const ops = []; return {set:(r,d,o) => ops.push(() => r.set(d,o)), update:(r,d) => ops.push(() => r.update(d)), delete:r => ops.push(() => r.delete()), commit:() => { ops.forEach(f => f()); return Promise.resolve(); }}; },
    runTransaction: async fn => fn({get: r => r.get(), set: (r,d,o) => r.set(d,o), update: (r,d) => r.update(d)}),
    enablePersistence: () => Promise.resolve()
  };
  const utilisateur = {uid:'', email:'', emailVerified:true, getIdToken: () => Promise.resolve('jeton-test')};
  const auth = {
    languageCode:'fr', currentUser:null,
    signInWithEmailAndPassword(email){ utilisateur.uid = window.__UID || 'pTbdNp5EiJe2jq80bgCi4Q01i4O2'; utilisateur.email = email; auth.currentUser = utilisateur; return Promise.resolve({user:utilisateur}); },
    createUserWithEmailAndPassword(){ return Promise.reject({code:'auth/operation-not-allowed'}); },
    signOut(){ auth.currentUser = null; return Promise.resolve(); },
    onAuthStateChanged(f){ setTimeout(() => f(auth.currentUser), 0); return () => {}; },
    sendPasswordResetEmail: () => Promise.resolve(),
    setPersistence: () => Promise.resolve()
  };
  const fsFn = () => firestore; fsFn.FieldValue = FieldValue; fsFn.Timestamp = Timestamp;
  const authFn = () => auth; authFn.Auth = {Persistence:{LOCAL:'local', SESSION:'session'}};
  window.firebase = {initializeApp: () => ({}), auth: authFn, firestore: fsFn, apps: []};
  window.__FAUX = {store, ecrire, Timestamp, lire: p => copie(store.get(p))};
})();
