const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require(process.cwd() + '/node_modules/next/dist/compiled/babel/bundle');
function load(file, modules = {}, extra = {}) {
  const source = fs.readFileSync(file, 'utf8');
  const {code} = babel.core().transformSync(source, {filename: file, presets: [babel.presetReact()], plugins: [babel.pluginTransformModulesCommonjs()], configFile:false, babelrc:false});
  const exports = {};
  const context = {exports, require:(name) => {if (!(name in modules)) throw new Error('Unexpected module: '+name); return modules[name]}, console, ...extra};
  vm.runInNewContext(code, context, {filename:file});
  return exports;
}
const prefs = load('src/lib/userPreferences.js');
const plain = (x) => JSON.parse(JSON.stringify(x));
assert.deepEqual(plain(prefs.normalizePreferences()), {language:'en',theme:'light',headingSize:'default',textSize:'default'});
assert.deepEqual(plain(prefs.normalizePreferences({language:'invalid', theme:'invalid', headingSize:'huge', textSize:1})), {language:'en',theme:'light',headingSize:'default',textSize:'default'});
for(const headingSize of prefs.FONT_SIZE_STEPS) assert.deepEqual(plain(prefs.validatePreferencePatch({headingSize})),{headingSize});
for(const textSize of prefs.FONT_SIZE_STEPS) assert.deepEqual(plain(prefs.validatePreferencePatch({textSize})),{textSize});
assert.deepEqual(plain(prefs.FONT_SIZE_STEPS.map(s=>prefs.FONT_SIZE_OFFSETS[s])),[-1.5,0,1.5,3]);
for(const invalid of [{headingSize:'huge'},{textSize:'Small'},{textSize:2}]) assert.equal(prefs.validatePreferencePatch(invalid),null);
for(const language of prefs.LANGUAGE_CODES) assert.deepEqual(plain(prefs.validatePreferencePatch({language})),{language});
for(const theme of prefs.THEME_MODES) assert.deepEqual(plain(prefs.validatePreferencePatch({theme})),{theme});
for(const invalid of [null,[],{},'en',{language:'EN'},{language:1},{language:'ar'},{theme:'auto'},{userId:'other',language:'de'},{preferences:{language:'de'}}]) assert.equal(prefs.validatePreferencePatch(invalid),null);
let actor = {id:'own-user'};
let dbCalls=0;
let query;
let dbResult = {preferences:{language:'de',theme:'dark'}};
const api=load('src/app/api/me/preferences/route.js', {
  'next/server':{NextResponse:{json:(body, init={})=>({body,status:init.status||200, headers:init.headers})}},
  '@/lib/auth':{verifyToken:()=>actor},
  '@/lib/mongodb':{connectToDatabase:async()=>{dbCalls++}},
  '@/lib/userPreferences':prefs,
  '@/models/User':{findByIdAndUpdate:(...args)=>{query=args; return {select:()=>({lean:async()=>dbResult})}}},
});
function request(body){return {json:async()=>body}}
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
function hookHarness(user={_id:'own-user',preferences:{language:'en',theme:'light'}}) {
  const cells=[];
  const effects=[];
  const calls=[];
  const saved=[];
  let cursor;
  const React={
    createContext:()=>({Provider:()=>null}),
    createElement:(type,props,...children)=>({type,props:{...props,children}}),
    useState:(initial)=>{const i=cursor++;if(!(i in cells))cells[i]=typeof initial==='function'?initial():initial;return [cells[i],v=>{cells[i]=typeof v==='function'?v(cells[i]):v}]},
    useRef:(initial)=>{const i=cursor++;if(!(i in cells))cells[i]={current:initial};return cells[i]},
    useCallback:(fn)=>fn,
    useEffect:(fn)=>{const i=cursor++;if(!(i in cells)){cells[i]=true;effects.push(fn())}},
  };
  const context=load('src/app/context/PreferencesContext.js',{'react':React,'@/lib/userPreferences':prefs},{React,fetch:(url,options)=>{const result=deferred();calls.push({url,options,result});return result.promise}});
  const render=()=>{cursor=0;return context.PreferencesProvider({user,onPreferencesSaved:(...args)=>saved.push(args)}).props.value};
  return {get:render,calls,saved,unmount:()=>effects.forEach(fn=>fn?.())};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const success=(language,theme='light')=>({ok:true,json:async()=>({success:true,preferences:{language,theme}})});
(async()=>{
 let response=await api.PATCH(request({language:'de'}));
 assert.equal(response.status,200);assert.equal(query[0],'own-user');assert.deepEqual(plain(query[1]),{$set:{'preferences.language':'de'}});assert.deepEqual(plain(query[2]),{new:true,runValidators:true});assert.equal(response.headers['Cache-Control'],'no-store');
 const before=dbCalls;
 for(const body of [{language:'zz'},{userId:'other',language:'de'},null,{}]) assert.equal((await api.PATCH(request(body))).status,400);
 assert.equal((await api.PATCH({json:async()=>{throw new Error()}})).status,400);assert.equal(dbCalls,before);
 actor=null;assert.equal((await api.PATCH(request({theme:'dark'}))).status,401);assert.equal(dbCalls,before);
 actor={id:'own-user'};dbResult=null;assert.equal((await api.PATCH(request({theme:'dark'}))).status,404);
 let h=hookHarness();let state=h.get();const first=state.setLanguage('de');const second=state.setLanguage('fr');
 state=h.get();assert.equal(state.language,'fr');assert.equal(state.saving,true);await tick();assert.equal(h.calls.length,1);assert.deepEqual(JSON.parse(h.calls[0].options.body),{language:'de'});
 h.calls[0].result.resolve(success('de'));assert.equal(await first,true);await tick();assert.equal(h.calls.length,2);assert.equal(h.get().language,'fr');
 h.calls[1].result.resolve({ok:false,json:async()=>({})});assert.equal(await second,false);state=h.get();assert.equal(state.language,'de');assert.equal(state.saving,false);assert.ok(state.error);assert.equal(h.saved.length,1);
 h=hookHarness();const lang=h.get().setLanguage('it');const theme=h.get().setTheme('dark');await tick();h.calls[0].result.reject(new Error('offline'));assert.equal(await lang,false);await tick();h.calls[1].result.resolve(success('en','dark'));assert.equal(await theme,true);state=h.get();assert.equal(state.language,'en');assert.equal(state.theme,'dark');assert.equal(state.saving,false);
 h=hookHarness();const old=h.get().setLanguage('nl');const queued=h.get().setTheme('dark');await tick();h.unmount();h.calls[0].result.resolve(success('nl'));assert.equal(await old,false);assert.equal(await queued,false);assert.equal(h.calls.length,1);assert.equal(h.saved.length,0);
 const fresh=hookHarness({_id:'new-user'});assert.equal(fresh.get().language,'en');assert.equal(fresh.get().theme,'light');
 console.log('Preference checks passed: validation, all languages/themes, authenticated ownership, atomic field updates, invalid JSON, defaults, rapid writes, rollback, independent settings, unmount/account isolation.');
})().catch(err=>{console.error(err);process.exitCode=1});
