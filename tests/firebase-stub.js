(function(){
  var DB={}; window.__DB=DB; var idc=0;
  function col(n){ return DB[n]||(DB[n]={}); }
  function mkSnap(arr){ return {docs:arr.map(function(x){return mkDoc(x.id,x.data);}),empty:!arr.length,size:arr.length,metadata:{fromCache:false},forEach:function(f){this.docs.forEach(f);}}; }
  function mkDoc(id,data){ return {id:id,exists:data!==undefined,data:function(){return JSON.parse(JSON.stringify(data||{}),function(k,v){ if(v&&typeof v==='object'&&v.__ts){ v.toDate=function(){return new Date(v.__ts);}; } return v; });},ref:{id:id}}; }
  function query(name,filters,order){
    var q={ orderBy:function(f,d){return query(name,filters,{f:f,d:d});}, limit:function(){return q;},
      where:function(f,op,v){return query(name,filters.concat([[f,v]]),order);},
      get:function(){ var arr=Object.keys(col(name)).map(function(id){return {id:id,data:col(name)[id]};});
        filters.forEach(function(fl){arr=arr.filter(function(x){return x.data[fl[0]]===fl[1];});});
        if(order) arr.sort(function(a,b){var A=a.data[order.f],B=b.data[order.f]; if(A==null) return 1; if(B==null) return -1; return (A<B?-1:A>B?1:0)*(order.d==='desc'?-1:1);});
        return Promise.resolve(mkSnap(arr)); } };
    return q; }
  function collection(name){
    var q=query(name,[],null);
    q.doc=function(id){ id=id||('id'+(++idc)); return { id:id,
      get:function(){ return Promise.resolve(mkDoc(id,col(name)[id])); },
      set:function(d,o){ col(name)[id]=(o&&o.merge)?Object.assign({},col(name)[id],d):JSON.parse(JSON.stringify(d)); return Promise.resolve(); },
      update:function(d){ col(name)[id]=Object.assign({},col(name)[id],JSON.parse(JSON.stringify(d))); return Promise.resolve(); },
      delete:function(){ delete col(name)[id]; return Promise.resolve(); }, _n:name }; };
    q.add=function(d){ var r=q.doc(); return r.set(d).then(function(){return r;}); };
    return q; }
  var user={uid:'u1',email:'tester@example.com'};
  var authObj={currentUser:user,onAuthStateChanged:function(cb){setTimeout(function(){cb(user);},50);},signOut:function(){return Promise.resolve();},signInWithEmailAndPassword:function(){return Promise.resolve();}};
  var fs={collection:collection,enablePersistence:function(){return Promise.resolve();},
    batch:function(){var ops=[];return {set:function(r,d){ops.push(['set',r,d]);},delete:function(r){ops.push(['del',r]);},update:function(r,d){ops.push(['upd',r,d]);},
      commit:function(){ops.forEach(function(o){ if(o[0]==='set') o[1].set(o[2]); else if(o[0]==='del') o[1].delete(); else o[1].update(o[2]); });return Promise.resolve();}};}};
  window.firebase={initializeApp:function(){},auth:function(){return authObj;},firestore:Object.assign(function(){return fs;},{FieldValue:{serverTimestamp:function(){return {__ts:Date.now()};},increment:function(n){return n;}}})};
  window.Chart=function(){return {destroy:function(){},update:function(){}};}; window.Chart.defaults={font:{},plugins:{legend:{labels:{}}}};
  window.XLSX={}; window.jspdf={jsPDF:function(){}}; window.__seed=function(n,id,d){col(n)[id]=d;};
})();
