const { readAppSource } = require('./support/app-source');
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
test('Google click shows busy feedback, prevents duplicate navigation and restores on return',()=>{
  const js=readAppSource();
  const code=js.slice(js.indexOf('function startGoogleLoginFeedback('),js.indexOf("document.getElementById('googleLoginButton')?.addEventListener('click'"));
  const attrs=new Map(), jobs=[], navigations=[], error={textContent:'old error'};
  const button={disabled:false,getAttribute:k=>attrs.get(k),setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k)};
  const ctx=vm.createContext({document:{getElementById:()=>error},setTimeout:fn=>jobs.push(fn),location:{assign:url=>navigations.push(url)},tabUrl:p=>p+'?tab=test'});
  vm.runInContext(code,ctx);
  ctx.startGoogleLoginFeedback(button); ctx.startGoogleLoginFeedback(button);
  assert.equal(button.disabled,true); assert.equal(attrs.get('aria-busy'),'true'); assert.equal(error.textContent,''); assert.equal(jobs.length,1);
  jobs.shift()(); assert.deepEqual(navigations,['/api/v1/auth/oauth/google/start?tab=test']);
  ctx.resetGoogleLoginFeedback(button); assert.equal(button.disabled,false); assert.equal(attrs.has('aria-busy'),false);
  button.disabled=true; ctx.startGoogleLoginFeedback(button); assert.equal(jobs.length,0);
  button.disabled=false; ctx.location.assign=()=>{throw Error('navigation blocked')}; ctx.startGoogleLoginFeedback(button); jobs.shift()(); assert.equal(button.disabled,false);
  assert.match(js,/pageshow.*event\.persisted.*resetGoogleLoginFeedback/);
});
test('Google button has accessible loading label, press state and reduced motion',()=>{
  const html=source('index.html'),css=source('styles.css');
  assert.match(html,/data-google-loading>Redirecionando/); assert.match(html,/google-login-spinner/);
  assert.match(css,/\.social-google:not\(:disabled\):active\s*\{/); assert.match(css,/\.social-google:focus-visible/);
  assert.match(css,/\.social-google\[aria-busy="true"\]/); assert.match(css,/prefers-reduced-motion: reduce[^\n]*google-login-spinner/);
});
