import qrcode from 'qrcode-generator'
import {workflowMatches,calendarFile} from './automation.js'
import {advancedTools,oldToolNames} from './mcp-pro.js'
import {defaults,normalizePreferences,filterChats} from './preferences.js'
const $=id=>document.getElementById(id)
let session={};try{session=JSON.parse(sessionStorage.getItem('inbox_auth')||'{}')}catch{}
let accountId=sessionStorage.getItem('inbox_account')||'primary',profileId='default',accountList=[],profileList=[],visibleMessages=[],avatarUrl='',currentMedia=null,lastAlertId=0,polling=false;let mode='signin',offset=0,rows=[],selected='',before=0,timer,qrExpiry=0,isSearch=false
let bookmarks=[],access={mode:'selected',chats:[],tools:['list_chats','read_messages','search_messages']},accessDraft=new Set(),aiEnabled=false,mediaUrl='',viewingBookmarks=false,accountEmail='';let prefs=defaults(),view='all',connected=false,hasMore=true,loading=false,saving=false,editId='',draftChats=new Set(),toastTimer,messageGeneration=0
const save=s=>{session=s;sessionStorage.setItem('inbox_auth',JSON.stringify(s))}
const show=(id,on=true)=>$(id).hidden=!on
const err=(id,x)=>{$(id).textContent=x||'';show(id,!!x)}
async function request(path,body,token=session.access_token){let r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json',...(path==='/api'?{'X-Inbox-Account':accountId,'X-Inbox-Profile':profileId}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});let d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'Request failed'),{status:r.status});return d}
async function api(task,args={}){try{return await request('/api',{task,args})}catch(x){if(x.status!==401||!session.refresh_token)throw x;const d=await request('/auth',{task:'refresh',refresh_token:session.refresh_token},null);save(d);return request('/api',{task,args})}}
async function run(id,fn){err(id,'');try{await fn()}catch(x){err(id,x.message||'Request failed')}}
function setMode(m){mode=m;$('authTitle').textContent=m==='signup'?'Create your inbox':'Welcome back';$('authSubmit').textContent=m==='signup'?'Create account':'Sign in';$('pw').autocomplete=m==='signup'?'new-password':'current-password';$('loginTab').classList.toggle('active',m==='signin');$('signupTab').classList.toggle('active',m==='signup')}
$('loginTab').onclick=()=>setMode('signin');$('signupTab').onclick=()=>setMode('signup')
$('authForm').onsubmit=e=>{e.preventDefault();$('authSubmit').disabled=true;run('authError',async()=>{const d=await request('/auth',{task:mode,email:$('email').value,password:$('pw').value},null);$('pw').value='';if(d.confirmationRequired){err('authError','Check your email to confirm your account, then return here and sign in.');return}save(d);await dashboard()}).finally(()=>$('authSubmit').disabled=false)}
async function dashboard(){let d;try{d=await api('status')}catch(x){if(x.status!==403||accountId==='primary')throw x;accountId='primary';sessionStorage.removeItem('inbox_account');d=await api('status')}accountList=d.accounts||[{id:'primary',name:'Main Telegram'}];options($('accountPicker'),accountList.map(a=>[a.id,a.name]),accountId);$('addAccount').disabled=accountList.length>=3;prefs=normalizePreferences(await api('get_preferences'));view=prefs.defaultView;connected=d.connected;show('adminBtn',d.admin===true);accountEmail=d.email;aiEnabled=d.aiEnabled===true;bookmarks=await api('get_bookmarks');applyPreferences();$('contextAIState').textContent=aiEnabled?'AI ready on demand':'AI activation pending';$('aiStatus').textContent=aiEnabled?'On demand · recent messages':'Disabled pending free-plan confirmation';show('landing',false);show('app');show('signout');setWorkspaceMode('personal');$('me').textContent=(prefs.name?prefs.name+' · ':'')+d.email;$('statusTag').textContent=d.connected?'Telegram connected':'Signed in';show('connect',!d.connected);show('consent',d.connected&&location.pathname==='/authorize');show('inbox',d.connected&&location.pathname!=='/authorize');show('mcpInfo',d.connected&&location.pathname!=='/authorize');show('settingsBtn',location.pathname!=='/authorize');show('activityBtn',location.pathname!=='/authorize');show('disconnect',d.connected);$('connectionStatus').textContent=d.connected?'Connected to your Telegram account.':'No Telegram account connected.';if(location.pathname==='/authorize'){show('personalModeBtn',false);show('botStudioBtn',false)}if(d.connected&&location.pathname==='/authorize')await run('consentError',async()=>{access=await api('get_access');scopeText()});if(location.pathname==='/bot-authorize'){show('connect',false);show('inbox',false);show('consent',false);show('mcpInfo',false);openBotStudio();return}if(d.connected&&location.pathname!=='/authorize'){await run('inboxError',()=>loadChats(true));if(prefs.defaultView==='all'&&$('inboxError').hidden)showOverview()}restorePageFromURL()}
function qrResult(a){clearInterval(timer);if(a.connected){show('qrArea',false);show('twofa',false);return dashboard()}show('tgForm',false);show('twofa',a.next==='password');show('qrArea',!!a.qr);if(!a.qr)return;const qr=qrcode(0,'M');qr.addData(a.qr);qr.make();const canvas=document.createElement('canvas'),n=qr.getModuleCount(),ctx=canvas.getContext('2d');canvas.width=canvas.height=6*(n+8);ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#173048';for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(qr.isDark(i,j))ctx.fillRect((j+4)*6,(i+4)*6,6,6);$('qr').replaceChildren(canvas);qrExpiry=a.expires;const tick=()=>{const left=qrExpiry-Math.floor(Date.now()/1000);$('countdown').textContent=left>0?'QR expires in '+left+' seconds':'QR expired. Confirm to check approval or generate another.';if(left<=0)canvas.remove()};timer=setInterval(tick,1000);tick()}
$('tgForm').onsubmit=e=>{e.preventDefault();run('connectError',async()=>{const a=await api('qr',{apiId:$('apiId').value,apiHash:$('apiHash').value});$('apiHash').value='';await qrResult(a)})}
$('confirmQr').onclick=()=>{$('confirmQr').disabled=true;run('connectError',async()=>await qrResult(await api('confirmQr'))).finally(()=>$('confirmQr').disabled=false)}
$('twofa').onsubmit=e=>{e.preventDefault();run('connectError',async()=>{const a=await api('password',{password:$('twoPw').value});$('twoPw').value='';await qrResult(a)})}
$('authorize').onclick=()=>run('consentError',async()=>{const d=await api('authorize',Object.fromEntries(new URLSearchParams(location.search)));location.assign(d.url)})
$('signout').onclick=async()=>{try{await request('/auth',{task:'logout',access_token:session.access_token})}catch{}save({});sessionStorage.removeItem('inbox_account');location.assign('/')}
$('mcpInfo').onclick=()=>{$('endpoint').value=location.origin+'/mcp';show('mcpPanel',$('mcpPanel').hidden)}
$('copy').onclick=()=>navigator.clipboard.writeText($('endpoint').value).then(()=>$('copy').textContent='Copied')
$('disconnect').onclick=()=>{if(confirm('Delete the stored Telegram session and revoke this website’s MCP access? Also terminate this device in Telegram Settings → Devices.'))run('settingsError',async()=>{await api('disconnect');location.reload()})}
const media=matchMedia('(prefers-color-scheme: dark)')
const viewLabels={all:'All chats',favorites:'Favorites',unread:'Unread',private:'Private chats',group:'Groups',channel:'Channels'}
function toast(msg){clearTimeout(toastTimer);$('toast').textContent=msg;show('toast');toastTimer=setTimeout(()=>show('toast',false),2800)}
function theme(){document.documentElement.dataset.accent=prefs.accent;document.documentElement.dataset.theme=prefs.theme==='system'?(media.matches?'dark':'light'):prefs.theme;document.documentElement.dataset.midnight=String(prefs.midnight);document.body.classList.toggle('compact',prefs.density==='compact')}
media.addEventListener('change',theme)
theme()
function options(el,items,value){el.replaceChildren();for(const [id,name] of items){const option=document.createElement('option');option.value=id;option.textContent=name;el.append(option)}el.value=value}
function applyPreferences(){theme();localize();$('me').textContent=(prefs.name?prefs.name+' · ':'')+accountEmail;options($('collections'),[['','Choose a collection'],...prefs.collections.map(c=>[c.id,c.name])],prefs.collections.some(c=>c.id===view)?view:'');options($('defaultView'),[...Object.entries(viewLabels),...prefs.collections.map(c=>[c.id,c.name])],prefs.defaultView);renderChats();updateOverview()}
async function persist(next){if(saving)throw Error('Please wait for the current save.');saving=true;try{prefs=normalizePreferences(await api('save_preferences',{preferences:next}));applyPreferences()}finally{saving=false}}
function setView(next){view=next||'all';applyPreferences()}
$('views').querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view))
$('collections').onchange=()=>setView($('collections').value)
$('settingsBtn').onclick=()=>{setSettingsPane('profile');err('settingsError','');$('profileName').value=prefs.name;$('savedAIInstructions').value=prefs.aiInstructions;$('accent').value=prefs.accent;$('alerts').checked=prefs.alerts;$('locale').value=prefs.language;$('keyword').value=prefs.keyword;$('theme').value=prefs.theme;$('midnight').checked=prefs.midnight;$('enableMessageActions').checked=prefs.actionsEnabled;$('density').value=prefs.density;$('pageSize').value=prefs.pageSize;$('defaultView').value=prefs.defaultView;openPage('settings')}
$('settingsClose').onclick=()=>closePage('settings')
$('settingsForm').onsubmit=e=>{e.preventDefault();$('saveSettings').disabled=true;run('settingsError',async()=>{await persist({...prefs,aiInstructions:$('savedAIInstructions').value,accent:$('accent').value,alerts:$('alerts').checked,name:$('profileName').value,language:$('locale').value,keyword:$('keyword').value,theme:$('theme').value,midnight:$('midnight').checked,actionsEnabled:$('enableMessageActions').checked,density:$('density').value,pageSize:Number($('pageSize').value),defaultView:$('defaultView').value});closePage('settings');toast('Settings saved')}).finally(()=>$('saveSettings').disabled=false)}
function renderChats(){updateActionUI();
 const filtered=filterChats(rows,prefs,view,$('chatFilter').value)
 $('views').querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);b.setAttribute('aria-pressed',String(b.dataset.view===view))})
 show('editCollection',prefs.collections.some(c=>c.id===view))
 $('chatCount').textContent=filtered.length+' shown · '+rows.length+' loaded'
 $('chats').replaceChildren()
 if(!filtered.length){const el=document.createElement('div');el.className='empty-list';el.textContent='No matching chats'+(hasMore?' — load more to continue.':'.');$('chats').append(el)}
 for(const c of filtered){
 const line=document.createElement('div');line.className='chatline';const b=document.createElement('button');b.type='button';b.className='chat'+(selected===c.chat_id?' active':'');const av=document.createElement('span');av.className='avatar';av.textContent=(c.title||'?').slice(0,1);const tx=document.createElement('span');tx.className='chatname';tx.textContent=c.title||'Untitled';const sm=document.createElement('small');sm.textContent=c.type+(c.pinned?' · pinned':'')+prefs.studio.filter(i=>i.kind==='tag'&&i.chat===c.chat_id).map(i=>' · '+i.text).join('');tx.append(sm);if(c.unread){const badge=document.createElement('span');badge.className='chat-badge';badge.textContent=String(c.unread);tx.append(badge)}b.append(av,tx)
 b.onclick=()=>openConversation(c)
 const star=document.createElement('button');star.className='star'+(prefs.favorites.includes(c.chat_id)?' on':'');star.textContent=prefs.favorites.includes(c.chat_id)?'★':'☆';star.setAttribute('aria-label',(prefs.favorites.includes(c.chat_id)?'Remove favorite: ':'Add favorite: ')+(c.title||'chat'));star.setAttribute('aria-pressed',String(prefs.favorites.includes(c.chat_id)))
 star.onclick=()=>run('inboxError',async()=>{const on=prefs.favorites.includes(c.chat_id);if(!on&&prefs.favorites.length>=120)throw Error('You can save up to 120 favorites.');await persist({...prefs,favorites:on?prefs.favorites.filter(x=>x!==c.chat_id):[...prefs.favorites,c.chat_id]});toast(on?'Removed from favorites':'Added to favorites')})
 line.append(b,star);$('chats').append(line)
 }
}
function openConversation(c){return run('inboxError',async()=>{viewingBookmarks=false;mobilePane('messages');selected=c.chat_id;lastAlertId=0;if(avatarUrl){URL.revokeObjectURL(avatarUrl);avatarUrl=''}show('selectedAvatar',false);show('loadAvatar');$('contextChat').textContent=c.title||'Selected chat';$('chatTitle').textContent=c.title||'Untitled';before=0;isSearch=false;show('refreshMessages');renderChats();await loadMessages(true)})}

async function loadChats(reset){if(loading)return;loading=true;$('moreChats').disabled=$('refreshChats').disabled=$('collectionMore').disabled=true;try{const a=await api('list_chats',{type:'all',limit:30,offset:reset?0:offset});if(!Array.isArray(a))throw Error(a.error||'Unable to load chats');if(reset){offset=0;rows=[]}const distinct=new Map(rows.map(c=>[c.chat_id,c]));for(const c of a)distinct.set(c.chat_id,c);rows=[...distinct.values()];offset+=a.length;hasMore=a.length===30&&offset<=450;show('moreChats',hasMore);show('collectionMore',hasMore);renderChats();updateOverview();if(isPageOpen('collectionDialog'))renderChecks();if(isPageOpen('permissions'))renderAccessChecks()}finally{loading=false;$('moreChats').disabled=$('refreshChats').disabled=$('collectionMore').disabled=false}}
$('moreChats').onclick=()=>run('inboxError',()=>loadChats(false))
$('refreshChats').onclick=()=>run('inboxError',async()=>{await loadChats(true);toast('Chats refreshed')})
$('chatFilter').oninput=renderChats
function openCollection(id=''){if(!id&&prefs.collections.length>=12){toast('You can create up to 12 collections.');return}editId=id;const c=prefs.collections.find(c=>c.id===id);draftChats=new Set(c?.chats||[]);$('collectionName').value=c?.name||'';$('collectionRule').value=c?.rule||'';$('collectionKind').value=c?.kind||'';$('collectionTitle').textContent=c?'Edit collection':'New collection';$('collectionSearch').value='';show('deleteCollection',!!c);err('collectionError','');show('collectionMore',hasMore);renderChecks();openPage('collectionDialog')}
function renderChecks(){const query=$('collectionSearch').value.toLocaleLowerCase().trim();$('collectionChecks').replaceChildren();const list=[...rows];for(const id of draftChats)if(!rows.some(c=>c.chat_id===id))list.push({chat_id:id,title:'Saved chat (load more to see name)',type:''})
 for(const c of list.filter(x=>(x.title||'').toLocaleLowerCase().includes(query))){const label=document.createElement('label'),check=document.createElement('input'),name=document.createElement('span');check.type='checkbox';check.checked=draftChats.has(c.chat_id);name.textContent=(c.title||'Untitled')+(c.type?' · '+c.type:'');check.onchange=()=>{if(check.checked&&draftChats.size>=60){check.checked=false;err('collectionError','A collection can contain up to 60 chats.');return}if(check.checked)draftChats.add(c.chat_id);else draftChats.delete(c.chat_id);$('collectionCount').textContent=draftChats.size+' selected';err('collectionError','')};label.append(check,name);$('collectionChecks').append(label)}
 $('collectionCount').textContent=draftChats.size+' selected'
}
$('newCollection').onclick=()=>openCollection()
$('editCollection').onclick=()=>openCollection(view)
$('collectionClose').onclick=()=>closePage('collectionDialog')
$('collectionSearch').oninput=renderChecks
$('collectionMore').onclick=()=>run('collectionError',()=>loadChats(false))
$('collectionForm').onsubmit=e=>{e.preventDefault();$('saveCollection').disabled=true;run('collectionError',async()=>{const name=$('collectionName').value.trim();if(!name)throw Error('Enter a collection name');const id=editId||'c-'+crypto.randomUUID();const record={id,name,chats:[...draftChats],rule:$('collectionRule').value.trim(),kind:$('collectionKind').value};const collections=editId?prefs.collections.map(c=>c.id===id?record:c):[...prefs.collections,record];await persist({...prefs,collections});if(!prefs.collections.some(c=>c.id===id))throw Error('Collection storage limit reached. Remove an unused collection.');setView(id);closePage('collectionDialog');toast('Collection saved')}).finally(()=>$('saveCollection').disabled=false)}
$('deleteCollection').onclick=()=>{if(confirm('Delete this collection? Your Telegram chats will not be deleted.'))run('collectionError',async()=>{await persist({...prefs,collections:prefs.collections.filter(c=>c.id!==editId),defaultView:prefs.defaultView===editId?'all':prefs.defaultView});setView('all');closePage('collectionDialog');toast('Collection deleted')})}
function renderMessages(a,reset){updateActionUI();if(!Array.isArray(a))throw Error(a.error||'Unable to load messages');if(reset)visibleMessages=[];visibleMessages.push(...a);if(!viewingBookmarks&&selected&&a.length)lastAlertId=Math.max(lastAlertId,...a.map(m=>Number(m.id)||0));$('contextStats').textContent=visibleMessages.length+' messages loaded';const el=$('messages');el.className='';if(reset)el.replaceChildren();if(!a.length&&reset){el.textContent='No messages found.'}for(const m of a){const article=document.createElement('div');article.className='message'+(m.outgoing?' outgoing':'');article.dir='auto';const time=document.createElement('time');time.textContent=(m.outgoing?'You · ':'')+new Date(m.date*1000).toLocaleString();const text=document.createElement('div');text.textContent=m.text||'[Media or attachment]';if(prefs.keyword&&m.text?.toLocaleLowerCase().includes(prefs.keyword.toLocaleLowerCase())){article.classList.add('highlighted');time.textContent+=' · Keyword match'}const actions=document.createElement('div');actions.className='message-actions';const star=document.createElement('button');star.className='secondary';const isSaved=()=>bookmarks.some(b=>b.chat_id===m.chat_id&&b.id===m.id);star.textContent=isSaved()?'Remove bookmark':'Bookmark';star.onclick=()=>run('inboxError',async()=>{star.disabled=true;try{if(!isSaved()&&bookmarks.length>=60)throw Error('You can save up to 60 bookmarks');bookmarks=await api('save_bookmarks',{bookmarks:isSaved()?bookmarks.filter(b=>b.chat_id!==m.chat_id||b.id!==m.id):[...bookmarks,{chat_id:m.chat_id,id:m.id,text:(m.text||'').slice(0,150),date:m.date}]});star.textContent=isSaved()?'Remove bookmark':'Bookmark';if(viewingBookmarks)renderMessages(bookmarks,true)}finally{star.disabled=false}});actions.append(star);const note=document.createElement('button');note.className='quiet';note.textContent='＋ Note';note.onclick=()=>openStudio('note',m);actions.append(note);const task=document.createElement('button');task.className='quiet';task.textContent='＋ Task';task.onclick=()=>openStudio('task',m);actions.append(task);if(m.media){const media=document.createElement('button');media.className='secondary';media.textContent='Open attachment';media.onclick=()=>openMedia(m);actions.append(media)}if(m.messageActionable&&m.chat_id===selected&&!viewingBookmarks)appendMessageActions(actions,m);article.append(time,text,actions);el.append(article)}if(a.length)before=a.at(-1).id;show('moreMessages',!viewingBookmarks&&a.length===prefs.pageSize&&!isSearch)}
async function loadMessages(reset){const seq=++messageGeneration;if(reset){$('messages').textContent='Loading messages…';show('moreMessages',false)}const a=await api('read_messages',{chat_id:selected,limit:prefs.pageSize,before:reset?0:before,...dateArgs()});if(seq===messageGeneration)renderMessages(a,reset)}
$('refreshMessages').onclick=()=>run('inboxError',async()=>{if(selected){isSearch=false;await loadMessages(true)}})
$('moreMessages').onclick=()=>run('inboxError',()=>loadMessages(false));$('searchForm').onsubmit=e=>{e.preventDefault();run('inboxError',async()=>{if(viewingBookmarks){const q=$('query').value.trim().toLocaleLowerCase();renderMessages(bookmarks.filter(x=>!q||x.text.toLocaleLowerCase().includes(q)),true);return}if(!$('query').value.trim()&&!$('mediaFilter').value)return;isSearch=true;const seq=++messageGeneration;$('messages').textContent='Searching…';show('moreMessages',false);const a=await api('search_messages',{chat_id:selected||undefined,query:$('query').value,mediaType:$('mediaFilter').value,limit:prefs.pageSize,...dateArgs()});if(seq===messageGeneration)renderMessages(a,true)})}
function dateArgs(){const a=$('dateFrom').value,b=$('dateTo').value;return {...(a?{afterDate:Math.floor(new Date(a+'T00:00:00').getTime()/1000)}:{}),...(b?{beforeDate:Math.floor(new Date(b+'T23:59:59').getTime()/1000)}:{})}}
$('bookmarkedView').onclick=()=>{mobilePane('messages');viewingBookmarks=true;selected='';show('selectedAvatar',false);show('loadAvatar',false);$('chatTitle').textContent='Bookmarks';show('refreshMessages',false);renderMessages(bookmarks,true)}
const strings={en:['All','★ Favorites','Private','Groups','Channels','Unread','Settings ⚙','Activity','Bookmarks','＋ New','↻ Refresh'],ku:['هەموو','★ دڵخواز','تایبەت','گرووپ','کەناڵ','نەخوێندراوە','ڕێکخستن ⚙','چالاکی','نیشانەکان','＋ نوێ','↻ نوێکردنەوە'],ar:['الكل','★ المفضلة','خاصة','مجموعات','قنوات','غير مقروء','الإعدادات ⚙','النشاط','الإشارات','＋ جديد','↻ تحديث']}
function localize(){const t=strings[prefs.language]||strings.en;['all','favorites','private','group','channel','unread'].forEach((v,i)=>{const b=$('views').querySelector('[data-view="'+v+'"]');if(b)b.textContent=t[i]});['settingsBtn','activityBtn','bookmarkedView','newCollection','refreshChats'].forEach((id,i)=>$(id).textContent=t[i+6]);document.documentElement.lang=prefs.language;document.documentElement.dir=prefs.language==='en'?'ltr':'rtl';const nav={en:['Inbox','Dashboard','Favorites','Bookmarks','AI assistant','MCP connections','Activity','Settings'],ku:['نامەکان','داشبۆرد','دڵخواز','نیشانەکان','یاریدەدەری AI','پەیوەندی MCP','چالاکی','ڕێکخستن'],ar:['الوارد','لوحة التحكم','المفضلة','الإشارات','مساعد الذكاء','اتصالات MCP','النشاط','الإعدادات']}[prefs.language]||[];['navInbox','navOverview','navFav','navBookmarks','navAI','navMcp','navActivity','navSettings'].forEach((id,i)=>$(id).querySelector('b').textContent=nav[i])}
function scopeText(){$('consentScope').textContent=access.configured?(access.mode==='all'?'All conversations':access.chats.length+' selected conversations')+' · '+access.tools.length+' permitted tools · '+(access.minutes||30)+' minutes · '+(profileList.find(p=>p.id===profileId)?.name||'Default connection'):'No access policy saved. Choose permissions before authorizing.'}
function renderAccessChecks(){show('accessSelection',$('accessMode').value==='selected');$('accessChecks').replaceChildren();const list=[...rows];for(const id of accessDraft)if(!list.some(c=>c.chat_id===id))list.push({chat_id:id,title:'Saved chat '+id});for(const c of list){const l=document.createElement('label'),i=document.createElement('input'),t=document.createElement('span');i.type='checkbox';i.checked=accessDraft.has(c.chat_id);t.textContent=c.title||c.chat_id;i.onchange=()=>{if(i.checked){if(accessDraft.size>=120){i.checked=false;err('permissionError','Maximum 120 selected chats');return}accessDraft.add(c.chat_id)}else accessDraft.delete(c.chat_id);updateMcpMetrics()};l.append(i,t);$('accessChecks').append(l)}show('accessMore',hasMore)}
async function loadProfile(){access=await api('get_access');accessDraft=new Set(access.chats);$('accessMode').value=access.mode;$('toolList').checked=access.tools.includes('list_chats');$('toolRead').checked=access.tools.includes('read_messages');$('toolSearch').checked=access.tools.includes('search_messages');$('activeGrant').textContent=access.active?'Active until '+new Date(access.expires).toLocaleTimeString():'No active connection';options($('accessCollection'),[['','Choose collection'],...prefs.collections.map(c=>[c.id,c.name])],'');err('permissionError','');$('profileMinutes').value=access.minutes||30;show('deleteProfile',profileId!=='default');renderAccessChecks();renderMcpTools();scopeText()}
async function openAccess(){profileList=await api('get_profiles');options($('profilePicker'),profileList.map(x=>[x.id,x.name+(x.active?' · active':'')]),profileId);await loadProfile();openPage('permissions');setMcpPane('permissions');loadMcpEvents();if(connected&&!rows.length)await run('permissionError',()=>loadChats(true))}
$('permissionBtn').onclick=()=>run('settingsError',openAccess);$('authorizePermissions').onclick=()=>run('consentError',openAccess)
$('permissionClose').onclick=()=>closePage('permissions');$('accessMode').onchange=renderAccessChecks;$('accessMore').onclick=()=>run('permissionError',()=>loadChats(false));$('accessAddCollection').onclick=()=>{const c=prefs.collections.find(c=>c.id===$('accessCollection').value);if(c){for(const id of [...new Set([...c.chats,...filterChats(rows,prefs,c.id).map(x=>x.chat_id)])])if(accessDraft.size<120)accessDraft.add(id);renderAccessChecks();updateMcpMetrics()}}
$('permissionForm').onsubmit=e=>{e.preventDefault();run('permissionError',async()=>{if($('accessMode').value==='all'&&!confirm('Allow MCP to access every conversation in your Telegram account?'))return;const tools=[['toolList','list_chats'],['toolRead','read_messages'],['toolSearch','search_messages']].filter(([id])=>$(id).checked).map(x=>x[1]).concat([...$('mcpAdvancedTools').querySelectorAll('input:checked')].map(x=>x.value));access=await api('save_access',{mode:$('accessMode').value,chats:[...accessDraft],tools,minutes:Number($('profileMinutes').value)});scopeText();closePage('permissions');toast('Permissions saved; previous access revoked')})}
$('revokeMcp').onclick=()=>run('permissionError',async()=>{await api('revoke_access');$('activeGrant').textContent='No active connection';toast('MCP access revoked')})
$('activityBtn').onclick=()=>run('inboxError',async()=>{openPage('activity');const events=await api('get_activity');$('activityStats').textContent=events.length+' recent events · '+bookmarks.length+' bookmarks · '+prefs.collections.length+' collections';$('activityList').replaceChildren();for(const event of events){const div=document.createElement('div');div.className='activity-item';div.textContent=new Date(event.at).toLocaleString()+' · '+event.action+(event.chat_id?' · chat '+event.chat_id:'');$('activityList').append(div)}if(!events.length)$('activityList').textContent='No MCP activity yet.'})
$('activityClose').onclick=()=>closePage('activity')
$('deleteAccount').onclick=()=>run('settingsError',async()=>{const email=prompt('Permanently delete your account, preferences, bookmarks and stored session? Revoke the Telegram device separately in Telegram Settings → Devices. Type your account email to confirm.');if(email===null)return;if(email!==accountEmail)throw Error('Email did not match');await api('delete_account',{confirm_email:email});save({});sessionStorage.removeItem('inbox_account');location.assign('/')})
$('aiBtn').onclick=()=>{$('aiHint').textContent=aiEnabled?'Choose a conversation first. AI processes at most 30 recent messages. Results may be incomplete or inaccurate.':'Live AI is disabled until the owner confirms the Workers Free plan.';$('aiRun').disabled=!aiEnabled||!selected;$('aiInstructions').value=prefs.aiInstructions;$('aiConsent').checked=false;show('aiOutput',false);err('aiError','');openPage('aiDialog')}
$('aiClose').onclick=()=>closePage('aiDialog');$('aiForm').onsubmit=e=>{e.preventDefault();$('aiRun').disabled=true;run('aiError',async()=>{if(!selected||!aiEnabled)throw Error('Choose a chat and enable AI first');const a=await api('ai',{chat_id:selected,mode:$('aiMode').value,query:$('aiQuery').value,language:$('aiLanguage').value,instructions:$('aiInstructions').value,consent:$('aiConsent').checked});$('aiOutput').textContent=a.text;show('aiOutput')}).finally(()=>$('aiRun').disabled=!aiEnabled)}
async function openMedia(m){currentMedia=m;show('transcribeBtn',false);show('transcript',false);if(mediaUrl)URL.revokeObjectURL(mediaUrl);$('mediaContent').textContent='Loading attachment…';openPage('mediaDialog');await run('mediaError',async()=>{const a=await api('media',{chat_id:m.chat_id,id:m.id});show('transcribeBtn',a.mime.startsWith('audio/'));$('transcribeBtn').disabled=!aiEnabled;$('transcribeBtn').textContent=aiEnabled?'Transcribe audio':'Voice transcription — AI disabled';mediaUrl=URL.createObjectURL(new Blob([Uint8Array.from(atob(a.data),x=>x.charCodeAt(0))],{type:a.mime}));const el=$('mediaContent');el.replaceChildren();if(a.mime.startsWith('image/')){const img=document.createElement('img');img.className='media-preview';img.src=mediaUrl;el.append(img)}else if(a.mime.startsWith('audio/')||a.mime.startsWith('video/')){const player=document.createElement(a.mime.startsWith('audio/')?'audio':'video');player.src=mediaUrl;player.controls=true;player.className='media-preview';el.append(player)}const link=document.createElement('a');link.href=mediaUrl;link.download=a.name;link.textContent='Download attachment';el.append(link)})}
$('mediaClose').onclick=()=>closePage('mediaDialog');$('mediaDialog').addEventListener('close',()=>{if(mediaUrl){URL.revokeObjectURL(mediaUrl);mediaUrl=''}})
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{})
$('adminBtn').onclick=async()=>{openPage('admin');await run('adminError',async()=>{const a=await api('admin_stats');$('adminStats').textContent='Registered accounts: '+a.users+' · Connected Telegram accounts: '+a.connected+' · Saved preferences: '+a.preferences})}
$('adminClose').onclick=()=>closePage('admin')
fetch('/public-config').then(r=>r.json()).then(c=>{if(c.googleEnabled){$('googleBtn').disabled=false;$('googleBtn').textContent='Continue with Google'}}).catch(()=>{})
$('googleBtn').onclick=()=>run('authError',async()=>{const verifier=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));const challenge=btoa(String.fromCharCode(...hash)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');sessionStorage.setItem('google_verifier',verifier);const a=await request('/auth',{task:'google_start',challenge},null);location.assign(a.url)})
const googleCode=new URLSearchParams(location.search).get('code'),googleVerifier=sessionStorage.getItem('google_verifier')
if(location.pathname==='/'&&googleCode&&googleVerifier){sessionStorage.removeItem('google_verifier');history.replaceState(null,'','/');run('authError',async()=>{const a=await request('/auth',{task:'google_finish',auth_code:googleCode,code_verifier:googleVerifier},null);save(a);await dashboard()})}
function activateNav(id){$('workspaceNav').querySelectorAll('[data-nav]').forEach(b=>{b.classList.toggle('active',b.id===id);if(b.id===id)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});$('workspaceTitle').textContent=$(id)?.querySelector('b')?.textContent||'Inbox'}
function mobilePane(pane){$('workspaceInbox').dataset.mobilePane=pane}
function showInbox(){show('overview',false);show('workspaceInbox');mobilePane('chats');activateNav('navInbox')}
$('mobileBack').onclick=()=>mobilePane('chats');$('mobileSearch').onclick=()=>{messageGeneration++;viewingBookmarks=false;isSearch=false;selected='';updateActionUI();show('moreMessages',false);$('chatTitle').textContent='Search messages';show('selectedAvatar',false);show('loadAvatar',false);show('refreshMessages',false);visibleMessages=[];$('messages').className='empty';$('messages').textContent='Search your conversations by keyword or media type.';mobilePane('messages');setThreadSearch(true)};
function setThreadSearch(open){show('threadSearchPane',open);$('toggleThreadSearch').setAttribute('aria-expanded',String(open));if(open)$('query').focus()}
$('toggleThreadSearch').onclick=()=>setThreadSearch($('threadSearchPane').hidden)
function setAssistant(open){show('contextPanel',open);$('workspaceInbox').dataset.assistant=open?'open':'closed';$('toggleAssistant').setAttribute('aria-expanded',String(open))}
$('toggleAssistant').onclick=()=>setAssistant($('contextPanel').hidden);$('closeAssistant').onclick=()=>setAssistant(false)
$('overviewInbox').onclick=$('overviewAllChats').onclick=()=>{showInbox();setView('all')}
function showOverview(){show('workspaceInbox',false);show('overview');activateNav('navOverview');updateOverview()}
$('navInbox').onclick=showInbox;$('navOverview').onclick=showOverview;$('navFav').onclick=()=>{showInbox();setView('favorites');activateNav('navFav')};$('navBookmarks').onclick=()=>{showInbox();$('bookmarkedView').click();activateNav('navBookmarks')}
$('navAI').onclick=()=>openProviders();$('navMcp').onclick=()=>run('inboxError',openAccess);$('navActivity').onclick=()=>$('activityBtn').click();$('navSettings').onclick=()=>$('settingsBtn').click()
$('navCollapse').onclick=()=>{const w=$('workspaceNav').parentElement;w.classList.toggle('collapsed');$('navCollapse').textContent=w.classList.contains('collapsed')?'›':'‹'}
$('overviewRefresh').onclick=()=>run('inboxError',()=>loadChats(true));$('overviewUnread').onclick=()=>{showInbox();setView('unread')};$('overviewMcp').onclick=()=>run('inboxError',openAccess)
function updateOverview(){renderWidgets();$('metricChats').textContent=rows.length;$('metricUnread').textContent=rows.reduce((n,c)=>n+(Number(c.unread)||0),0);$('metricBookmarks').textContent=bookmarks.length;$('metricCollections').textContent=prefs.collections.length;$('welcomeTitle').textContent=prefs.name?'Good to see you, '+prefs.name+'.':'Good to see you.';const recent=$('recentChats');recent.replaceChildren();for(const c of rows.slice(0,6)){const b=action('',()=>{showInbox();$('chatFilter').value='';setView('all');openConversation(c)},'recent-chat');const av=mk('span','avatar',(c.title||'?').slice(0,1));const info=mk('span','recent-chat-info');info.append(mk('strong','',c.title||'Untitled'),mk('small','muted',c.type+(c.unread?' · '+c.unread+' unread':'')));b.append(av,info,mk('span','muted','›'));recent.append(b)}if(!rows.length)recent.append(mk('p','muted','No conversations loaded yet.'));const el=$('typeBreakdown');el.replaceChildren();for(const [type,label] of [['private','Private chats'],['group','Groups'],['channel','Channels']]){const count=rows.filter(c=>c.type===type).length;const wrap=document.createElement('div');wrap.className='bar-row';const p=document.createElement('p'),a=document.createElement('span'),b=document.createElement('strong');a.textContent=label;b.textContent=count;p.append(a,b);const track=document.createElement('div');track.className='bar-track';const fill=document.createElement('div');fill.className='bar-fill';fill.style.width=(rows.length?100*count/rows.length:0)+'%';track.append(fill);wrap.append(p,track);el.append(wrap)}}
function chooseAccount(id){if(!id)return;sessionStorage.setItem('inbox_account',id);location.reload()}
$('accountPicker').onchange=()=>chooseAccount($('accountPicker').value)
$('addAccount').onclick=()=>run('connectError',async()=>{const name=prompt('Name the new Telegram workspace (e.g. Work)');if(!name?.trim())return;const a=await api('add_account',{name});chooseAccount(a.id)})
$('renameAccount').onclick=()=>run('connectError',async()=>{const name=prompt('New workspace name',accountList.find(x=>x.id===accountId)?.name||'');if(!name?.trim())return;await api('rename_account',{name});location.reload()})
$('profilePicker').onchange=()=>run('permissionError',async()=>{profileId=$('profilePicker').value;await loadProfile()})
$('addProfile').onclick=()=>run('permissionError',async()=>{const name=prompt('Name the new MCP connection');if(!name?.trim())return;const p=await api('create_profile',{name});profileId=p.id;profileList=await api('get_profiles');options($('profilePicker'),profileList.map(x=>[x.id,x.name]),profileId);await loadProfile()})
$('deleteProfile').onclick=()=>run('permissionError',async()=>{if(profileId==='default'||!confirm('Revoke and delete this MCP connection profile?'))return;await api('delete_profile');profileId='default';profileList=await api('get_profiles');options($('profilePicker'),profileList.map(x=>[x.id,x.name]),profileId);await loadProfile()})
function quickAI(mode){showInbox();$('aiBtn').click();$('aiMode').value=mode}
$('quickSummary').onclick=()=>quickAI('summary');$('quickAsk').onclick=()=>quickAI('ask');$('quickTranslate').onclick=()=>quickAI('translate')
function csvCell(v){let t=String(v??'');if(/^(?:\s*[=+@-]|[\t\r\n])/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"'}
function saveFile(name,data,type){const blob=new Blob([data],{type}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),3000)}
function exportRows(items){return items.map(x=>[x.chat_id,x.id,new Date(x.date*1000).toISOString(),x.sender||'',x.text].map(csvCell).join(',')).join('\r\n')}
function openExport(){if(!visibleMessages.length){toast('Load some messages first');return}$('exportInfo').textContent='Only the '+visibleMessages.length+' messages currently loaded are exported. The file may contain private information.';openPage('exportDialog')}
$('exportBtn').onclick=openExport;$('contextExport').onclick=openExport;$('exportClose').onclick=()=>closePage('exportDialog')
$('exportCSV').onclick=()=>saveFile('telemind-messages.csv','chat_id,message_id,date,sender,text\r\n'+exportRows(visibleMessages),'text/csv;charset=utf-8')
$('exportJSON').onclick=()=>saveFile('telemind-messages.json',JSON.stringify(visibleMessages,null,2),'application/json')
$('exportPDF').onclick=()=>{closePage('exportDialog');window.print()}
$('overviewReport').onclick=()=>saveFile('telemind-report.csv','Chat,Type,Unread\r\n'+rows.map(c=>[c.title,c.type,c.unread||0].map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8')
setInterval(async()=>{if(!prefs.alerts||!prefs.keyword||!selected||!lastAlertId||document.hidden||polling||!connected||viewingBookmarks)return;polling=true;const chat=selected;try{const a=await api('read_messages',{chat_id:chat,limit:15});if(chat!==selected||!Array.isArray(a))return;const fresh=a.filter(m=>m.id>lastAlertId);lastAlertId=Math.max(lastAlertId,...a.map(m=>m.id));const hits=fresh.filter(m=>m.text?.toLocaleLowerCase().includes(prefs.keyword.toLocaleLowerCase()));if(hits.length)toast(hits.length+' new message(s) matched your keyword. Refresh to view.')}catch{}finally{polling=false}},120000)
$('loadAvatar').onclick=()=>run('inboxError',async()=>{if(!selected)return;const chat=selected;const a=await api('avatar',{chat_id:chat});if(chat!==selected)return;if(avatarUrl)URL.revokeObjectURL(avatarUrl);avatarUrl=URL.createObjectURL(new Blob([Uint8Array.from(atob(a.data),x=>x.charCodeAt(0))],{type:a.mime}));$('selectedAvatar').src=avatarUrl;show('selectedAvatar');show('loadAvatar',false)})
$('transcribeBtn').onclick=()=>run('mediaError',async()=>{if(!currentMedia||!aiEnabled)return;if(!confirm('Process this audio attachment with Cloudflare AI for transcription?'))return;$('transcribeBtn').disabled=true;try{const t=await api('transcribe',{chat_id:currentMedia.chat_id,id:currentMedia.id,consent:true});$('transcript').textContent=t.text;show('transcript')}finally{$('transcribeBtn').disabled=!aiEnabled}})
if(location.hash){const params=new URLSearchParams(location.hash.slice(1));if(params.get('access_token')){save({access_token:params.get('access_token'),refresh_token:params.get('refresh_token')});history.replaceState(null,'',location.pathname+location.search)}}
if(session.access_token)run('authError',dashboard)

// Studio: user-authored, bounded records stored in the existing encrypted workspace preferences.
let studioKind='note',studioMessage=0,studioChat=''
function mk(tag,cls,content){const el=document.createElement(tag);if(cls)el.className=cls;if(content!==undefined)el.textContent=content;return el}
function action(label,fn,cls='secondary'){const b=mk('button',cls,label);b.type='button';b.onclick=fn;return b}
function renderWidgets(){
 const panel=document.querySelector('.overview-panels');if(!panel)return
 for(const key of prefs.widgetOrder){const card=panel.querySelector('[data-widget="'+key+'"]');if(card)panel.append(card)}
 $('studioMetrics').textContent=prefs.studio.filter(i=>i.kind==='task'&&!i.done).length+' open tasks · '+prefs.studio.filter(i=>i.kind==='note').length+' notes · '+prefs.studio.filter(i=>i.kind==='link').length+' links'
}
$('reorderWidgets').onclick=()=>run('inboxError',async()=>{const order=prefs.widgetOrder;await persist({...prefs,widgetOrder:[...order.slice(1),order[0]]});toast('Dashboard order saved')})
function openStudio(kind='note',message=null){
 studioKind=kind;studioChat=message?.chat_id||selected||'';studioMessage=message?.id||0
 $('studioText').value='';$('studioDue').value='';$('studioSearch').value='';err('studioError','')
 if(message&&typeof message.text==='string')$('studioText').value=message.text.slice(0,220)
 if(!isPageOpen('studioDialog'))openPage('studioDialog')
 renderStudio()
}
function renderStudio(){
 const list=$('studioList'),q=$('studioSearch').value.trim().toLowerCase();list.replaceChildren()
 $('studioTabs').querySelectorAll('button').forEach(b=>{b.classList.toggle('active',b.dataset.kind===studioKind);b.setAttribute('aria-pressed',String(b.dataset.kind===studioKind))})
 const editing=['note','task','tag','link'].includes(studioKind);show('studioForm',editing);show('studioDueLabel',studioKind==='task')
 const labels={note:'New note',task:'New task',tag:'Tag selected conversation',link:'Save an HTTP(S) link'}
 $('studioLabel').textContent=labels[studioKind]||'';$('studioSource').textContent=studioMessage?'Attached to message '+studioMessage:studioChat?'Attached to selected chat':'Workspace item'
 $('studioSave').disabled=prefs.studio.length>=24||studioKind==='tag'&&!studioChat
 $('studioLimit').textContent=editing?prefs.studio.length+' / 24 saved items · 220 characters each':'Only messages already loaded in the inbox are shown. Open a conversation and load more to extend this view.'
 if(!editing){
  const items=visibleMessages.filter(m=>(studioKind==='timeline'||m.media)&&String(m.text||m.media||'').toLowerCase().includes(q))
  for(const m of [...items].sort((a,b)=>b.date-a.date)){
   const card=mk('div','studio-item');card.append(mk('small','muted',new Date(m.date*1000).toLocaleString()),mk('p','',m.text||'Attachment'))
   if(m.media)card.append(action('Open attachment',()=>{closePage('studioDialog');openMedia(m)}))
   list.append(card)
  }
 }else{
  for(const i of prefs.studio.filter(i=>i.kind===studioKind&&i.text.toLowerCase().includes(q))){
   const card=mk('div','studio-item');const title=mk('p',i.done?'studio-done':'',i.text);card.append(title)
   if(i.chat||i.due)card.append(mk('small','muted',[i.due?'Due '+i.due:'',i.chat?(rows.find(c=>c.chat_id===i.chat)?.title||'Linked chat'):''].filter(Boolean).join(' · ')))
   const controls=mk('div','row')
   if(i.kind==='task')controls.append(action(i.done?'Reopen':'Complete',()=>run('studioError',async()=>{await persist({...prefs,studio:prefs.studio.map(x=>x.id===i.id?{...x,done:!x.done}:x)});renderStudio()})))
   if(i.kind==='link')controls.append(action('Copy link',()=>navigator.clipboard.writeText(i.text).then(()=>toast('Copied')).catch(()=>toast('Could not copy link'))))
   controls.append(action('Remove',()=>{if(confirm('Remove this saved item? Telegram messages will not change.'))run('studioError',async()=>{await persist({...prefs,studio:prefs.studio.filter(x=>x.id!==i.id)});renderStudio()})},'quiet'))
   card.append(controls);list.append(card)
  }
 }
 if(!list.children.length)list.append(mk('p','muted','No matching items yet.'))
}
$('studioTabs').onclick=e=>{const b=e.target.closest('button[data-kind]');if(b){studioKind=b.dataset.kind;studioMessage=0;studioChat=selected||'';$('studioText').value='';$('studioDue').value='';renderStudio()}}
$('studioSearch').oninput=renderStudio
$('studioClose').onclick=()=>closePage('studioDialog')
$('navStudio').onclick=$('overviewStudio').onclick=()=>openStudio()
$('studioForm').onsubmit=e=>{e.preventDefault();run('studioError',async()=>{
 const id='s-'+crypto.randomUUID(),item={id,kind:studioKind,text:$('studioText').value,chat:studioChat,message:studioMessage,due:$('studioDue').value,done:false}
 const next=normalizePreferences({...prefs,studio:[...prefs.studio,item]})
 if(!next.studio.some(x=>x.id===id))throw Error('Enter a valid item, select a conversation for a tag, or use a valid HTTP(S) URL. Maximum 24 items.')
 await persist(next);$('studioText').value='';$('studioDue').value='';studioMessage=0;renderStudio();toast('Saved privately')
})}
function commandItems(){
 const items=[['Automation Studio',openAutomation],['Unified inbox',openUnified],['Create calendar event',()=>openCalendar()],['Personal studio',()=>openStudio()],['Notes',()=>openStudio('note')],['Tasks',()=>openStudio('task')],['Links',()=>openStudio('link')],['Media gallery',()=>openStudio('media')],['Conversation timeline',()=>openStudio('timeline')],['Settings',()=>$('settingsBtn').click()],['AI provider center',openProviders],['Help and security',openHelp],['Activity',()=>$('activityBtn').click()]]
 if(connected)items.push(['Open inbox',showInbox],['Dashboard',showOverview],['MCP Studio',()=>run('inboxError',openAccess)],['Bookmarks',()=>{$('navBookmarks').click()}],['AI providers',openProviders],...rows.map(c=>[c.title+' · '+c.type,()=>{showInbox();setView('all');$('chatFilter').value=c.title;renderChats();const buttons=Array.from($('chats').querySelectorAll('.chat'));const filtered=filterChats(rows,prefs,'all',c.title);buttons[filtered.findIndex(x=>x.chat_id===c.chat_id)]?.click()}]))
 return items.filter(([name])=>name.toLowerCase().includes($('commandQuery').value.trim().toLowerCase())).slice(0,40)
}
function renderCommands(){const el=$('commandResults');el.replaceChildren();for(const [name,fn] of commandItems())el.append(action(name,()=>{$('commandDialog').close();fn()}));if(!el.children.length)el.append(mk('p','muted','No matches.'))}
function openCommand(){if(!$('app').hidden&&location.pathname!=='/authorize'){$('commandQuery').value='';renderCommands();$('commandDialog').showModal();$('commandQuery').focus()}}
$('commandBtn').onclick=openCommand;$('commandClose').onclick=()=>$('commandDialog').close();$('commandQuery').oninput=renderCommands
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!$('app').hidden&&!activePage&&!document.querySelector('dialog[open]')){e.preventDefault();openCommand()}})
$('privacyExport').onclick=()=>{saveFile('telemind-workspace-data.json',JSON.stringify({preferences:prefs,bookmarks,workspace:accountId,exportedAt:new Date().toISOString()},null,2),'application/json');toast('Workspace preferences and bookmarks exported')}
async function openHelp(){
 if(!isPageOpen('helpDialog'))openPage('helpDialog')
 $('liveStatus').textContent='Checking service…'
 try{const r=await fetch('/health',{cache:'no-store'});if(!r.ok)throw Error();const h=await r.json();$('liveStatus').textContent='TeleMind '+h.version+' · service responding · AI '+(h.aiEnabled?'enabled':'disabled')+'. Telegram and database connectivity are not independently tested here.'}catch{$('liveStatus').textContent='Service status unavailable.'}
}
$('helpBtn').onclick=openHelp;$('securityHelp').onclick=openHelp;$('helpClose').onclick=()=>closePage('helpDialog')
const demoSamples={accounts:[{name:'University study group',kind:'Group',messages:['Our next study session is Thursday at 10 AM.','I’ll bring the anatomy notes.','Great! See you there.']},{name:'Campus bulletin',kind:'Channel',messages:['Registration opens next week.','Library opening hours: 8 AM to 5 PM.']},{name:'Alex',kind:'Private chat',messages:['Hi! Are you joining the study session?','Yes, I’ll be there.','I can share the practice questions later.']}],bots:[{name:'Support request',kind:'Bot conversation',messages:['Hello! Can you help me with my account?','Thanks for contacting support. How can I help?','I need to update my email.']},{name:'Study assistant',kind:'Bot conversation',messages:['/start','Welcome! Choose a topic to study.','Anatomy']}]}
let demoMode='accounts',demoSelected=null
function demoPane(pane){show('demoOverview',pane==='overview');show('demoInboxGrid',pane==='inbox');$('demoHome').classList.toggle('active',pane==='overview');$('demoInbox').classList.toggle('active',pane==='inbox');$('demoInboxGrid').dataset.mobilePane='chats'}
function paintDemo(item,open=false){demoSelected=item;$('demoTitle').textContent=item.name;$('demoKind').textContent=item.kind+' · Sample conversation';$('demoMessages').replaceChildren(...item.messages.map((m,i)=>{const b=mk('div','message'+(i===1&&item.kind!=='Channel'?' outgoing':''));b.append(mk('div','',m),mk('time','','Sample · '+(10+i)+':00'));return b}));if(open)$('demoInboxGrid').dataset.mobilePane='messages';renderDemo()}
function renderDemo(){const q=$('demoFilter').value.toLowerCase(),el=$('demoChats'),matches=demoSamples[demoMode].filter(x=>x.name.toLowerCase().includes(q));el.replaceChildren();$('demoListCount').textContent=matches.length+' sample conversations';for(const item of matches){const b=action('',()=>paintDemo(item,true),'chat'+(demoSelected===item?' active':''));const n=mk('span','chatname',item.name);n.append(mk('small','',item.kind));b.append(mk('span','avatar',item.name.slice(0,1)),n);el.append(b)}if(!matches.length)el.append(mk('p','muted','No sample matches.'))}
function switchDemo(mode){demoMode=mode;$('demoAccountMode').classList.toggle('active',mode==='accounts');$('demoBotMode').classList.toggle('active',mode==='bots');$('demoCount').textContent=demoSamples[mode].length;$('demoFilter').value='';paintDemo(demoSamples[mode][0]);demoPane('inbox')}
$('demoAccountMode').onclick=()=>switchDemo('accounts');$('demoBotMode').onclick=()=>switchDemo('bots');$('demoHome').onclick=()=>demoPane('overview');$('demoInbox').onclick=$('demoOpenInbox').onclick=()=>demoPane('inbox');$('demoBack').onclick=()=>$('demoInboxGrid').dataset.mobilePane='chats'
$('demoBtn').onclick=()=>{switchDemo('accounts');openPage('demoDialog')}
$('demoFilter').oninput=renderDemo;$('demoClose').onclick=()=>closePage('demoDialog')

// BYOK AI controls. Keys never enter browser storage, exports or app state.
let providerRows=[],providerId='openrouter',providerBusy=false
const providerLinks={openrouter:'https://openrouter.ai/keys',groq:'https://console.groq.com/keys',cerebras:'https://cloud.cerebras.ai/',gemini:'https://aistudio.google.com/apikey'}
function paintProviders(){
 const root=$('providerCards');root.replaceChildren()
 for(const p of providerRows){
  const card=mk('div','provider-card'+(p.id===providerId?' selected':''));const b=action(p.name,()=>{if(providerBusy)return;providerId=p.id;$('providerKey').value='';$('providerFree').checked=false;$('providerConsent').checked=false;show('providerOutput',false);err('providerError','');show('providerNotice',false);paintProviders()},'quiet')
  b.setAttribute('aria-pressed',String(p.id===providerId));card.append(b,mk('small','muted',p.plan),mk('small','muted',p.available?(p.configured?'Key saved · not verified':'Not connected'):'Disabled on public site'))
  const link=mk('a','provider-key-link','Get API key ↗');link.href=providerLinks[p.id];link.target='_blank';link.rel='noopener noreferrer';card.append(link);root.append(card)
 }
 const p=providerRows.find(x=>x.id===providerId)
 $('providerActiveName').textContent=p?.name||'No provider selected'
 show('providerForm',!!p?.available)
 $('providerTest').disabled=providerBusy||!p?.available||!p?.configured
 $('providerRemove').disabled=providerBusy||!p?.configured
 $('providerSave').disabled=providerBusy||!p?.available
 $('providerRun').disabled=providerBusy||!p?.available||!p?.configured
 $('providerConsentLabel').textContent='I reviewed the text, confirm my free/trial plan, and authorize sending it to '+(p?.name||'the selected provider')+'.'
}
async function refreshProviders(){providerRows=await api('get_ai_providers');paintProviders()}
async function openProviders(){
 
 $('providerKey').value='';$('providerFree').checked=false;$('providerConsent').checked=false;$('providerContext').value='';show('providerOutput',false);show('useAiDraft',false);$('compareOutput').replaceChildren();show('providerNotice',false);err('providerError','')
 if(!isPageOpen('providerDialog'))openPage('providerDialog');renderAgentOptions()
 setProviderPane('connect');await run('providerError',async()=>{await refreshProviders();if(providerRows.some(p=>p.id===providerId&&p.available&&p.configured))setProviderPane('analyze')})
}
async function providerWork(fn){if(providerBusy)return;providerBusy=true;paintProviders();err('providerError','');show('providerNotice',false);try{await fn()}catch(x){err('providerError',x.message||'Provider request failed')}finally{providerBusy=false;paintProviders()}}
function providerNotice(t){$('providerNotice').textContent=t;show('providerNotice')}
$('aiSettingsBtn').onclick=$('aiProviderLink').onclick=openProviders
$('providerClose').onclick=()=>{if(!providerBusy)closePage('providerDialog')}
$('providerDialog').addEventListener('cancel',e=>{if(providerBusy)e.preventDefault()})
$('providerDialog').addEventListener('close',()=>{$('providerKey').value='';$('providerContext').value='';$('providerQuestion').value='';$('providerOutput').textContent='';$('providerConsent').checked=false})
$('providerForm').onsubmit=e=>{e.preventDefault();providerWork(async()=>{const key=$('providerKey').value.trim();$('providerKey').value='';await api('save_ai_provider',{provider:providerId,key,freeConfirmed:$('providerFree').checked});$('providerFree').checked=false;await refreshProviders();providerNotice('Key saved encrypted for 30 days. Run a sample test to verify.')})}
$('providerTest').onclick=()=>{const p=providerRows.find(x=>x.id===providerId);if(!p?.available||!confirm('Send the synthetic text “Reply with READY” to '+p.name+' using your own API key? This uses provider quota. No Telegram data is sent.'))return;providerWork(async()=>{const r=await api('test_ai_provider',{provider:providerId,consent:true});providerNotice('Connection test successful · '+r.model)})}
$('providerRemove').onclick=()=>{if(!confirm('Remove the stored API key from TeleMind? Revoke it separately at the provider if needed.'))return;providerWork(async()=>{await api('remove_ai_provider',{provider:providerId});await refreshProviders();providerNotice('Key removed.')})}
$('providerLoad').onclick=()=>{const source=visibleMessages.slice(0,10);if(!source.length){providerNotice('Open a conversation and load messages first, or paste your own text.');return}$('providerContext').value=source.map(m=>String(m.text||'')).filter(Boolean).join('\n\n').slice(0,6000);$('providerConsent').checked=false;providerNotice('Preview only. Redact sensitive information before submitting.')}
for(const id of ['providerContext','providerQuestion','providerMode','providerLanguage'])$(id).addEventListener('input',()=>{$('providerConsent').checked=false})
$('providerAnalyzeForm').onsubmit=e=>{e.preventDefault();providerWork(async()=>{const consent=$('providerConsent').checked;if(!consent)throw Error('Review and consent first.');$('providerConsent').checked=false;show('providerOutput',false);const a=await api('external_ai',{provider:providerId,context:$('providerContext').value,mode:$('providerMode').value,query:$('providerQuestion').value,language:$('providerLanguage').value,reviewed:true,consent:true});$('providerOutput').textContent=a.text;show('providerOutput');show('useAiDraft',prefs.actionsEnabled&&!!selected);providerNotice('Response from '+a.model+'. Verify AI results before relying on them.')})}

// Explicit, website-only Telegram actions. No automatic writes, retries or paid sends.
let messageDraft=null,messageActionBusy=false
function updateActionUI(){
 document.body.dataset.messageActions=String(prefs.actionsEnabled===true)
 $('actionNavStatus').textContent=prefs.actionsEnabled?'Message actions enabled · MCP read-only':'Read-only mode'
 show('messageActionBar',prefs.actionsEnabled&&connected&&!!selected&&!viewingBookmarks)
}
function appendMessageActions(el,m){
 const actions=[['Reply','reply'],['Forward','forward'],['React','react'],['Pin','pin'],['Unpin','unpin']]
 if(m.editable)actions.push(['Edit','edit'])
 if(m.outgoing)actions.push(['Delete','delete'])
 const menu=mk('details','msg-action');menu.append(mk('summary','quiet','Actions'))
 const buttons=mk('div','msg-action-menu')
 for(const [label,kind] of actions)buttons.append(action(label,()=>{menu.open=false;openMessageAction(kind,m)},kind==='delete'?'danger':'secondary'))
 menu.append(buttons);el.append(menu)
}
const actionLabels={schedule:'Schedule Telegram message',send_file:'Send file',archive:'Archive chat',unarchive:'Unarchive chat',send:'Send message',reply:'Reply to message',edit:'Edit your message',delete:'Delete your message',forward:'Forward message',react:'React to message',pin:'Pin message',unpin:'Unpin message',mark_read:'Mark chat as read'}
function openMessageAction(kind,m=null){
 if(!connected||!prefs.actionsEnabled||!selected||viewingBookmarks){toast('Enable message actions and select a conversation first.');return}
 const chat=rows.find(c=>c.chat_id===selected)
 if(!chat||m&&m.chat_id!==selected){toast('Conversation unavailable.');return}
 if(kind==='reply'&&chat.type==='channel'){toast('Channel comments are not supported.');return}
 messageDraft={kind,chat:{...chat},id:m?.id||0}
 $('messageActionTitle').textContent=actionLabels[kind]
 $('messageActionTarget').textContent='Telegram conversation: '+chat.title+' · '+chat.type
 $('messageActionPreview').textContent=m?'Message #'+m.id+' · '+String(m.text||'[Attachment]').slice(0,180):''
 show('messageActionPreview',!!m)
 const textNeeded=['send','reply','edit','schedule'].includes(kind);show('messageTextField',textNeeded||kind==='send_file');$('messageActionText').required=textNeeded;$('messageActionText').maxLength=kind==='send_file'?1024:4096;show('messageScheduleField',kind==='schedule');$('messageSchedule').required=kind==='schedule';$('messageSchedule').value='';show('messageFileField',kind==='send_file');$('messageFile').required=kind==='send_file';$('messageFile').value='';$('messageActionText').value=kind==='edit'?m.text:''
 show('messageDestinationField',kind==='forward');$('messageDestination').required=kind==='forward';options($('messageDestination'),[['','Choose destination'],...rows.filter(c=>c.chat_id!==chat.chat_id).map(c=>[c.chat_id,c.title+' · '+c.type])],'')
 show('messageScopeField',kind==='delete');options($('messageScope'),chat.type==='private'?[['everyone','Delete for everyone'],['me','Delete only for me']]:[['everyone','Delete for everyone']],'everyone')
 show('messageReactionField',kind==='react');$('messageReaction').value='👍'
 $('messageActionConfirm').checked=false;err('messageActionError','');$('messageActionSubmit').className=kind==='delete'?'danger wide':'primary wide';$('messageActionSubmit').textContent=actionLabels[kind]
 updateMessageWarning();$('messageActionDialog').showModal()
}
function updateMessageWarning(){
 if(!messageDraft)return
 const {kind,chat}=messageDraft
 const messages={schedule:'Telegram will send this message at the chosen time. Cancel scheduled messages in Telegram if needed.',send_file:'This uploads your selected file to the specified Telegram conversation as a document.',archive:'This moves the selected conversation to your Telegram archive.',unarchive:'This moves the selected conversation back to the main inbox.',send:'This sends a real Telegram message'+(chat.type==='channel'?' as a channel post, if Telegram allows it.':'.'),reply:'This sends a real reply in this conversation.',edit:'This changes the original message for participants.',delete:$('messageScope').value==='me'?'This removes the message from your own Telegram view. It may not be recoverable.':'This permanently deletes the message for everyone where Telegram permits it. It cannot be undone.',forward:'This sends a copy of the message via Telegram forwarding to the selected destination. Protected content cannot be forwarded.',react:'This updates your visible reaction to the message.',pin:chat.type==='private'?'This pins the message for you.':'This pins the message for the chat, visible to other participants if permitted.',unpin:chat.type==='private'?'This unpins the message for you.':'This unpins the message for the chat if permitted.',mark_read:'This marks the conversation as read in Telegram and may send read receipts.'}
 $('messageActionWarning').textContent=messages[kind]
}
$('composeMessage').onclick=()=>openMessageAction('send')
$('markChatRead').onclick=()=>openMessageAction('mark_read');$('scheduleMessage').onclick=()=>openMessageAction('schedule');$('attachMessage').onclick=()=>openMessageAction('send_file');$('archiveChat').onclick=()=>openMessageAction('archive');$('unarchiveChat').onclick=()=>openMessageAction('unarchive')
$('messageActionClose').onclick=()=>{if(!messageActionBusy)$('messageActionDialog').close()}
$('messageActionDialog').addEventListener('cancel',e=>{if(messageActionBusy)e.preventDefault()})
$('messageActionDialog').addEventListener('close',()=>{$('messageActionText').value='';messageDraft=null})
for(const id of ['messageDestination','messageScope','messageReaction','messageActionText','messageSchedule','messageFile'])$(id).addEventListener('input',()=>{$('messageActionConfirm').checked=false;updateMessageWarning()})
$('messageActionForm').onsubmit=async e=>{
 e.preventDefault();if(messageActionBusy||!messageDraft||!$('messageActionConfirm').checked)return
 const draft=messageDraft
 if(!prefs.actionsEnabled||selected!==draft.chat.chat_id){err('messageActionError','The selected conversation changed. Close and try again.');return}
 const args={action:draft.kind,chat_id:draft.chat.chat_id,id:draft.id,text:$('messageActionText').value,destination:$('messageDestination').value,scope:$('messageScope').value,emoji:$('messageReaction').value,confirmed:true}
 messageActionBusy=true;$('messageActionSubmit').disabled=true;err('messageActionError','')
 try{
  if(draft.kind==='schedule'){args.schedule=Math.floor(new Date($('messageSchedule').value).getTime()/1000);if(!Number.isSafeInteger(args.schedule)||args.schedule<Math.floor(Date.now()/1000)+60||args.schedule>Math.floor(Date.now()/1000)+30*86400)throw Error('Choose a time at least one minute and no more than 30 days away.')}
  if(draft.kind==='send_file'){const f=$('messageFile').files[0];if(!f||f.size>262144||f.size===0)throw Error('Choose a file up to 256 KiB.');const bytes=new Uint8Array(await f.arrayBuffer());let data='';for(let i=0;i<bytes.length;i+=8192)data+=String.fromCharCode(...bytes.subarray(i,i+8192));args.fileData=btoa(data);args.fileName=f.name}
  // Do not retry mutations on authentication/network errors.
  const result=await request('/api',{task:'message_action',args})
  if(!result.ok)throw Error('Telegram did not confirm the action.')
  $('messageActionDialog').close();toast(actionLabels[draft.kind]+' · completed')
  if(['mark_read','archive','unarchive'].includes(draft.kind))await run('inboxError',()=>loadChats(true))
  else if(selected===draft.chat.chat_id){isSearch=false;await run('inboxError',()=>loadMessages(true))}
 }catch(x){err('messageActionError',x.message+' Check Telegram before retrying.');$('messageActionConfirm').checked=false}
 finally{messageActionBusy=false;$('messageActionSubmit').disabled=false}
}

$('useAiDraft').onclick=()=>{
 const draft=$('providerOutput').textContent
 if(!draft||!selected||!prefs.actionsEnabled)return
 closePage('providerDialog');openMessageAction('send');$('messageActionText').value=draft.slice(0,4096);$('messageActionConfirm').checked=false
}
$('compareProviders').onclick=()=>providerWork(async()=>{
 const other=providerRows.find(p=>p.id!==providerId&&p.available&&p.configured),first=providerRows.find(p=>p.id===providerId&&p.available&&p.configured)
 if(!first||!other)throw Error('Connect at least two eligible providers first.')
 const context=$('providerContext').value,mode=$('providerMode').value,query=$('providerQuestion').value,language=$('providerLanguage').value
 if(!context.trim()||!$('providerConsent').checked)throw Error('Review the text and confirm the selected provider first.')
 if(!confirm('Send the same reviewed text and question to '+first.name+' AND '+other.name+'? Each uses your own provider quota.'))return
 $('providerConsent').checked=false;const out=$('compareOutput');out.replaceChildren()
 for(const p of [first,other]){
  const card=mk('div','studio-item');card.append(mk('strong','',p.name));out.append(card)
  try{const result=await api('external_ai',{provider:p.id,context,mode,query,language,reviewed:true,consent:true});card.append(mk('p','',result.text))}catch(x){card.append(mk('p','muted',x.message||'Unavailable'))}
 }
})

let activeWorkflow=null,workflowPreview=[],workflowMonitorBusy=false,workflowLastSeen=new Map()
function openAutomation(){
 if(!connected){toast('Connect Telegram first.');return}
 options($('workflowChat'),[['','Choose conversation'],...rows.map(c=>[c.chat_id,c.title])],selected)
 $('workflowForm').reset();if(selected)$('workflowChat').value=selected
 show('workflowResult',false);err('workflowError','');renderWorkflows();openPage('automationDialog')
}
function renderWorkflows(){
 const el=$('workflowList');el.replaceChildren()
 for(const w of prefs.workflows){
  const card=mk('div','studio-item');card.append(mk('strong','',w.name),mk('p','muted',(rows.find(c=>c.chat_id===w.chat)?.title||'Conversation')+' · '+w.keyword+' → '+w.kind+(w.monitor?' · visible-tab monitor':'')))
  const buttons=mk('div','row');buttons.append(action('Run now',()=>run('workflowError',()=>runWorkflow(w))),action('Remove',()=>{if(confirm('Remove this workflow?'))run('workflowError',async()=>{await persist({...prefs,workflows:prefs.workflows.filter(x=>x.id!==w.id)});renderWorkflows();show('workflowResult',false)})},'quiet'));card.append(buttons);el.append(card)
 }
 if(!el.children.length)el.append(mk('p','muted','No saved workflows.'))
 $('workflowSave').disabled=prefs.workflows.length>=8
}
$('navAutomation').onclick=$('overviewAutomation').onclick=openAutomation
$('automationClose').onclick=()=>closePage('automationDialog')
$('workflowForm').onsubmit=e=>{e.preventDefault();run('workflowError',async()=>{
 const w={id:'w-'+crypto.randomUUID(),name:$('workflowName').value,chat:$('workflowChat').value,keyword:$('workflowKeyword').value,kind:$('workflowKind').value,template:$('workflowTemplate').value,monitor:$('workflowMonitor').checked}
 const next=normalizePreferences({...prefs,workflows:[...prefs.workflows,w]});if(!next.workflows.some(x=>x.id===w.id))throw Error('Choose a chat, enter a name and keyword. Maximum eight workflows.')
 await persist(next);$('workflowForm').reset();renderWorkflows();toast('Workflow saved')
})}
async function runWorkflow(w){
 const messages=await api('read_messages',{chat_id:w.chat,limit:30})
 activeWorkflow=w;workflowPreview=workflowMatches(w,messages);$('workflowMatches').textContent=workflowPreview.length+' matching messages in the latest 30 loaded.'
 $('workflowText').textContent=workflowPreview.map(m=>new Date(m.date*1000).toLocaleString()+' — '+m.text).join('\n\n')||'No matching messages.'
 show('workflowNext',workflowPreview.length>0&&['draft','task','calendar'].includes(w.kind));show('workflowExport',workflowPreview.length>0);show('workflowResult')
}
$('workflowExport').onclick=()=>saveFile('telemind-workflow-report.txt',$('workflowText').textContent,'text/plain;charset=utf-8')
$('workflowNext').onclick=()=>{
 const w=activeWorkflow;if(!w||!workflowPreview.length)return
 const first=workflowPreview[0];closePage('automationDialog')
 if(w.kind==='calendar'){openCalendar(w.template||w.name,first.text.slice(0,500));return}
 if(w.kind==='task'){openStudio('task',first);$('studioText').value=(w.template||first.text).slice(0,220);return}
 if(w.kind==='draft'){
  if(selected!==w.chat){toast('Open the workflow’s conversation first, then run the workflow again.');return}
  if(!prefs.actionsEnabled){toast('Enable message actions in Settings first.');return}
  if(rows.find(c=>c.chat_id===w.chat)?.type==='channel'){toast('Channel comments are not supported.');return}
  openMessageAction('reply',first);$('messageActionText').value=w.template||'';$('messageActionConfirm').checked=false
 }
}
setInterval(async()=>{
 if(document.hidden||workflowMonitorBusy||!connected||!selected||viewingBookmarks)return
 const rules=prefs.workflows.filter(w=>w.monitor&&w.chat===selected);if(!rules.length)return
 workflowMonitorBusy=true;const chat=selected
 try{
  const msgs=await api('read_messages',{chat_id:chat,limit:15})
  if(chat!==selected||!Array.isArray(msgs))return
  for(const w of rules){
   const hits=workflowMatches(w,msgs),last=workflowLastSeen.get(w.id)||0,highest=Math.max(last,...hits.map(m=>m.id))
   if(last&&highest>last)toast('Workflow: '+w.name+' — new match. Open Automation Studio to review.')
   workflowLastSeen.set(w.id,Math.max(highest,...msgs.map(m=>m.id),0))
  }
 }catch{}finally{workflowMonitorBusy=false}
},120000)
function openCalendar(title='',description=''){
 $('eventTitle').value=title.slice(0,100);$('eventDescription').value=description.slice(0,500);$('eventStart').value='';$('eventEnd').value='';err('calendarError','');openPage('calendarDialog')
}
$('overviewCalendar').onclick=()=>openCalendar()
$('calendarClose').onclick=()=>closePage('calendarDialog')
$('calendarForm').onsubmit=e=>{e.preventDefault();run('calendarError',async()=>{
 const data=calendarFile({title:$('eventTitle').value,start:$('eventStart').value,end:$('eventEnd').value,description:$('eventDescription').value,uid:crypto.randomUUID()})
 saveFile('telemind-event.ics',data,'text/calendar;charset=utf-8');closePage('calendarDialog');toast('Calendar event exported')
})}

let unifiedRows=[]
function openUnified(){$('unifiedQuery').value='';unifiedRows=[];err('unifiedError','');renderUnified();openPage('unifiedDialog')}
$('unifiedInbox').onclick=openUnified
$('unifiedClose').onclick=()=>closePage('unifiedDialog')
$('unifiedQuery').oninput=renderUnified
function renderUnified(){
 const el=$('unifiedList'),q=$('unifiedQuery').value.toLocaleLowerCase();el.replaceChildren()
 for(const c of unifiedRows.filter(c=>c.title.toLocaleLowerCase().includes(q)||c.workspaceName.toLocaleLowerCase().includes(q))){
  const card=mk('div','studio-item');card.append(mk('strong','',c.title),mk('p','muted',c.workspaceName+' · '+c.type+' · '+(c.unread||0)+' unread'),action('Open workspace',()=>{if(c.workspace===accountId){closePage('unifiedDialog');showInbox();setView('all');$('chatFilter').value=c.title;renderChats();const b=Array.from($('chats').querySelectorAll('.chat'));const f=filterChats(rows,prefs,'all',c.title);b[f.findIndex(x=>x.chat_id===c.chat_id)]?.click()}else chooseAccount(c.workspace)}));el.append(card)
 }
 if(!el.children.length)el.append(mk('p','muted','Load workspaces or change your search.'))
}
$('unifiedLoad').onclick=async()=>{
 $('unifiedLoad').disabled=true;err('unifiedError','');unifiedRows=[];let unavailable=0
 try{for(const a of accountList){
  try{const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token,'X-Inbox-Account':a.id,'X-Inbox-Profile':'default'},body:JSON.stringify({task:'list_chats',args:{type:'all',limit:30,offset:0}})});const data=await response.json();if(!response.ok||!Array.isArray(data)){unavailable++;continue}unifiedRows.push(...data.map(c=>({...c,workspace:a.id,workspaceName:a.name})))}catch{unavailable++}
  renderUnified()
 }
 if(unavailable)err('unifiedError',unavailable+' workspace(s) unavailable or disconnected.')
 }finally{$('unifiedLoad').disabled=false}
}
function renderAgentOptions(){
 options($('providerAgent'),[['','No preset'],...prefs.agents.filter(a=>!a.chat||a.chat===selected).map(a=>[a.id,a.name])],'')
}
$('providerAgent').onchange=()=>{
 const a=prefs.agents.find(a=>a.id===$('providerAgent').value)
 if(a){$('providerQuestion').value=a.instructions;$('providerConsent').checked=false}
}
function renderAgents(){
 const el=$('agentsList');el.replaceChildren()
 for(const a of prefs.agents){const card=mk('div','studio-item');card.append(mk('strong','',a.name),mk('p','muted',a.instructions),action('Remove',()=>{if(confirm('Remove this agent preset?'))run('agentsError',async()=>{await persist({...prefs,agents:prefs.agents.filter(x=>x.id!==a.id)});renderAgents();renderAgentOptions()})},'quiet'));el.append(card)}
 $('agentSave').disabled=prefs.agents.length>=6
}
$('manageAgents').onclick=()=>{$('agentForm').reset();$('agentChat').disabled=!selected;err('agentsError','');renderAgents();openPage('agentsDialog')}
$('agentsClose').onclick=()=>closePage('agentsDialog')
$('agentForm').onsubmit=e=>{e.preventDefault();run('agentsError',async()=>{
 const a={id:'a-'+crypto.randomUUID(),name:$('agentName').value,instructions:$('agentInstructions').value,chat:$('agentChat').checked?selected:''}
 const next=normalizePreferences({...prefs,agents:[...prefs.agents,a]});if(!next.agents.some(x=>x.id===a.id))throw Error('Enter a name and instructions. Maximum six presets.')
 await persist(next);$('agentForm').reset();renderAgents();renderAgentOptions();toast('Agent preset saved')
})}

// 7.1 UX: categorized settings, Copilot tabs and a compact mobile tool drawer.
function setSettingsPane(name){
 for(const el of $('settings').querySelectorAll('[data-setting-pane]'))el.hidden=el.dataset.settingPane!==name
 for(const b of $('settingsTabs').querySelectorAll('button')){const on=b.dataset.setting===name;b.classList.toggle('active',on);b.setAttribute('role','tab');b.setAttribute('aria-selected',String(on))}
 show('saveSettings',name!=='security')
}
$('settingsTabs').onclick=e=>{const b=e.target.closest('button[data-setting]');if(b)setSettingsPane(b.dataset.setting)}
function setProviderPane(name){
 show('providerConnectPane',name==='connect');show('providerAnalyzePane',name==='analyze')
 for(const b of $('providerTabs').querySelectorAll('button')){const on=b.dataset.providerPane===name;b.classList.toggle('active',on);b.setAttribute('role','tab');b.setAttribute('aria-selected',String(on))}
}
$('providerTabs').onclick=e=>{const b=e.target.closest('button[data-provider-pane]');if(b&&!providerBusy)setProviderPane(b.dataset.providerPane)}
$('navMore').onclick=()=>{
 const menu=$('mobileMoreMenu');menu.replaceChildren()
 for(const id of ['navFav','navBookmarks','navStudio','navAutomation','navBots','navMcp','navActivity','navSettings']){
  const target=$(id)
  const b=action(target.querySelector('b').textContent,()=>{closePage('mobileMoreDialog');target.click()})
  b.prepend(mk('span','mobile-tool-symbol',target.querySelector('span').textContent));menu.append(b)
 }
 menu.append(action('Unified inbox',()=>{closePage('mobileMoreDialog');openUnified()}),action('Calendar event',()=>{closePage('mobileMoreDialog');openCalendar()}))
 openPage('mobileMoreDialog')
}
$('mobileMoreClose').onclick=()=>closePage('mobileMoreDialog')
for(const el of document.querySelectorAll('.workspace-menu-pop button,.chat-actions-pop button'))el.addEventListener('click',()=>{el.closest('details').open=false})
// Bot Studio remains independent from MTProto connection state.
let botPane='inbox',botRows=[],botID='',botSelected='',botData={chats:[],messages:[],stats:{},rules:[]},botBusy=false
const botOAuth=location.pathname==='/bot-authorize'
function botTab(name){botPane=name;
 for(const b of $('botTabs').querySelectorAll('button'))b.classList.toggle('active',b.dataset.botTab===name)
 for(const p of $('botWorkspace').querySelectorAll('[data-bot-pane]'))p.hidden=p.dataset.botPane!==name||botOAuth
}
async function botRun(fn){if(botBusy)return;botBusy=true;err('botError','');try{await fn()}catch(x){err('botError',x.message||'Bot request failed.')}finally{botBusy=false}}
function botCall(task,args={}){return api(task,{bot_id:botID,...args})}
function botMessageNotice(s){$('botNotice').textContent=s;show('botNotice',!!s)}
function paintBot(){
 const chat=botData.chats.find(x=>x.chat_id===botSelected)
 const filter=$('botChatFilter').value.toLowerCase()
 $('botChats').replaceChildren(...botData.chats.filter(x=>x.title.toLowerCase().includes(filter)).map(x=>{const b=action(x.title+' · '+x.type,()=>botRun(async()=>{botSelected=x.chat_id;$('botInboxGrid').dataset.mobilePane='messages';await refreshBot()}));b.classList.toggle('active',x.chat_id===botSelected);return b}))
 if(!$('botChats').children.length)$('botChats').append(mk('p','bot-empty-list',filter?'No matching conversations.':'New bot chats will appear here.'));
 $('botChatTitle').textContent=chat?.title||'Select a conversation'
 const messages=botData.messages.filter(x=>x.chat_id===botSelected)
 $('botMessages').replaceChildren(...messages.map(x=>{const e=mk('article','message'+(x.kind==='sent'?' outgoing':''));e.append(mk('time','',new Date(x.date*1000).toLocaleString()+' · '+x.kind+' · #'+x.id),mk('div','',x.text|| (x.media?'Attachment (metadata only)':'No text')));return e}))
 if(!messages.length)$('botMessages').append(mk('p','muted','New updates will appear here after the bot receives them.'))
 show('botMessageForm',!!chat&&!botOAuth)
 show('botFileFields',$('botAction').value==='send_file');show('botTargetField',['reply','edit','delete'].includes($('botAction').value));const choices=messages.filter(x=>['edit','delete'].includes($('botAction').value)?x.kind==='sent':true)
 options($('botMessageId'),choices.map(x=>[String(x.id),'#'+x.id+' '+x.text.slice(0,50)]),String(choices[0]?.id||''))
 $('botMetrics').replaceChildren(...[['Received updates',botData.stats.updates],['Sent messages',botData.stats.sent],['Conversations',botData.stats.chats]].map(([label,n])=>{const d=mk('div','metric');d.append(mk('span','',label),mk('strong','',String(n??0)));return d}))
 $('botRuleText').value=botData.rules.map(x=>x.keyword+' | '+x.draft).join('\n')
 const scope=$('botScopeChats');scope.replaceChildren(...botData.chats.map(x=>{const l=mk('label','');const c=document.createElement('input');c.type='checkbox';c.value=x.chat_id;l.append(c,mk('span','',x.title+' · '+x.type));return l}))
}
async function refreshBot(){if(!botID){show('botWorkspace',false);return}const d=await botCall('bot_inbox',{chat_id:botSelected});botData=d;show('botWorkspace');paintBot();show('botOAuthPane',botOAuth);show('botTabs',!botOAuth);botTab(botPane)}
async function listBots(){botRows=await botCall('bot_list');if(!botRows.some(x=>x.id===botID))botID=botRows[0]?.id||'';options($('botSelect'),botRows.map(x=>[x.id,'@'+x.username]),botID);show('botConnectForm',!botRows.length&&!botOAuth);if(botOAuth&&!botRows.length)botMessageNotice('Connect a bot from the main website before authorizing ChatGPT.');await refreshBot()}
function setWorkspaceMode(mode){
 const bots=mode==='bots';$('app').dataset.mode=mode
 show('botStudio',bots);show('connect',!bots&&!connected);show('inbox',!bots&&connected&&location.pathname!=='/authorize');show('consent',!bots&&connected&&location.pathname==='/authorize')
 $('personalModeBtn').classList.toggle('active',!bots);$('botStudioBtn').classList.toggle('active',bots)
 $('personalModeBtn').setAttribute('aria-pressed',String(!bots));$('botStudioBtn').setAttribute('aria-pressed',String(bots))
 $('workspaceTitle').textContent=bots?'Bot workspace':connected?'Inbox':'Connect Telegram'
 show('mcpInfo',!bots&&connected&&location.pathname!=='/authorize')
 if(botOAuth){$('app').dataset.oauth='bot';show('personalModeBtn',false);show('botStudioBtn',false)}
}
function openBotStudio(){
 setWorkspaceMode('bots');$('botMcpUrl').value=location.origin+'/bot-mcp';show('botAdd',!botOAuth);show('botClose',!botOAuth);botRun(listBots)
}
$('botStudioBtn').onclick=openBotStudio;$('navBots').onclick=openBotStudio
$('personalModeBtn').onclick=$('botClose').onclick=()=>{if(!botOAuth){setWorkspaceMode('personal');if(connected)showInbox()}}
$('botBack').onclick=()=>{$('botInboxGrid').dataset.mobilePane='chats'}
$('botAdd').onclick=()=>show('botConnectForm',$('botConnectForm').hidden)
$('botSelect').onchange=()=>botRun(async()=>{botID=$('botSelect').value;botSelected='';botPane='inbox';$('botInboxGrid').dataset.mobilePane='chats';botMessageNotice('');await refreshBot()})
$('botRefresh').onclick=()=>botRun(refreshBot);$('botChatFilter').oninput=paintBot;$('botAction').onchange=paintBot
$('botTabs').onclick=e=>{const b=e.target.closest('[data-bot-tab]');if(b)botTab(b.dataset.botTab)}
$('botConnectForm').onsubmit=e=>{e.preventDefault();botRun(async()=>{const token=$('botToken').value;$('botToken').value='';try{const d=await botCall('bot_connect',{token,confirm:$('botOwnerConfirm').checked});botID=d.id;botSelected='';show('botConnectForm',false);botMessageNotice('Bot connected. Send it a message in Telegram to begin.')}finally{$('botOwnerConfirm').checked=false;await listBots()}})}
function botLines(id,keys){return $(id).value.split('\n').filter(x=>x.trim()).map(line=>{const [key,...rest]=line.split('|');return {[keys[0]]:key.trim(),[keys[1]]:rest.join('|').trim()}})}
$('botMessageForm').onsubmit=e=>{e.preventDefault();botRun(async()=>{const actionName=$('botAction').value,chat=botData.chats.find(x=>x.chat_id===botSelected);if(!chat||!confirm(actionName+' in '+chat.title+' as this bot?'))return;const keyboard=botLines('botKeyboard',['text','callback_data']).map(b=>[b]);let fileArgs={};if(actionName==='send_file'){const f=$('botFile').files[0];if(!f||f.size>262144||!f.size)throw Error('Choose a file up to 256 KiB.');const bytes=new Uint8Array(await f.arrayBuffer());let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);fileArgs={file_data:btoa(binary),file_name:f.name,file_kind:$('botFileKind').value}}const result=await botCall('bot_action',{...fileArgs,chat_id:botSelected,action:actionName,text:$('botMessageText').value,message_id:$('botMessageId').value,keyboard:keyboard.length?keyboard:undefined,confirm:true});$('botMessageText').value='';$('botKeyboard').value='';$('botFile').value='';botMessageNotice(result.warning||'Telegram confirmed the action.');await refreshBot()})}
$('botCommandLoad').onclick=()=>botRun(async()=>{$('botCommandText').value=(await botCall('bot_commands_get')).map(x=>x.command+' | '+x.description).join('\n')})
$('botCommandSave').onclick=()=>botRun(async()=>{if(!confirm('Replace the default command list for this bot?'))return;await botCall('bot_commands_save',{commands:botLines('botCommandText',['command','description']),confirm:true});botMessageNotice('Commands saved.')})
$('botRuleSave').onclick=()=>botRun(async()=>{const d=await botCall('bot_rules',{rules:botLines('botRuleText',['keyword','draft'])});botData.rules=d.rules;botMessageNotice('Draft rules saved.')})
$('botRuleRun').onclick=()=>{const match=botData.rules.find(r=>botData.messages.some(m=>m.chat_id===botSelected&&m.kind!=='sent'&&m.text.toLowerCase().includes(r.keyword.toLowerCase())));$('botRuleResult').textContent=match?'Draft: '+match.draft:'No matching rule in the selected chat.';show('botRuleResult');if(match)$('botMessageText').value=match.draft}
$('botHookCheck').onclick=()=>botRun(async()=>{const d=await botCall('bot_webhook');$('botHookState').textContent=d.active?'Connected · '+d.pending+' pending':d.other?'Another service owns the webhook.':'Webhook not connected.'})
$('botHookRepair').onclick=()=>botRun(async()=>{if(!confirm('Register TeleMind webhook for this bot? Existing third-party webhooks will not be replaced.'))return;await botCall('bot_repair',{confirm:true});botMessageNotice('Webhook registered.')})
$('botDisconnect').onclick=()=>botRun(async()=>{if(!confirm('Disconnect this bot, remove its TeleMind webhook and permanently delete its stored history?'))return;await botCall('bot_disconnect',{confirm:true});botID='';botSelected='';botMessageNotice('Bot disconnected.');await listBots()})
$('botMcpCopy').onclick=()=>navigator.clipboard.writeText($('botMcpUrl').value).then(()=>botMessageNotice('Endpoint copied.'))
$('botMcpRevoke').onclick=()=>botRun(async()=>{await botCall('bot_mcp_revoke');botMessageNotice('Bot MCP access revoked.')})
$('botAuthorize').onclick=()=>botRun(async()=>{const chats=[...$('botScopeChats').querySelectorAll('input:checked')].map(x=>x.value);if(!chats.length)throw Error('Select at least one chat.');const d=await botCall('bot_mcp_config',{...Object.fromEntries(new URLSearchParams(location.search)),chats,tools:['bot_list_chats','bot_read_messages','bot_search_messages',...($('botMcpAnalytics').checked?['bot_get_analytics']:[]),...($('botMcpIdentity').checked?['bot_list_bots']:[])],confirm:true});location.assign(d.url)})
$('botDraft').onclick=()=>botRun(async()=>{const providers=(await api('get_ai_providers')).filter(x=>x.configured&&x.available);if(!providers.length){await openProviders();return}options($('botAIProvider'),providers.map(x=>[x.id,x.name]),providers[0].id);$('botAIContext').value=botData.messages.filter(x=>x.chat_id===botSelected).slice(0,10).reverse().map(x=>x.text).join('\n').slice(0,6000);$('botAIConsent').checked=false;err('botAIError','');openPage('botAIDialog')})
$('botAIClose').onclick=()=>closePage('botAIDialog')
$('botAIGenerate').onclick=()=>run('botAIError',async()=>{if(!$('botAIConsent').checked)throw Error('Review and approve the text first.');$('botAIGenerate').disabled=true;try{const d=await api('external_ai',{provider:$('botAIProvider').value,mode:'reply',context:$('botAIContext').value,reviewed:true,consent:true});$('botMessageText').value=String(d.text||'').slice(0,2500);closePage('botAIDialog');botMessageNotice('Draft ready. Review it before sending.')}finally{$('botAIGenerate').disabled=false}})

$('botForget').onclick=()=>botRun(async()=>{if(!confirm('Permanently delete this bot’s local token and history only? If its old webhook is still registered, remove it in Telegram or revoke the token in BotFather.'))return;await botCall('bot_forget',{confirm:true});botID='';botSelected='';await listBots()})


// Full document-flow workspace pages. Context-specific routes require a fresh selection.
const pageRoutes=Object.fromEntries(Array.from(document.querySelectorAll('[data-route]'),el=>[el.dataset.route,el.id]))
const publicPages=new Set(['demoDialog','helpDialog'])
const contextualPages=new Set(['mediaDialog','exportDialog','botAIDialog','collectionDialog','agentsDialog'])
let activePage='',pageTrail=[],pageBase='',pageScroll=0,restoringPage=false
const isPageOpen=id=>activePage===id
function pageAllowed(id){return publicPages.has(id)||(!!session.access_token&&!!accountEmail&&(location.pathname==='/'||(location.pathname==='/authorize'&&id==='permissions'))&&(id!=='admin'||!$('adminBtn').hidden))}
function routeHash(id){return id?'#/page/'+$(id).dataset.route:''}
function updatePageURL(id,replace=false){if(location.pathname!=='/')return;const url=location.pathname+location.search+routeHash(id);if(location.hash!==routeHash(id))history[replace?'replaceState':'pushState']({workspacePage:id},'',url)}
function showPage(id,{focus=true}={}){
 if(activePage&&activePage!==id){const before=activePage;show(before,false);activePage='';if(before==='mediaDialog')$(before).dispatchEvent(new Event('close'))}
 if(!id){show('pageShell',false);if(pageBase)show(pageBase,true);activePage='';document.title='TeleMind | Telegram workspace';if(focus)window.scrollTo(0,pageScroll);return}
 if(!activePage&&!pageBase){pageBase=$('app').hidden?'landing':'app';pageScroll=window.scrollY}
 show(pageBase,false);activePage=id;show('pageShell');show(id)
 const heading=$(id).querySelector('h2');$('pageBreadcrumb').textContent=heading?.textContent||'Workspace page'
 document.title=$('pageBreadcrumb').textContent+' | TeleMind'
 $('pageHome').textContent=pageBase==='app'?'← Workspace':'← Home'
 show('pageLinks',pageBase==='app'&&location.pathname==='/')
 for(const b of $('pageLinks').querySelectorAll('[data-page-link]')){const current=b.dataset.pageLink===$(id).dataset.route;b.classList.toggle('active',current);if(current)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');b.hidden=b.dataset.pageLink==='mcp'&&!connected}
 if(focus){window.scrollTo(0,0);heading?.setAttribute('tabindex','-1');heading?.focus({preventScroll:true})}
}
function openPage(id){if(!pageAllowed(id))return;if(activePage===id)return;if(activePage)pageTrail.push(activePage);else if(!pageBase){pageBase=$('app').hidden?'landing':'app';pageScroll=window.scrollY}showPage(id);updatePageURL(id,restoringPage)}
function closePage(id){if(activePage!==id)return;const prev=pageTrail.pop()||'';showPage(prev);updatePageURL(prev,true);if(!prev){pageBase='';pageTrail=[]}}
function returnWorkspace(){if(activePage){pageTrail=[];showPage('');pageBase='';updatePageURL('',true)}}
const routeOpeners={settings:()=>$('settingsBtn').click(),mcp:()=>run('inboxError',openAccess),admin:()=>$('adminBtn').click(),activity:()=>$('activityBtn').click(),assistant:()=>$('aiBtn').click(),studio:()=>openStudio(),preview:()=>$('demoBtn').click(),help:openHelp,providers:openProviders,automation:openAutomation,unified:openUnified,calendar:()=>openCalendar(),tools:()=>$('navMore').click()}
async function restorePageFromURL(){
 const route=location.hash.match(/^#\/page\/([a-z-]+)$/)?.[1],id=pageRoutes[route]
 if(!id){returnWorkspace();return}
 if(!pageAllowed(id)||(!publicPages.has(id)&&$('app').hidden&&!activePage))return
 if(activePage===id)return
 // Contextual forms cannot be safely reconstructed after a reload.
 if(contextualPages.has(id)||!routeOpeners[route]){returnWorkspace();updatePageURL('',true);return}
 if(activePage){pageTrail=[];showPage('');pageBase=''}
 restoringPage=true
 try{await routeOpeners[route]()}finally{restoringPage=false}
}
$('pageHome').onclick=returnWorkspace
$('pageLinks').onclick=e=>{const b=e.target.closest('[data-page-link]');if(!b||b.classList.contains('active'))return;returnWorkspace();routeOpeners[b.dataset.pageLink]?.()}
window.addEventListener('popstate',()=>{restorePageFromURL()})
// Public links never authenticate or expose account data.
if(!session.access_token&&/^#\/page\/(preview|help)$/.test(location.hash))restorePageFromURL()


// MCP Pro control center
function updateMcpMetrics(){ $('mcpToolMetric').textContent=[...$('permissionForm').querySelectorAll('#toolList,#toolRead,#toolSearch,#mcpAdvancedTools input')].filter(i=>i.checked).length;$('mcpChatMetric').textContent=$('accessMode').value==='all'?'All':accessDraft.size}
function renderMcpTools(){
 const container=$('mcpAdvancedTools');container.replaceChildren();show('mcpPlayResult',false)
 for(const t of advancedTools){const l=mk('label','mcp-tool-card'),i=document.createElement('input');i.type='checkbox';i.value=t.name;i.checked=access.tools.includes(t.name);const info=mk('span','');info.append(mk('strong','',t.name.replaceAll('_',' ')),mk('small','muted',t.description));l.append(i,info);container.append(l)}
 options($('mcpPlayTool'),[...oldToolNames.map(n=>[n,n]),...advancedTools.map(t=>[t.name,t.name])],'list_chats')
 $('mcpPersonalEndpoint').value=location.origin+'/mcp';$('mcpBotEndpoint').value=location.origin+'/bot-mcp';updateMcpMetrics()
}
function setMcpPane(name){for(const el of $('permissions').querySelectorAll('[data-mcp-pane]'))el.hidden=el.dataset.mcpPane!==name;for(const b of $('mcpTabs').querySelectorAll('button'))b.classList.toggle('active',b.dataset.mcpTab===name)}
$('mcpTabs').onclick=e=>{const b=e.target.closest('[data-mcp-tab]');if(b)setMcpPane(b.dataset.mcpTab)}
$('permissionForm').addEventListener('change',updateMcpMetrics)
$('mcpCopyPersonal').onclick=()=>navigator.clipboard.writeText($('mcpPersonalEndpoint').value).then(()=>toast('Personal MCP endpoint copied'))
$('mcpCopyBot').onclick=()=>navigator.clipboard.writeText($('mcpBotEndpoint').value).then(()=>toast('Bot MCP endpoint copied'))
async function loadMcpEvents(){try{const events=(await api('get_activity')).filter(e=>e.action?.startsWith('MCP')||e.action?.startsWith('Blocked ')||oldToolNames.includes(e.action)||advancedTools.some(t=>t.name===e.action));$('mcpEventsMetric').textContent=events.length;const target=$('mcpEventsList');target.replaceChildren();for(const e of events){const item=mk('div','studio-item');item.append(mk('strong','',e.action),mk('p','muted',new Date(e.at).toLocaleString()+(e.chat_id?' · chat '+e.chat_id:'')));target.append(item)}if(!events.length)target.append(mk('p','muted','No recent MCP events.'))}catch{$('mcpEventsMetric').textContent='—'}}
$('mcpRefreshEvents').onclick=loadMcpEvents
$('mcpPlayRun').onclick=()=>run('mcpPlayError',async()=>{let args;try{args=JSON.parse($('mcpPlayArgs').value)}catch{throw Error('Enter valid JSON arguments.')}const out=await api('mcp_playground',{tool:$('mcpPlayTool').value,arguments:args});$('mcpPlayResult').textContent=JSON.stringify(out,null,2);show('mcpPlayResult')})

for(const [name,prompt] of [['Daily digest','Use TeleMind to summarize recent messages from my authorized chats. Include important dates and distinguish facts from claims.'],['Study announcements','Use TeleMind to find recent university announcements and exam deadlines in my authorized chats. Cite the chat and message IDs.'],['Find PDFs','Use TeleMind to list document messages in my selected chat. Identify PDFs if the message provides enough information.'],['Translate','Use TeleMind to read the selected conversation and translate the selected messages into English.'],['Reply draft','Use TeleMind to retrieve recent context and draft a reply for me to review. Do not send it.'],['Bot report','Use TeleMind Bot Studio to summarize retained activity from a selected authorized bot chat.']]){
 const b=action('Copy prompt',()=>navigator.clipboard.writeText(prompt).then(()=>toast('Prompt copied')));const card=mk('div','studio-item');card.append(mk('strong','',name),mk('p','muted',prompt),b);$('mcpRecipes').append(card)
}
