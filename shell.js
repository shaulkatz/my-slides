// One private place for all the presentations: everything that is stored here is sealed (AES-256-GCM), and the keys are only in the links, after the #.
//   #KEY          the owner's link: all the decks, showing, simple editing, earlier versions
//   #id.KEY       a link to watch one deck
//   #connect.KEY  the owner's link once more, asking for the permission to save (a GitHub token for this repository only)
// Stored: home.bin (which decks, and their keys) · token.bin · d/<id>/ edit.bin (the changes and their history, only for the owner) · now.bin (the changes as shown) · deck-*.bin · app.bin · cover.bin · thumbs.bin · m-*.bin (pictures)
const $=i=>document.getElementById(i),el=(t,c,h)=>{const n=document.createElement(t);if(c)n.className=c;if(h!=null)n.innerHTML=h;return n};
const PIC={play:'M8 5v14l11-7z',pen:'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',link:'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',more:'M5 12h.01M12 12h.01M19 12h.01',clock:'M12 7v5l3 2M4 12a8 8 0 1 0 3-6L4 8M4 4v4h4',down:'M12 4v11M7 11l5 5 5-5M5 20h14',x:'M6 6l12 12M18 6 6 18'};
const ic=n=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${PIC[n]}"${n==='more'?' stroke-width="3.4"':''}/></svg>`;
const btn=(i,t,c,f)=>{const b=el('button',(c||'')+(t?'':' ic'),(i?ic(i):'')+(t?`<span>${t}</span>`:''));b.type='button';b.onclick=f;return b};
const toast=(t,ms=4200)=>{$('toast').textContent=t;$('toast').classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>$('toast').classList.remove('on'),ms)};
class Bad extends Error{constructor(k,n){super(k);this.k=k;this.n=n}}
const WHY={key:'הקישור לא שלם. כדאי להעתיק אותו שוב, עד הסוף, ולפתוח מחדש.',net:'אין חיבור לאתר כרגע. כדאי לבדוק את האינטרנט ולנסות שוב.',old:'הדפדפן הזה ישן מדי לדף הזה. כדאי לעדכן אותו, או לפתוח בדפדפן אחר.',auth:'ההרשאה לשמירה לא תקפה. צריך לחבר אותה מחדש.',busy:'השמירה לא הצליחה כי מישהו שמר באותו רגע. כדאי לנסות שוב.',gone:'המצגת הזו לא נמצאת באתר.'},why=e=>WHY[e&&e.k]||WHY.net;

// ---- sealing ----
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)),en64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};
const KEYS=new Map(),keyOf=k=>{if(!KEYS.has(k))KEYS.set(k,(async()=>{let r;try{r=un64(k)}catch(e){}if(!r||r.length!==32)throw new Bad('key');return crypto.subtle.importKey('raw',r,'AES-GCM',false,['encrypt','decrypt'])})());return KEYS.get(k)};
const flow=async(u,S)=>new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(S)).arrayBuffer());
const seal=async(k,x)=>{const iv=crypto.getRandomValues(new Uint8Array(12)),u=await flow(new TextEncoder().encode(typeof x==='string'?x:JSON.stringify(x)),new CompressionStream('gzip')),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await keyOf(k),u)),o=new Uint8Array(12+c.length);o.set(iv);o.set(c,12);return o};
const raw_=async(k,b)=>{try{return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.subarray(0,12)},await keyOf(k),b.subarray(12)))}catch(e){throw new Bad('key')}},plain=async u=>new TextDecoder().decode(await flow(u,new DecompressionStream('gzip'))),text_=async(k,b)=>plain(await raw_(k,b)),open_=async(k,b)=>JSON.parse(await text_(k,b));

// ---- where it lies ----
const HERE=/^(127\.0\.0\.1|localhost)$/.test(location.hostname),REPO=HERE?'me/site':location.hostname.split('.')[0]+'/'+location.pathname.split('/')[1],HUB=HERE?'/gh':'https://api.github.com',API=HUB+'/repos/'+REPO,RAW=(HERE?'/raw/':'https://raw.githubusercontent.com/')+REPO+'/main/';
let TOKEN='';
const bytes=async r=>{if(!r.ok)throw new Bad(r.status===404?'gone':r.status===401||r.status===403?'auth':'net');return new Uint8Array(await r.arrayBuffer())};
/* what the page itself began to fetch before this code was here */
const early=u=>{const p=window.EARLY&&EARLY[u];if(p)delete EARLY[u];return p};
/* nothing waits for ever: a call that got stuck ends, and the next way is tried */
const late=ms=>{const c=new AbortController();setTimeout(()=>c.abort(),ms);return c.signal},get=(u,o,ms=20000)=>(early(u)||fetch(u,{...o,signal:late(ms)})).then(bytes).catch(e=>{throw e instanceof Bad?e:new Bad('net')});
const gh=async(p,m,b)=>{const r=await fetch(API+p,{method:m||'GET',cache:'no-store',signal:late(60000),headers:{Authorization:'Bearer '+TOKEN,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},...(b?{body:JSON.stringify(b)}:{})}).catch(()=>{throw new Bad('net')});if(r.status===401||r.status===403||(r.status===404&&m))throw new Bad('auth',r.status);if(r.status===409||r.status===422)throw new Bad('busy');if(!r.ok)throw new Bad(r.status===404?'gone':'net');return r.json()};
/* one question instead of several; anything unexpected in it means: go the long way */
const ask_=async(query,variables)=>{const r=await fetch(HUB+'/graphql',{method:'POST',signal:late(60000),headers:{Authorization:'Bearer '+TOKEN},body:JSON.stringify({query,variables})}).catch(()=>{throw new Bad('net')});if(!r.ok)throw new Bad('long');const j=await r.json();if(j.errors)throw new Bad(j.errors.some(e=>e.type==='STALE_DATA')?'busy':'long');return j.data};
const blobOf=async u=>{const h=new TextEncoder().encode(`blob ${u.length}\0`),a=new Uint8Array(h.length+u.length);a.set(h);a.set(u,h.length);return[...new Uint8Array(await crypto.subtle.digest('SHA-1',a))].map(x=>x.toString(16).padStart(2,'0')).join('')};
const viaApi=(p,ref)=>get(`${API}/contents/${p}?ref=${ref||'main'}`,{cache:'no-store',headers:{Authorization:'Bearer '+TOKEN,Accept:'application/vnd.github.raw+json'}});
/* what never changes under its name is kept in the browser: a deck comes down once */
async function fixed(p){let C=null;try{C=await caches.open('decks');const h=await C.match(p);if(h)return new Uint8Array(await h.arrayBuffer())}catch(e){}
 const u=await get(p,{},180000).catch(e=>get(RAW+p,{},180000).catch(x=>{if(TOKEN)return viaApi(p);throw e}));try{if(C)await C.put(p,new Response(u))}catch(e){}return u}
/* what changes: the owner reads it from the source, a moment after it was saved; everyone else takes the newer of the two copies */
async function moving(p,k){if(TOKEN)try{return await open_(k,await viaApi(p))}catch(e){if(e.k==='key')throw e}
 const L=[get(p,{cache:'no-cache'}).then(b=>open_(k,b)),get(RAW+p,{cache:'no-cache'}).then(b=>open_(k,b))],one=await Promise.any(L).catch(e=>{throw (e.errors||[]).find(x=>x.k==='key')||(e.errors||[])[0]||new Bad('net')});
 const R=await Promise.race([Promise.allSettled(L),new Promise(r=>setTimeout(()=>r([]),1800))]);return R.reduce((a,x)=>x.status==='fulfilled'&&(x.value.rev||0)>(a.rev||0)?x.value:a,one)}
/* several files in one step, or none of them. make(at, blob) gets the state it stands on and which copy of the file at path is in it, and is asked again when someone was faster */
async function commit(make,path){const [owner,name]=REPO.split('/');let short=true;for(let n=0;;n++){let at,blob=null;if(short)try{const q=(await ask_('query($o:String!,$n:String!,$x:String!){repository(owner:$o,name:$n){ref(qualifiedName:"refs/heads/main"){target{oid}} object(expression:$x){oid}}}',{o:owner,n:name,x:'main:'+(path||'home.bin')})).repository;at=q.ref.target.oid;blob=q.object&&q.object.oid}catch(e){if(e.k==='net')throw e;short=false}
  if(!at)at=(await gh('/git/ref/heads/main')).object.sha;const {files,out}=await make(at,blob);if(!files)return out;
  if(short)try{await ask_('mutation($i:CreateCommitOnBranchInput!){createCommitOnBranch(input:$i){commit{oid}}}',{i:{branch:{repositoryNameWithOwner:REPO,branchName:'main'},message:{headline:'update'},expectedHeadOid:at,fileChanges:{additions:Object.entries(files).map(([path,u])=>({path,contents:en64(u)}))}}});return out}catch(e){if(e.k==='net')throw e;if(e.k==='long')short=false;if(n>5)throw new Bad('busy');continue}
  const [head,...blobs]=await Promise.all([gh('/git/commits/'+at),...Object.values(files).map(u=>gh('/git/blobs','POST',{content:en64(u),encoding:'base64'}))]);
  const tree=await gh('/git/trees','POST',{base_tree:head.tree.sha,tree:Object.keys(files).map((path,i)=>({path,mode:'100644',type:'blob',sha:blobs[i].sha}))}),c=await gh('/git/commits','POST',{message:'update',tree:tree.sha,parents:[at]});
  try{await gh('/git/refs/heads/main','PATCH',{sha:c.sha,force:false});return out}catch(e){if(e.k!=='busy'||n>3)throw e;await new Promise(r=>setTimeout(r,300+500*n))}}}

// ---- the same blend as in editor/ask.js. a: what both began with · b: what the other one did · c: what is done here, and wins ----
const same=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b),plainObj=x=>x&&typeof x==='object'&&!Array.isArray(x),byIds=x=>Array.isArray(x)&&x.every(y=>y&&y.id);
function blend(a,b,c){if(same(a,b))return c;if(same(a,c))return b;
 if(byIds(b)&&byIds(c)){const A=new Map((a||[]).map(x=>[x.id,x])),B=new Map(b.map(x=>[x.id,x])),C=new Map(c.map(x=>[x.id,x])),keep=L=>L.map(x=>x.id).filter(i=>A.has(i)&&B.has(i)&&C.has(i)),moved=!same(keep(a||[]),keep(b)),first=moved?b:c,second=moved?c:b,ids=first.map(x=>x.id);
  second.forEach((x,n)=>{if(ids.includes(x.id))return;let p=n-1;while(p>=0&&!ids.includes(second[p].id))p--;ids.splice(p<0?0:ids.indexOf(second[p].id)+1,0,x.id)});
  return ids.filter(i=>!(A.has(i)&&!B.has(i)&&same(A.get(i),C.get(i)))&&!(A.has(i)&&!C.has(i))).map(i=>!B.has(i)?C.get(i):!C.has(i)?B.get(i):blend(A.get(i),B.get(i),C.get(i)))}
 if(plainObj(b)&&plainObj(c)){const o={};for(const q of new Set([...Object.keys(c),...Object.keys(b)])){const x=blend((a||{})[q],b[q],c[q]);if(x!==undefined)o[q]=x}return o}
 return c}

// ---- pictures inside the changes lie beside them, once, however many versions hold them ----
const HELD=new Map(),DATA=/data:[\w.+-]+\/[\w.+-]+(?:;[\w=.-]+)*;base64,[A-Za-z0-9+/=]{1500,}/g,MARK=/§m-([0-9a-f]{16})§/g;
const hash=async t=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))].slice(0,8).map(x=>x.toString(16).padStart(2,'0')).join('');
async function lighten(S,id){const t=JSON.stringify(S),new_={},seen=new Map();for(const [m] of t.matchAll(DATA))if(!seen.has(m)){const h=await hash(m);seen.set(m,h);if(!HELD.has(id+h)){HELD.set(id+h,m);new_[h]=m}}return{S:JSON.parse(t.replace(DATA,m=>`§m-${seen.get(m)}§`)),new_}}
async function fill(S,d){const t=JSON.stringify(S),H=new Set([...t.matchAll(MARK)].map(m=>m[1]));if(!H.size)return S;await Promise.all([...H].map(async h=>{if(!HELD.has(d.id+h))HELD.set(d.id+h,await text_(d.k,await fixed(`d/${d.id}/m-${h}.bin`)))}));return JSON.parse(t.replace(MARK,(m,h)=>HELD.get(d.id+h)))}

// ---- what was changed and not saved yet waits in this browser, sealed as well ----
const store=(m,f)=>Promise.race([new Promise((ok,no)=>setTimeout(()=>no(Error('drafts')),4000)),new Promise((ok,no)=>{const q=indexedDB.open('drafts',1);q.onupgradeneeded=()=>q.result.createObjectStore('d');q.onerror=()=>no(q.error);q.onsuccess=()=>{const t=q.result.transaction('d',m),r=f(t.objectStore('d'));t.oncomplete=()=>{q.result.close();ok(r&&r.result)};t.onerror=t.onabort=()=>{q.result.close();no(t.error)}}})]);
const draft={get:async d=>{try{const b=await store('readonly',s=>s.get(d.id));return b?await open_(d.e,b):null}catch(e){return null}},put:async(d,x)=>{const b=await seal(d.e,x);return store('readwrite',s=>s.put(b,d.id))},del:d=>store('readwrite',s=>s.delete(d.id)).catch(()=>{}),has:async()=>{try{return new Set(await store('readonly',s=>s.getAllKeys()))}catch(e){return new Set()}}};

// ---- a deck on the whole page: the same page shows and edits ----
let OPEN=null;
const inScript=s=>s.replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
/* the text of a deck, and every picture of it once: [length of the text][the text][the pictures]. What is shown points at the pictures; a file that is taken away holds them */
const PACKS=new Map();
async function pack(d,base){const id=d.id+base;if(!PACKS.has(id)){for(const k of [...PACKS.keys()].slice(0,-1))PACKS.delete(k);const p=(async()=>{let u;try{u=await raw_(d.k,await fixed(`d/${d.id}/${base.replace('deck-','pack-')}`))}catch(e){if(e.k!=='gone')throw e;const o=await open_(d.k,await fixed(`d/${d.id}/${base}`));return{...o,pics:[]}}
  const n=new DataView(u.buffer,u.byteOffset).getUint32(0,true),o=JSON.parse(await plain(u.subarray(4,4+n)));let at=4+n;o.pics=o.pics.map(([type,len])=>{const b=new Blob([u.subarray(at,at+len)],{type});at+=len;return{b,u:URL.createObjectURL(b)}});return o})();PACKS.set(id,p);p.catch(()=>PACKS.delete(id))}return PACKS.get(id)}
const asData=b=>new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>ok(f.result);f.onerror=no;f.readAsDataURL(b)});
async function whole(d,base,inside){const o=await pack(d,base),P=inside?await Promise.all(o.pics.map(p=>asData(p.b))):o.pics.map(p=>p.u);return{faces:o.faces,html:o.html.replace(/§p(\d+)§/g,(m,i)=>P[i])}}
const code=d=>{if(!d.app){d.app=get(`d/${d.id}/app.bin`,{cache:'no-cache'}).then(b=>text_(d.k,b));d.app.catch(()=>{d.app=null})}return d.app},small=d=>{if(!d.small)d.small=get(`d/${d.id}/thumbs.bin`,{cache:'no-cache'}).then(b=>open_(d.k,b)).catch(()=>{d.small=null;return null});return d.small};
/* what will be needed is already on its way while the first page is looked at */
const warm=(d,all)=>{pack(d,d.st.base).catch(()=>{});code(d).catch(()=>{});if(all)small(d)};
async function page(d,st,S,mode){const [app,deck,s]=await Promise.all([code(d),whole(d,st.base,!mode),fill(S,d)]);
 return new Blob([app.replace('/*SHOW*/null',()=>inScript(JSON.stringify({html:deck.html,S:s,name:st.name,faces:deck.faces,...(mode?{mode}:{})}))).replace(/<title>.*?<\/title>/,()=>{const t=el('title');t.textContent=st.name;return t.outerHTML})],{type:'text/html;charset=utf-8'})}
/* closing in steps: hidden at once, emptied, and only then taken out. Edge 159 fell when a page that was still drawing was torn out */
function shut(){if(!OPEN)return;const {f,u}=OPEN;OPEN=null;$('main').hidden=false;f.className='stage gone';let end=()=>{end=()=>{};URL.revokeObjectURL(u);setTimeout(()=>f.remove(),300)};
 requestAnimationFrame(()=>setTimeout(()=>{f.onload=()=>end();try{f.contentWindow.location.replace('about:blank')}catch(e){end()}setTimeout(()=>end(),1500)},60))}
async function stage(d,st,S,mode,ways){shut();const u=URL.createObjectURL(await page(d,st,S,mode)),f=el('iframe','stage wait');f.title=st.name;f.allow='fullscreen; autoplay';f.src=u;OPEN={f,u,d,mode};window.SITE={font:new URL('rubik.woff2',location.href).href,close:()=>history.back(),...ways};document.body.append(f);
 const it=OPEN,end=Date.now()+25000;await new Promise(r=>{const look=()=>{if(OPEN!==it)return r();const b=f.contentDocument&&f.contentDocument.body;if((b&&b.classList.contains('ready'))||Date.now()>end){f.className='stage';$('main').hidden=true;f.contentWindow.focus();return r()}setTimeout(look,30)};look()})}
/* the way back of the browser or the phone closes what is open */
const enter=()=>history.pushState({in:1},'');addEventListener('popstate',()=>{if($('dlg').open)$('dlg').close();if(OPEN){const m=OPEN.mode;if(OPEN.leave)OPEN.leave();shut();if(m==='edit')home().catch(()=>{})}});
const busy=async(b,f)=>{const s=b.querySelector('span')||b,t=s.innerHTML;b.disabled=true;if(s!==b)s.textContent='רגע…';try{await f()}catch(e){console.error(e);toast(why(e))}finally{b.disabled=false;s.innerHTML=t}};

async function show(d,st,S){await stage(d,st,S||st.S,'show',{});enter()}
async function download(d,st){const u=URL.createObjectURL(await page(d,st,st.S)),a=el('a');a.href=u;a.download=st.name.replace(/[\\/:*?"<>|]+/g,' ').trim()+'.html';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}

const read=async(d,ref)=>{const b=await viaApi(`d/${d.id}/edit.bin`,ref),st=await open_(d.e,b);d.now=st;d.blob=await blobOf(b);return st};
/* saves the changes over whatever is there now: what another device saved meanwhile stays, unless the same thing was changed here */
async function save(d,from,S,what){if(!TOKEN)throw new Bad('auth');const {S:L,new_}=await lighten(S,d.id),pics={};for(const h in new_)pics[`d/${d.id}/m-${h}.bin`]=await seal(d.k,new_[h]);
 let mine;try{const r=await commit(async(at,blob)=>{const now=blob&&blob===d.blob?d.now:await read(d,at),both=now.rev!==from.rev,T=both?blend(from.S,now.S,L):L;if(same(T,now.S))return{out:{st:now,both}};
  const t=Date.now(),st={...now,rev:now.rev+1,S:T,log:[{t,what,base:now.base,S:T},...now.log].slice(0,80)};
  return{files:{...pics,[`d/${d.id}/edit.bin`]:mine=await seal(d.e,st),[`d/${d.id}/now.bin`]:await seal(d.k,{rev:st.rev,base:st.base,name:st.name,S:T})},out:{st,both}}},`d/${d.id}/edit.bin`);d.now=r.st;d.blob=mine?await blobOf(mine):d.blob;return r}catch(e){for(const h in new_)HELD.delete(d.id+h);throw e}}
async function edit(d){warm(d,1);const [st0,w,T]=await Promise.all([Date.now()-(d.at||0)<9e4?d.st:load(d),draft.get(d),small(d)]);let st=st0;let S=st.S,from=st;if(w){S=w.S;from={rev:w.rev,S:w.from}}
 let waiting=Promise.resolve(),timer=0,last=null;
 const flush=()=>{clearTimeout(timer);if(!last)return waiting;const x=last;last=null;return waiting=waiting.then(async()=>{const {S:L}=await hold(x);await draft.put(d,{rev:from.rev,from:from.S,S:L});SITE.kept=true}).catch(()=>{SITE.kept=false})};
 /* a picture of a draft lies in the draft itself until it is saved */
 const hold=async s=>({S:JSON.parse(s)});
 await stage(d,st,S,'edit',{thumbs:T,had:!!w,saved:from===st?null:await fill(from.S,d),connected:!!TOKEN,
  changed:s=>{last=s;clearTimeout(timer);timer=setTimeout(flush,500)},clean:async()=>{last=null;clearTimeout(timer);await waiting;await draft.del(d)},
  cover:async pic=>{const f=await seal(d.k,{pic});await commit(async()=>({files:{[`d/${d.id}/cover.bin`]:f}}));d.pic=pic},
  save:async(S,what)=>{const base=st.base,r=await save(d,from,S,what);st=r.st;from=st;d.st=st;d.at=Date.now();last=null;clearTimeout(timer);await waiting;await draft.del(d);return{S:await fill(st.S,d),both:r.both,other:st.base!==base}},
  why,again:async()=>{shut();d.at=0;await edit(d)}});OPEN.leave=flush;if(!history.state||!history.state.in)enter()}

// ---- the pages ----
const dlg=(title,...kids)=>{const D=$('dlg'),h=el('div','head'),t=el('h2');t.textContent=title;h.append(t,btn('x','','q',()=>D.close()));h.lastChild.setAttribute('aria-label','סגירה');D.replaceChildren(h,...kids);if(!D.open)D.showModal();return D};$('dlg').addEventListener('click',e=>{if(e.target===$('dlg'))$('dlg').close()});
const day=t=>{const a=new Date(t),z=new Date(),n=Math.round((new Date(z.getFullYear(),z.getMonth(),z.getDate())-new Date(a.getFullYear(),a.getMonth(),a.getDate()))/864e5);return n<1?'היום':n===1?'אתמול':'ב-'+a.getDate()+'.'+(a.getMonth()+1)+(a.getFullYear()!==z.getFullYear()?'.'+a.getFullYear():'')},hour=t=>new Date(t).toLocaleTimeString('he-IL',{hour:'2-digit',minute:'2-digit'});
const p_=(c,t)=>{const p=el('p',c);p.textContent=t;return p},count=n=>n===1?'שקופית אחת':n+' שקופיות',about=st=>`${count(st.S&&st.S.sl?st.S.sl.length:st.n)}, עודכנה ${day(st.log[0].t)}`;
let DECKS=[],HOME='';const load=async d=>{const t=Date.now();if(TOKEN)try{d.st=await read(d);d.at=t;return d.st}catch(e){if(e.k==='key')throw e}d.st=await moving(`d/${d.id}/edit.bin`,d.e);d.at=t;return d.st};
function share(d){const u=location.origin+location.pathname+`#${d.id}.${d.k}`,a=el('div','act'),l=el('div','url');l.textContent=u;a.append(btn('link','העתקת הקישור','go',async()=>{try{await navigator.clipboard.writeText(u);toast('הקישור הועתק')}catch(e){getSelection().selectAllChildren(l);toast('לא הצלחתי להעתיק. הקישור מסומן, ואפשר להעתיק אותו ידנית.')}}));
 if(navigator.share)a.append(btn('','שליחה באפליקציה','',()=>navigator.share({title:d.st.name,url:u}).catch(()=>{})));const w=btn('down','הורדה כקובץ','',()=>busy(w,()=>download(d,d.st)));a.append(w);dlg('שליחת המצגת',p_('dim','מי שמקבל את הקישור הזה יכול לצפות בלבד. אי אפשר לערוך דרכו או לראות את שאר המצגות.'),l,a)}
function versions(d){const st=d.st;dlg('גרסאות קודמות',p_('dim','כל שמירה נשארת כאן, ותמיד אפשר לחזור אליה.'),...st.log.map((x,i)=>{const r=el('div','ver'),a=el('div'),h=el('h3'),s=el('span','dim');h.textContent=`${day(x.t).replace(/^ב-/,'')}, ${hour(x.t)}`;s.textContent=x.what;a.append(h,s);const v=btn('play','','q',()=>busy(v,async()=>{$('dlg').close();await show(d,{...st,base:x.base},x.S)}));v.setAttribute('aria-label','לראות את הגרסה הזו');
  const b=i?btn('','חזרה','',()=>busy(b,async()=>{if((await draft.has()).has(d.id))return ask(d);if(!TOKEN)throw new Bad('auth');d.st=await commit(async at=>{const now=await read(d,at),t=Date.now(),n={...now,rev:now.rev+1,base:x.base,S:x.S,log:[{t,what:`חזרה לגרסה מ-${new Date(x.t).getDate()}.${new Date(x.t).getMonth()+1}, ${hour(x.t)}`,base:x.base,S:x.S},...now.log].slice(0,80)};return{files:{[`d/${d.id}/edit.bin`]:await seal(d.e,n),[`d/${d.id}/now.bin`]:await seal(d.k,{rev:n.rev,base:n.base,name:n.name,S:n.S})},out:n}});draw();versions(d);toast('המצגת חזרה לגרסה הזו')})):p_('dim','מוצגת עכשיו');r.append(a,v,b);return r}));
 const ask=d=>dlg('יש שינויים שלא נשמרו',p_('','בדפדפן הזה יש שינויים שעוד לא נשמרו באתר. כדאי לפתוח את העריכה ולשמור אותם או לבטל אותם, ורק אז לחזור לגרסה קודמת.'),(()=>{const a=el('div','act');const b=btn('pen','לעריכה','go',()=>busy(b,async()=>{await edit(d);$('dlg').close()}));a.append(b);return a})())}
function menu(d){const m=el('div','menu'),g=(i,t,f)=>{const b=btn(i,t,'',()=>busy(b,f));m.append(b)};g('play','הצגה',async()=>{await show(d,d.st);$('dlg').close()});g('pen','עריכה',async()=>{await edit(d);$('dlg').close()});g('link','שליחה',async()=>share(d));g('clock','גרסאות קודמות',async()=>versions(d));g('down','הורדה כקובץ',()=>download(d,d.st));dlg(d.st.name,m)}
async function draw(){const P=el('div','pg'),h=el('h1');h.textContent='המצגות שלי';P.append(h);const L=DECKS.filter(d=>d.st).sort((a,b)=>b.st.log[0].t-a.st.log[0].t),W=await draft.has();if(!L.length)P.append(p_('dim','עוד אין כאן מצגות.'));
 const shot=d=>{const b=el('button','shot'),i=el('img');i.alt='';if(d.pic)i.src=d.pic;b.append(i);b.setAttribute('aria-label','הצגה: '+d.st.name);b.onclick=()=>busy(b,()=>show(d,d.st));return b},left=d=>W.has(d.id);
 L.forEach((d,n)=>{const more=btn('more','','q',()=>menu(d));more.setAttribute('aria-label','עוד פעולות: '+d.st.name);
  if(!n){const s=el('section','last'),r=el('div'),t=el('h2'),a=el('div','act');t.textContent=d.st.name;const b=btn('play','הצגה','go',()=>busy(b,()=>show(d,d.st))),e=btn('pen','עריכה','',()=>busy(e,()=>edit(d)));a.append(b,e,btn('link','שליחה','',()=>share(d)));const q=el('div','r');q.append(t,more);r.append(q,p_('dim',about(d.st)),...(left(d)?[p_('left','יש שינויים שעוד לא נשמרו באתר')]:[]),a);s.append(shot(d),r);P.append(s);return}
  let u=P.querySelector('.all');if(!u){u=el('ul','all');P.append(u)}const l=el('li'),r=el('div','r'),x=el('div'),t=el('h3'),s=el('small',left(d)?'left':'');t.textContent=d.st.name;s.textContent=left(d)?'יש שינויים שלא נשמרו':about(d.st);x.append(t,s);r.append(x,more);l.append(shot(d),r);u.append(l)});$('main').replaceChildren(P)}
async function home(){await Promise.all(DECKS.map(async d=>{await Promise.all([load(d).catch(e=>{if(!d.st)console.error(e)}),d.pic||get(`d/${d.id}/cover.bin`,{cache:'no-cache'}).then(b=>open_(d.k,b)).then(c=>d.pic=c.pic).catch(()=>{})])}));if(DECKS.length&&!DECKS.some(d=>d.st))throw new Bad('net');await draw();const f=DECKS.filter(d=>d.st).sort((a,b)=>b.st.log[0].t-a.st.log[0].t)[0];if(f)warm(f,1)}
async function start(){if(!window.CompressionStream||!window.crypto||!crypto.subtle||!window.HTMLDialogElement)throw new Bad('old');const h=location.hash.slice(1),[a,b]=h.includes('.')?h.split('.'):['',h];
 if(a&&a!=='connect'){const d={id:a,k:b};if(!/^[\w-]{4,40}$/.test(a))throw new Bad('key');await keyOf(b);const [st,c]=await Promise.all([moving(`d/${a}/now.bin`,b),get(`d/${a}/cover.bin`,{cache:'no-cache'}).then(x=>open_(b,x)).catch(()=>({}))]);document.title=st.name;const V=el('div','view'),t=el('h2'),s=el('button','shot'),i=el('img'),g=btn('play','לצפייה במצגת','go',()=>busy(g,()=>show(d,st)));t.textContent=st.name;i.alt='';if(c.pic)i.src=c.pic;s.append(i);s.setAttribute('aria-label','לצפייה במצגת');s.onclick=()=>g.click();V.append(s,t,g);$('main').replaceChildren(V);d.st=st;warm(d);return}
 HOME=b;await keyOf(b);const [H,T]=await Promise.all([get('home.bin',{cache:'no-cache'}).then(x=>open_(b,x)),get('token.bin',{cache:'no-cache'}).catch(()=>get(RAW+'token.bin',{cache:'no-cache'})).then(x=>open_(b,x)).catch(()=>null)]);document.title='המצגות שלי';DECKS=H.decks.map(d=>({...d}));TOKEN=T?T.t:'';if(a)return connect();await home()}
/* the owner of the repository gives the permission to save once; it is tried by storing it, sealed, in the repository itself */
function connect(){const P=el('div','pg'),h=el('h1'),f=el('form'),l=el('label'),i=el('input'),b=btn('','חיבור','go');h.textContent='חיבור השמירה באתר';l.textContent='מפתח הגישה מ-GitHub';i.type='password';i.autocomplete='off';i.required=true;l.append(i);b.type='submit';b.style.marginTop='16px';f.append(l,b);
 f.onsubmit=e=>{e.preventDefault();busy(b,async()=>{const was=TOKEN;TOKEN=i.value.replace(/[^\w]/g,'');say.hidden=true;try{await commit(async()=>({files:{'token.bin':await seal(HOME,{t:TOKEN})},out:1}))}catch(x){TOKEN=was;say.textContent=x.n===401?'GitHub לא מכיר את המפתח הזה. כנראה הוא לא הועתק עד הסוף, או שהועתק משהו אחר. צריך להעתיק את הטקסט שמתחיל ב-github_pat.':x.k==='auth'||x.k==='gone'?'המפתח נכון, אבל אין לו הרשאה לשמור באתר הזה. בהגדרות המפתח צריך לבחור את my-slides תחת Repository access, ולתת ל-Contents הרשאת Read and write.':why(x);say.hidden=false;return}i.value='';history.replaceState(null,'',location.pathname+'#'+HOME);h.textContent='השמירה מחוברת';say.className='';say.textContent='מעכשיו כל שמירה בעריכה נשמרת באתר עצמו.';say.hidden=false;f.replaceWith(btn('','למצגות שלי','go',()=>home()));P.querySelector('.dim').remove();P.lastChild.style.marginTop='20px'})};const say=p_('bad','');say.hidden=true;say.setAttribute('role','alert');P.append(h,p_('dim','פעם אחת בלבד. המפתח נשמר באתר כשהוא מוצפן.'),say,f);$('main').replaceChildren(P);P.querySelector('p').style.marginTop='10px'}
addEventListener('hashchange',()=>location.reload());start().catch(e=>{console.error(e);const s=el('p');s.id='say';s.setAttribute('role','alert');s.textContent=why(e);$('main').replaceChildren(s)});
