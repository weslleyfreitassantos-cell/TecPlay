const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeJson = value => JSON.stringify(value).replace(/</g, String.fromCharCode(92)+'u003c').replaceAll(String.fromCharCode(0x2028), String.fromCharCode(92)+'u2028').replaceAll(String.fromCharCode(0x2029), String.fromCharCode(92)+'u2029');
function loginCardText(color) {
  const [r,g,b]=[1,3,5].map(i=>{
    const c=parseInt(color.slice(i,i+2),16)/255;
    return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;
  });
  return 0.2126*r+0.7152*g+0.0722*b>0.42?'#152535':'#F7FAFC';
}
function loginScreenCss(branding) {
  const card=/^#[0-9a-f]{6}$/i.test(branding.login_card_color || '')?branding.login_card_color:'#E7EDF3';
  const primary=/^#[0-9a-f]{6}$/i.test(branding.studio_primary_color || '')?branding.studio_primary_color:'#2B6FD6';
  return loginBackgroundCss(branding.login_background || {})+
    '--login-card-color:'+card+';--login-card-text:'+loginCardText(card)+';--studio-primary:'+primary+';';
}
function loginBackgroundCss(background={}) {
  const color=/^#[0-9a-f]{6}$/i.test(background.color || '')?background.color:'#0A111E';
  const color2=/^#[0-9a-f]{6}$/i.test(background.color2 || '')?background.color2:'#101114';
  const direction=['to right','to left','to bottom','to top','45deg','90deg','135deg','180deg'].includes(background.direction)?background.direction:'to right';
  const opacity=Math.max(0,Math.min(1,Number(background.overlay_opacity ?? .35)||0));
  const url=String(background.image_url || '');
  const image=/^\/api\/public\/branding\/assets\/login-background\?v=[A-Za-z0-9%:._+-]+$/.test(url)?'url("'+url+'")':'';
  const rgb=[1,3,5].map(i=>parseInt(color2.slice(i,i+2),16)).join(',');
  const gradient='linear-gradient('+direction+', rgba('+rgb+',0) 0%, rgba('+rgb+','+opacity*.2+') 38%, rgba('+rgb+','+opacity*.72+') 72%, rgba('+rgb+','+opacity+') 100%)';
  const layers=background.mode==='IMAGE_GRADIENT' && image?gradient+', '+image:background.mode==='IMAGE'?image:'';
  return 'background-color:'+color+';'+(layers?'background-image:'+layers+';':'')+'background-size:cover;background-position:center;background-repeat:no-repeat;';
}
function hostBrandedHtml(template, branding, tenant) {
  const title=escapeHtml(branding.site_title || (tenant?branding.organization_name:'Sistema') || '');
  const logo=branding.studio_logo_url || branding.login_logo_url;
  const favicon=branding.favicon || branding.favicon_url || (!tenant?'/techplay-favicon.png?v=20261209':'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%221%22%20height=%221%22/%3E');
  const css=escapeHtml(loginScreenCss(branding));
  let html=template.replace(/<title>[\s\S]*?<\/title>/i,()=>'<title>'+title+'</title>');
  html=html.replace(/(<link id="siteFavicon"[^>]*href=")[^"]*(")/,(_,a,b)=>a+escapeHtml(favicon)+b);
  if (favicon.startsWith('data:image/svg')) html=html.replace('id="siteFavicon" rel="icon" type="image/png"', 'id="siteFavicon" rel="icon" type="image/svg+xml"');
  const backgroundUrl=String(branding.login_background?.image_url || '');
  const preloadBackground=['IMAGE','IMAGE_GRADIENT'].includes(branding.login_background?.mode) && /^\/api\/public\/branding\/assets\/login-background\?v=[A-Za-z0-9%:._+-]+$/.test(backgroundUrl);
  const preloadLogo=typeof logo === 'string' && /^\/api\/public\/branding\/assets\/(studio|login)\?v=[A-Za-z0-9%:._+-]+$/.test(logo);
  const hints=(preloadBackground?'<link rel="preload" as="image" fetchpriority="high" href="'+escapeHtml(backgroundUrl)+'">'+
    '<script>document.documentElement.classList.add("login-background-loading");{const image=new Image();image.fetchPriority="high";const finish=()=>document.documentElement.classList.remove("login-background-loading");image.onload=()=>{if(image.decode)image.decode().catch(()=>{}).finally(finish);else finish()};image.onerror=finish;image.src='+safeJson(backgroundUrl)+'}</script>':'')+
    (preloadLogo?'<link rel="preload" as="image" href="'+escapeHtml(logo)+'">':'');
  html=html.replace('</head>',()=>hints+'<script id="hostBranding" type="application/json">'+safeJson({...branding,host_tenant:tenant})+'</script></head>');
  html=html.replace('<body>',()=>'<body class="host-login-active" style="'+css+'">');
  if (branding.show_login_language_picker === false) {
    html=html.replace('<div class="login-language-tools">','<div class="login-language-tools" hidden>');
  }
  if (branding.login_title) {
    html=html.replace('<div class="auth-mode-copy auth-login-copy" data-login-only><h1>Entre na sua conta</h1>',
      ()=>'<div class="auth-mode-copy auth-login-copy" data-login-only><h1>'+escapeHtml(branding.login_title)+'</h1>');
  }
  if (branding.login_message) {
    html=html.replace(/(<div class="auth-mode-copy auth-login-copy" data-login-only><h1>[\s\S]*?<\/h1>)<p hidden><\/p>/,
      (_,heading)=>heading+'<p>'+escapeHtml(branding.login_message)+'</p>');
  }
  html=html.replace('<section id="loginScreen" class="login-screen branding-pending">',()=>'<section id="loginScreen" class="login-screen" data-logo-size="'+escapeHtml(['small','medium','large'].includes(branding.logo_size) ? branding.logo_size : 'medium')+'" data-card-corner="'+escapeHtml(['round','soft','square'].includes(branding.card_corner) ? branding.card_corner : 'round')+'" data-login-card-mode="'+escapeHtml(branding.login_card_mode === 'TRANSPARENT' ? 'TRANSPARENT' : 'SOLID')+'" data-studio-background-mode="'+escapeHtml(branding.login_background?.mode || 'SOLID')+'" data-login-layout="'+escapeHtml(['CARD','SPLIT','SPLIT_RIGHT'].includes(branding.login_layout) ? branding.login_layout : 'CARD')+'" style="'+css+'">');
  if(logo) html=html.replace(/(<img class="brand-logo brand-logo-login" data-studio-logo="login"[^>]*?) hidden>/,(_,prefix)=>prefix+' src="'+escapeHtml(logo)+'">')
    .replace('<span data-studio-brand-fallback="login">','<span data-studio-brand-fallback="login" hidden>');
  else if(tenant) html=html.replace(/(<span data-studio-brand-fallback="login">)[\s\S]*?(<\/span>)/,(_,a,b)=>a+escapeHtml(branding.organization_name || branding.site_title || '')+b);
  return html;
}
module.exports={hostBrandedHtml,loginBackgroundCss};
