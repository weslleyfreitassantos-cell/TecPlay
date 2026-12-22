const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {hostBrandedHtml,loginBackgroundCss} = require('../src/shared/host-branding-html');
const template=fs.readFileSync('public/index.html','utf8');
test('tenant identity is present before scripts execute',()=>{
  const html=hostBrandedHtml(template,{
    site_title:'Empresa <A>', organization_name:'Empresa A',
    studio_logo_url:'/api/public/branding/assets/studio?v=123',
    favicon_url:'/api/public/branding/assets/favicon?v=123',
    login_background:{mode:'IMAGE_GRADIENT',color:'#112233',color2:'#445566',image_url:'/api/public/branding/assets/login-background?v=123'}
  },true);
  assert.match(html,/<title>Empresa &lt;A&gt;<\/title>/);
  assert.match(html,/id="siteFavicon"[^>]+href="\/api\/public\/branding\/assets\/favicon/);
  assert.match(html,/<body class="host-login-active" style="background-color:#112233; background-image:linear-gradient|<body class="host-login-active" style="background-color:#112233;background-image:linear-gradient/);
  assert.match(html,/data-studio-logo="login"[^>]+src="\/api\/public\/branding\/assets\/studio/);
  assert.match(html,/<link rel="preload" as="image" fetchpriority="high" href="\/api\/public\/branding\/assets\/login-background\?v=123">/);
  assert.match(html,/login-background-loading/);
});
test('missing tenant assets never fall back to the platform icon or login logo',()=>{
  const html=hostBrandedHtml(template,{organization_name:'Empresa',site_title:'Empresa',login_title:'</script><script>alert(1)</script>'},true);
  assert.match(html,/type="image\/svg\+xml"[^>]+href="data:image\/svg/);
  assert.doesNotMatch(html,/<script>alert\(1\)<\/script>/);
  assert.match(html,/<span data-studio-brand-fallback="login">Empresa<\/span>/);
});
test('background CSS rejects unsafe values',()=>{
  const css=loginBackgroundCss({mode:'IMAGE',color:'red;position:fixed',image_url:'javascript:alert(1)'});
  assert.doesNotMatch(css,/javascript|position:fixed/);
});

test('background preloads only trusted image URLs in image modes',()=>{
  const html=hostBrandedHtml(template,{login_background:{mode:'IMAGE',image_url:'https://example.com/tracker'}},false);
  assert.doesNotMatch(html,/<link rel="preload"[^>]+tracker/);
});
