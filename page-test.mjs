import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const html=fs.readFileSync('index.html','utf8')
const source=fs.readFileSync('frontend.js','utf8').split('// Full document-flow workspace pages.')[1].replace(/^[^\n]*/,'').split('// MCP Pro control center')[0]
const elements=new Map()
const el=id=>{if(!elements.has(id))elements.set(id,{id,hidden:true,dataset:{},querySelector:()=>({textContent:id,focus(){},setAttribute(){}}),querySelectorAll:()=>[],dispatchEvent(){},setAttribute(){},addEventListener(){}});return elements.get(id)}
for(const [,id,route] of html.matchAll(/<section id="([^"]+)" data-route="([^"]+)"/g))el(id).dataset.route=route
const location={pathname:'/',search:'',hash:''}
const history={pushState(_a,_b,url){location.hash=url.includes('#')?url.slice(url.indexOf('#')):''},replaceState(_a,_b,url){this.pushState(_a,_b,url)}}
const noop=()=>{}
const ctx=vm.createContext({$:el,show:(id,on=true)=>el(id).hidden=!on,document:{querySelectorAll:()=>[...elements.values()].filter(x=>x.dataset.route),title:''},window:{scrollY:0,scrollTo:noop,addEventListener:noop},location,history,session:{},accountEmail:'',connected:false,openAccess:noop,openStudio:noop,openHelp:noop,openProviders:noop,openAutomation:noop,openUnified:noop,openCalendar:noop,run:noop,Event:class{}})
el('landing').hidden=false
vm.runInContext(source,ctx)
const run=js=>vm.runInContext(js,ctx)
run("openPage('settings')");assert.equal(el('settings').hidden,true)
run("openPage('demoDialog')");assert.equal(el('demoDialog').hidden,false);assert.equal(el('landing').hidden,true);assert.equal(location.hash,'#/page/preview')
run("openPage('helpDialog')");assert.equal(el('demoDialog').hidden,true);assert.equal(el('helpDialog').hidden,false)
run("closePage('helpDialog')");assert.equal(el('demoDialog').hidden,false)
run("closePage('demoDialog')");assert.equal(el('landing').hidden,false);assert.equal(location.hash,'')
run("session.access_token='test';accountEmail='test@example.test';show('landing',false);show('app')")
run("openPage('settings')");assert.equal(el('settings').hidden,false);assert.equal(el('app').hidden,true)
run("openPage('providerDialog')");assert.equal(el('providerDialog').hidden,false)
run("closePage('providerDialog')");assert.equal(el('settings').hidden,false)
run("returnWorkspace()");assert.equal(el('app').hidden,false);assert.equal(el('settings').hidden,true)
run("openPage('admin')");assert.equal(el('admin').hidden,true)
location.pathname='/authorize';run("openPage('permissions')");assert.equal(el('permissions').hidden,false)
console.log('Passed: public pages, authorization gate, nested page return, workspace restoration, admin restriction and OAuth permissions.')
