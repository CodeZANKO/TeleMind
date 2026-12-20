import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import worker from './out.mjs'
import {normalizeUpdate,parseKeyboard,parseCommands,scopedBotRead} from './bot-studio.js'
const o='https://example.test',env={SUPABASE_URL:'https://db.test',SUPABASE_KEY:'publishable',VAULT_KEY:randomBytes(32).toString('base64url')}
const bots=new Map(),events=new Map(),calls=[]
const JWT=id=>['e30',Buffer.from(JSON.stringify({sub:id,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),'test'].join('.')
const alice=JWT('alice'),bob=JWT('bob'),fake='123456789:A'.padEnd(40,'a')
let hook='',secret='',existing=false
const old=globalThis.fetch
globalThis.fetch=async(url,opt={})=>{
 const u=new URL(url),auth=opt.headers?.Authorization?.slice(7),owner=auth===alice?'alice':auth===bob?'bob':null,body=opt.body?JSON.parse(opt.body):undefined,method=opt.method
 if(u.hostname==='api.telegram.org'){
  assert.ok(u.pathname.startsWith('/bot'+fake+'/'));const name=u.pathname.split('/').pop();calls.push([name,body])
  if(name==='getMe')return Response.json({ok:true,result:{id:123456789,is_bot:true,username:'TestBot'}})
  if(name==='getWebhookInfo')return Response.json({ok:true,result:{url:existing?'https://another.test/hook':hook,pending_update_count:0}})
  if(name==='setWebhook'){hook=body.url;secret=body.secret_token;return Response.json({ok:true,result:true})}
  if(name==='sendMessage')return Response.json({ok:true,result:{message_id:12,date:Math.floor(Date.now()/1000)}})
  if(name==='deleteWebhook'){hook='';return Response.json({ok:true,result:true})}
  if(name==='setMyCommands'||name==='deleteMessage')return Response.json({ok:true,result:true})
  throw Error('unexpected Telegram call '+name)
 }
 if(u.pathname==='/auth/v1/user')return Response.json(owner?{id:owner,email:owner+'@example.test',email_confirmed_at:'2026-12-20'}:{},{status:owner?200:401})
 if(u.pathname.includes('telegram_vault'))return Response.json([])
 if(u.pathname.endsWith('/rpc/telemind_bot_ingest')){
  const row=bots.get(body.p_bot);if(!row||row.hook_hash!==body.p_hash)return Response.json(false)
  const k=body.p_bot+':'+body.p_event
  if(!events.has(k))events.set(k,{bot_id:body.p_bot,event_id:body.p_event,chat_id:body.p_chat,ciphertext:body.p_cipher,received_at:new Date().toISOString()})
  return Response.json(true)
 }
 if(u.pathname.endsWith('/telemind_bots')){
  const id=u.searchParams.get('id')?.slice(3),rows=[...bots.values()].filter(x=>x.user_id===owner&&(!id||x.id===id)&&(!u.searchParams.has('mcp_nonce')||x.mcp_nonce===u.searchParams.get('mcp_nonce').slice(3)))
  if(method==='GET')return Response.json(rows)
  if(method==='POST'){assert.equal(body.user_id,owner);bots.set(body.id,{...body,mcp_nonce:'',mcp_grant:'',settings:''});return new Response(null,{status:201})}
  if(method==='PATCH'){rows.forEach(x=>Object.assign(x,body));return Response.json(rows)}
  if(method==='DELETE'){rows.forEach(x=>bots.delete(x.id));return new Response(null,{status:204})}
 }
 if(u.pathname.endsWith('/telemind_bot_events')){
  const id=u.searchParams.get('bot_id')?.slice(3)||body?.bot_id
  assert.equal(bots.get(id)?.user_id,owner)
  if(method==='GET')return Response.json(u.searchParams.has('offset')?[]:[...events.values()].filter(x=>x.bot_id===id).reverse())
  if(method==='POST'){events.set(body.bot_id+':'+body.event_id,{...body,received_at:new Date().toISOString()});return new Response(null,{status:201})}
 }
 throw Error('unexpected endpoint')
}
const call=(path,body,token=alice,headers={})=>worker.fetch(new Request(o+path,{method:'POST',headers:{origin:o,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers},body:JSON.stringify(body)}),env)
const api=(task,args={},token=alice)=>call('/api',{task,args},token)
try{
 assert.equal((await api('bot_list',{},null)).status,401)
 existing=true;assert.equal((await api('bot_connect',{token:fake,confirm:true})).status,400);assert.equal(bots.size,0);existing=false
 assert.equal((await api('bot_connect',{token:fake,confirm:false})).status,400)
 const result=await api('bot_connect',{token:fake,confirm:true});assert.equal(result.status,200);const {id}=await result.json()
 assert.ok(!JSON.stringify(bots.get(id)).includes(fake));assert.ok(!JSON.stringify(bots.get(id)).includes(secret));assert.ok(!JSON.stringify(await (await api('bot_list')).json()).includes('credential'))
 assert.deepEqual(await (await api('bot_list',{},bob)).json(),[]);assert.equal((await api('bot_inbox',{bot_id:id},bob)).status,400)
 const update={update_id:1,message:{message_id:2,chat:{id:42,type:'private',first_name:'Sample'},date:Math.floor(Date.now()/1000),text:'Secret synthetic message'}}
 assert.equal((await call('/bot-hook/'+id,update,null,{'X-Telegram-Bot-Api-Secret-Token':'A'.repeat(43)})).status,403)
 assert.equal((await call('/bot-hook/'+id,update,null,{'X-Telegram-Bot-Api-Secret-Token':secret})).status,200)
 await call('/bot-hook/'+id,update,null,{'X-Telegram-Bot-Api-Secret-Token':secret});assert.equal(events.size,1);assert.ok(!JSON.stringify([...events.values()]).includes(update.message.text))
 const inbox=await (await api('bot_inbox',{bot_id:id})).json();assert.equal(inbox.messages[0].text,update.message.text)
 assert.equal((await api('bot_action',{bot_id:id,action:'send',chat_id:'43',text:'test',confirm:true})).status,400)
 assert.equal((await api('bot_action',{bot_id:id,action:'send',chat_id:'42',text:'test',confirm:false})).status,400)
 assert.equal((await api('bot_action',{bot_id:id,action:'delete',chat_id:'42',message_id:2,confirm:true})).status,400)
 assert.equal((await api('bot_action',{bot_id:id,action:'reply',chat_id:'42',message_id:2,text:'test',keyboard:[[{text:'OK',callback_data:'ok'}]],confirm:true})).status,200)
 assert.equal((await api('bot_commands_save',{bot_id:id,commands:[{command:'start',description:'Start'}],confirm:true})).status,200)
 // Independent OAuth + PKCE: explicit bot and chat, replay denial, revoke and no write tools.
 const redirect='https://chatgpt.com/connector_platform_oauth_redirect',digest=x=>createHash('sha256').update(x).digest('base64url'),verifier='x'.repeat(43)
 const args={bot_id:id,chats:['42'],confirm:true,redirect_uri:redirect,client_id:digest(redirect),code_challenge_method:'S256',code_challenge:digest(verifier),response_type:'code',resource:o+'/bot-mcp',state:'test'}
 const auth=await api('bot_mcp_config',args);assert.equal(auth.status,200);const code=new URL((await auth.json()).url).searchParams.get('code')
 const exchange=()=>worker.fetch(new Request(o+'/bot-token',{method:'POST',body:new URLSearchParams({code,grant_type:'authorization_code',client_id:args.client_id,redirect_uri:redirect,code_verifier:verifier})}),env)
 const exchangeRes=await exchange();assert.equal(exchangeRes.status,200);const access=(await exchangeRes.json()).access_token
 assert.equal((await exchange()).status,400)
 const mcp=(name,args)=>call('/bot-mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}},access)
 assert.equal((await (await mcp('bot_read_messages',{chat_id:'42'})).json()).result.content[0].type,'text')
 assert.equal((await (await mcp('bot_read_messages',{chat_id:'43'})).json()).result.isError,true)
 assert.equal((await (await mcp('bot_action',{})).json()).error.code,-32601)
 await api('bot_mcp_revoke',{bot_id:id});assert.equal((await mcp('bot_read_messages',{chat_id:'42'})).status,401)
 assert.equal((await api('bot_disconnect',{bot_id:id,confirm:true})).status,200);assert.equal(bots.size,0)
 assert.throws(()=>parseKeyboard([[{text:'a',callback_data:'x'.repeat(65)}],[{}, {}, {}, {}]]));assert.throws(()=>parseCommands([{command:'BAD!',description:'x'}]));assert.equal(normalizeUpdate({update_id:2}),null)
 assert.throws(()=>scopedBotRead('bot_read_messages',{chat_id:'bad'},[],['42']))
 console.log('Passed: bot ownership, encrypted tokens/events, existing webhook refusal, authenticated/deduped webhooks, chat scope, confirmation, reply keyboard, commands, OAuth PKCE and replay denial, read-only MCP revocation, disconnect.')
}finally{globalThis.fetch=old}
