import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {chromium}=createRequire(import.meta.url)('playwright')
import {defaults} from './preferences.js'
let prefs=defaults()
const chats=[{chat_id:'123',title:'University group',type:'group'},{chat_id:'456',title:'News channel',type:'channel'},{chat_id:'789',title:'Personal chat',type:'private'}]
const server=createServer(async(req,res)=>{
 if(['/','/app.js','/glass.css'].includes(req.url)){const assets={'/':['text/html','./index.html'],'/app.js':['application/javascript','./frontend.bundle.txt'],'/glass.css':['text/css','./glass.css']};const [type,path]=assets[req.url];res.setHeader('Content-Type',type);return res.end(readFileSync(new URL(path,import.meta.url)))}
 let body='';for await(const c of req)body+=c
 const {task,args}=JSON.parse(body||'{}')
 const result={signin:{access_token:'mock',refresh_token:'mock'},status:{connected:true,email:'test@example.test'},get_preferences:prefs,get_bookmarks:[],save_preferences:args?.preferences,list_chats:chats,read_messages:[{id:1,date:1797672000,text:'Sample message'}],search_messages:[],bot_list:[{id:'sample-bot',username:'SampleBot'}],bot_inbox:{chats:[{chat_id:'42',title:'Sample chat',type:'private'}],messages:[{chat_id:'42',date:1797672000,id:1,text:'Sample bot update',kind:'received'}],stats:{updates:1,sent:0,chats:1},rules:[]}}[task]
 if(task==='save_preferences')prefs=structuredClone(args.preferences)
 res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result??{}))
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox'],headless:true})
try{
 const page=await b.newPage({viewport:{width:1200,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.goto('http://127.0.0.1:'+server.address().port)
 await page.locator('#email').fill('test@example.test');await page.locator('#pw').fill('TestPassword123!');await page.locator('#authSubmit').click()
 await page.locator('#overviewInbox').waitFor();await page.locator('#overviewInbox').click();await page.locator('.chatline').first().waitFor();assert.equal(await page.locator('.chatline').count(),3)
 await page.getByRole('button',{name:'Add favorite: University group'}).click();await page.getByRole('button',{name:'Remove favorite: University group'}).waitFor()
 await page.getByRole('button',{name:'★ Favorites',exact:true}).click();assert.equal(await page.locator('.chatline').count(),1)
 await page.locator('.collection-fold summary').click();await page.locator('#newCollection').click();await page.locator('#collectionName').fill('School');await page.getByLabel('University group · group').check();await page.locator('#saveCollection').click();await page.locator('#collectionDialog').waitFor({state:'hidden'});assert.equal(await page.locator('.chatline').count(),1);assert.equal(prefs.collections[0].name,'School')
 await page.locator('#navSettings').click();await page.locator('[data-setting=appearance]').click();await page.locator('#theme').selectOption('dark');await page.locator('#density').selectOption('compact');await page.locator('[data-setting=inbox]').click();await page.locator('#pageSize').selectOption('15');await page.locator('#defaultView').selectOption(prefs.collections[0].id);await page.locator('#saveSettings').click();await page.locator('#settings').waitFor({state:'hidden'})
 assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');assert.equal(prefs.pageSize,15);await page.locator('.chat').click();await page.getByText('Sample message').waitFor()
 await page.locator('#botStudioBtn').click();await page.locator('#botChats button').first().waitFor()
 assert.equal(await page.locator('#inbox').isVisible(),false);assert.equal(await page.locator('#botStudio').isVisible(),true)
 await page.locator('#botChats button').first().click();await page.getByText('Sample bot update').waitFor()
 await page.locator('[data-bot-tab=analytics]').click();assert.equal(await page.locator('[data-bot-pane=analytics]').isVisible(),true)
 await page.locator('#botRefresh').click();await page.locator('[data-bot-pane=analytics]').waitFor();await page.locator('#personalModeBtn').click()
 assert.equal(await page.locator('#inbox').isVisible(),true);assert.equal(await page.locator('#botStudio').isVisible(),false)
 await page.screenshot({path:'/tmp/inbox-desktop.png'})
 await page.setViewportSize({width:390,height:844});await page.locator('#navMore').click();await page.locator('#mobileMoreMenu').getByRole('button',{name:/Settings/}).click();await page.screenshot({path:'/tmp/inbox-mobile.png'});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
 assert.deepEqual(errors,[]);console.log('UI passed: simulated login, favorites, collection creation, dark mode, density, page size, default view, message rendering and mobile no horizontal overflow.')
}finally{await b.close();server.close()}
