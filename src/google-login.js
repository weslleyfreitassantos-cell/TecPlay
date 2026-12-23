const crypto = require('node:crypto');
const rateLimit = require('express-rate-limit');
const { get, run, nowIso } = require('./db');
const { normalizeDomainHostname } = require('./shared/domains');

const random = () => crypto.randomBytes(32).toString('base64url');
const challenge = (v) => crypto.createHash('sha256').update(v).digest('base64url');
const ttl = 10 * 60 * 1000;
const saveSession = (req) => new Promise((resolve, reject) => req.session.save(err => err ? reject(err) : resolve()));

function configuration(override) {
  const c = override || { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET, origin: process.env.GOOGLE_OAUTH_ORIGIN };
  if (!c.clientId || !c.clientSecret || !c.origin) return null;
  const url = new URL(c.origin);
  if (url.origin !== c.origin || (url.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && ['localhost','127.0.0.1'].includes(url.hostname)))) throw new Error('Invalid Google OAuth origin');
  return { ...c, url, redirectUri: c.origin + '/api/v1/auth/oauth/google/callback' };
}

// The token exchange is a fresh, non-cacheable POST to a fixed Google HTTPS endpoint.
 // Use its authenticated HTTP Date as the time reference when the host clock drifts.
 // Fail closed on excessive drift instead of relaxing JWT expiry/issued-at checks.
function googleReferenceTime(response, localNow = Date.now()) {
  const raw = response.headers.get('date');
  if (!raw) return Math.floor(localNow/1000);
  const providerNow = Date.parse(raw);
  if (!Number.isFinite(providerNow) || Math.abs(providerNow-localNow) > 15*60*1000) throw new Error('Clock drift excessive');
  return Math.floor(providerNow/1000);
}

async function verifyGoogleToken(token, c, nonce, http, referenceNow = Math.floor(Date.now()/1000)) {
  if (typeof token !== 'string' || token.length > 16000) throw new Error('Invalid token');
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some(p => !/^[A-Za-z0-9_-]+$/.test(p))) throw new Error('Invalid token');
  const [h,p,s] = parts;
  const header = JSON.parse(Buffer.from(h,'base64url').toString());
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('Invalid algorithm');
  const jwks = await http('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(8000), redirect: 'error' });
  if (!jwks.ok) throw new Error('Keys unavailable');
  const body = await jwks.json();
  const jwk = body.keys?.find(k => k.kid === header.kid && k.kty === 'RSA' && (!k.alg || k.alg === 'RS256'));
  if (!jwk || !crypto.verify('RSA-SHA256',Buffer.from(h+'.'+p),crypto.createPublicKey({key:jwk,format:'jwk'}),Buffer.from(s,'base64url'))) throw new Error('Invalid signature');
  const claims = JSON.parse(Buffer.from(p,'base64url').toString());
  const now = referenceNow;
  if (!['https://accounts.google.com','accounts.google.com'].includes(claims.iss) || claims.aud !== c.clientId || (claims.azp && claims.azp !== c.clientId) || !Number.isFinite(claims.exp) || claims.exp <= now || !Number.isFinite(claims.iat) || claims.iat > now+60 || claims.nonce !== nonce || typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw new Error('Invalid claims');
  return claims;
}

function trustedEmail(claims) {
  if (claims.email_verified !== true || typeof claims.email !== 'string' || claims.email.length > 160) return null;
  const email = claims.email.trim().toLowerCase();
  const domain = email.split('@')[1];
  if (!domain || email.split('@').length !== 2) return null;
  if (domain !== 'gmail.com' && domain !== 'googlemail.com' && (typeof claims.hd !== 'string' || claims.hd.toLowerCase() !== domain)) return null;
  return email;
}

function registerGoogleLogin(app, { db, resolveLoginSession, createSelfRegisteredAccount, requestTabId, config, fetchImpl }) {
  const c = configuration(config);
  const http = fetchImpl || globalThis.fetch;
  const pending = new Map();
  const signups = new Map();
  const transfers = new Map();
  const effectiveHost = req => normalizeDomainHostname(req.get('x-techplay-host') || req.hostname);
  const verifiedTarget = async host => {
    if (!c || !host || normalizeDomainHostname(host) !== host || host === c.url.hostname) return false;
    return Boolean(await get(db, `SELECT d.hostname FROM organization_domains d
      JOIN organizations o ON o.id=d.organization_id
      WHERE d.hostname=? AND d.status='VERIFIED' AND o.status='ACTIVE'`, [host]));
  };
  const transferBack = (res, target, payload) => {
    const now = Date.now();
    for (const [key, item] of transfers) if (item.expires <= now) transfers.delete(key);
    if (transfers.size >= 1000) return goBack(res, 'failed');
    const ticket = random();
    transfers.set(ticket, { ...payload, target, expires: now + 60000 });
    return res.redirect(303, 'https://' + target.host + '/api/v1/auth/oauth/google/finish?ticket=' + encodeURIComponent(ticket));
  };
  const signupKey = (sessionId, tab) => sessionId + ":" + tab;
  const validTab = tab => tab && !["__proto__","constructor","prototype"].includes(tab);
  const lookupSignup = req => {
    const tab = requestTabId(req);
    if (!validTab(tab)) return null;
    const key = signupKey(req.sessionID,tab), item = signups.get(key);
    if (!item || item.marker !== req.session.googleOAuthMarker || item.expires <= Date.now()) return null;
    return {key,tab,item};
  };
  const signupFailure = (res,status,code,detail) => res.status(status).json({success:false,code,message:detail});
  const allowed = req => Boolean(c && req.hostname === c.url.hostname && effectiveHost(req) === c.url.hostname && req.protocol === c.url.protocol.slice(0,-1));
  const loginOrigin = async req => {
    if (allowed(req)) return c.origin;
    const host = effectiveHost(req);
    return req.protocol === 'https' && await verifiedTarget(host) ? 'https://' + host : null;
  };
  const goBack = (res, result) => res.redirect(303, c.origin + '/?google_login=' + result);
  const throttle = () => rateLimit({ windowMs: 60000, limit: 20, standardHeaders: true, legacyHeaders: false });
  const isAvailable = async req => allowed(req) || Boolean(c && req.protocol === 'https' && await verifiedTarget(effectiveHost(req)));
  app.get('/api/auth/google/status', async (req,res) => {
    const enabled = await isAvailable(req);
    res.set('Cache-Control','no-store').json({success:true,enabled});
  });
  app.get('/api/v1/auth/oauth/google/finish', throttle(), async (req,res) => {
    res.set('Cache-Control','no-store').set('Referrer-Policy','no-referrer');
    const ticket = typeof req.query.ticket === 'string' && transfers.get(req.query.ticket);
    if (!ticket || ticket.expires <= Date.now() || effectiveHost(req) !== ticket.target.host || req.protocol !== 'https') return res.redirect(303, '/?google_login=failed');
    const { host, nonce, tab } = ticket.target;
    const marker = req.session.googleReturnNonces?.[tab];
    if (!marker || marker.nonce !== nonce || marker.expires <= Date.now() || !await verifiedTarget(host)) return res.redirect(303, '/?google_login=failed');
    transfers.delete(req.query.ticket);
    delete req.session.googleReturnNonces[tab];
    if (ticket.signup) {
      req.session.googleOAuthMarker = req.session.googleOAuthMarker || random();
      signups.set(signupKey(req.sessionID, tab), { ...ticket.signup, marker: req.session.googleOAuthMarker, csrf: random(), expires: Date.now() + ttl });
    } else {
      const user = await get(db, 'SELECT * FROM users WHERE id=?', [ticket.userId]);
      if (!user || user.status !== 'ACTIVE' || user.role !== 'TENANT_ADMIN') return res.redirect(303, '/?google_login=denied');
      const login = await resolveLoginSession(user);
      if (!login) return res.redirect(303, '/?google_login=denied');
      if (!req.session.tabUsers || typeof req.session.tabUsers !== 'object') req.session.tabUsers = {};
      req.session.tabUsers[tab] = login;
    }
    await saveSession(req);
    return res.redirect(303, ticket.signup ? '/?google_login=signup' : '/');
  });
  app.get('/api/auth/google/signup', throttle(), async (req,res) => {
    res.set('Cache-Control','no-store');
    if (!await loginOrigin(req)) return signupFailure(res,404,'NOT_AVAILABLE','Google indisponível.');
    const pending = lookupSignup(req);
    if (!pending) return signupFailure(res,401,'GOOGLE_SIGNUP_EXPIRED','Sessão de cadastro expirada. Entre com Google novamente.');
    const {item} = pending;
    return res.json({success:true,name:item.name,email:item.email,csrf:item.csrf});
  });
  app.post('/api/auth/google/signup', rateLimit({windowMs:15*60*1000,limit:10,standardHeaders:true,legacyHeaders:false}), async (req,res) => {
    res.set('Cache-Control','no-store');
    const origin = await loginOrigin(req);
    if (!origin || (req.get('origin') && req.get('origin') !== origin)) return signupFailure(res,403,'NOT_AVAILABLE','Google indisponível.');
    const pending = lookupSignup(req);
    if (!pending || typeof req.body?.csrf !== 'string' || req.body.csrf !== pending.item.csrf) return signupFailure(res,401,'GOOGLE_SIGNUP_EXPIRED','Sessão de cadastro expirada. Entre com Google novamente.');
    const {key,tab,item} = pending;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const companyName = typeof req.body?.companyName === 'string' ? req.body.companyName.trim() : '';
    if (!name || !companyName || name.length > 120 || companyName.length > 120) return signupFailure(res,400,'REGISTRATION_FIELDS_REQUIRED','Informe seu nome e o nome da empresa.');
    // Consume before any await. Account creation and identity binding are one transaction.
    signups.delete(key);
    try {
      const user = await createSelfRegisteredAccount({name,companyName,userEmail:item.email,googleSubject:item.subject});
      req.session.user = user;
      await saveSession(req);
      console.info('[Google OAuth] signup succeeded');
      return res.status(201).json({success:true,user});
    } catch (error) {
      if (error.statusCode === 409 || error.code === 'SQLITE_CONSTRAINT') return signupFailure(res,409,'GOOGLE_SIGNUP_CONFLICT','Conta já cadastrada. Entre com Google novamente.');
      console.warn('[Google OAuth] signup failed');
      return signupFailure(res,500,'REGISTRATION_FAILED','Não foi possível concluir o cadastro. Entre com Google novamente.');
    }
  });
  app.get('/api/v1/auth/oauth/google/start', throttle(), async (req,res) => {
    res.set('Cache-Control','no-store').set('Referrer-Policy','no-referrer');
    const tab = requestTabId(req);
    if (!validTab(tab)) return res.status(400).json({success:false});
    if (!allowed(req)) {
      const host = effectiveHost(req);
      if (req.protocol !== 'https' || !await verifiedTarget(host)) return res.status(404).json({success:false});
      const nonce = random();
      if (!req.session.googleReturnNonces || typeof req.session.googleReturnNonces !== 'object') req.session.googleReturnNonces = {};
      req.session.googleReturnNonces[tab] = { nonce, expires: Date.now() + ttl };
      await saveSession(req);
      const start = new URL('/api/v1/auth/oauth/google/start', c.origin);
      start.search = new URLSearchParams({ tab, return_host: host, return_nonce: nonce }).toString();
      return res.redirect(303, start.toString());
    }
    let target = null;
    if (req.query.return_host || req.query.return_nonce) {
      const host = req.query.return_host, nonce = req.query.return_nonce;
      if (typeof host !== 'string' || typeof nonce !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(nonce) || !await verifiedTarget(host)) return goBack(res, 'failed');
      target = { host, nonce, tab };
    }
    signups.delete(signupKey(req.sessionID,tab));
    for (const [key,flow] of pending) if (flow.sessionId === req.sessionID && flow.tab === tab) pending.delete(key);
    const now = Date.now();
    for (const [key, value] of pending) if (value.expires <= now) pending.delete(key);
    if (pending.size >= 1000) return res.status(503).json({success:false});
    const state = random(), nonce = random(), verifier = random();
    const marker = random();
    req.session.googleOAuthMarker = req.session.googleOAuthMarker || marker;
    try { await saveSession(req); } catch (_) { return goBack(res,'failed'); }
    pending.set(state,{nonce,verifier,tab,target,sessionId:req.sessionID,marker:req.session.googleOAuthMarker,expires:now+ttl});
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({client_id:c.clientId,redirect_uri:c.redirectUri,response_type:'code',scope:'openid email profile',state,nonce,code_challenge:challenge(verifier),code_challenge_method:'S256',prompt:'select_account'}).toString();
    return res.redirect(303,url.toString());
  });
  app.get('/api/v1/auth/oauth/google/callback', throttle(), async (req,res) => {
    res.set('Cache-Control','no-store').set('Referrer-Policy','no-referrer');
    if (!allowed(req)) return res.status(404).json({success:false});
    const state = req.query.state;
    const flow = typeof state === 'string' && pending.get(state);
    if (!flow || flow.expires <= Date.now() || flow.sessionId !== req.sessionID || flow.marker !== req.session.googleOAuthMarker) {
      console.warn('[Google OAuth] callback rejected:', !flow ? 'state_missing' : flow.expires <= Date.now() ? 'state_expired' : flow.sessionId !== req.sessionID ? 'session_mismatch' : 'marker_mismatch');
      return goBack(res,'failed');
    }
    pending.delete(state);
    const code = req.query.code;
    if (typeof code !== 'string' || !code || code.length > 4096 || req.query.error) {
      const allowedErrors = ['access_denied','interaction_required','login_required','temporarily_unavailable','server_error'];
      console.warn('[Google OAuth] callback rejected:', allowedErrors.includes(req.query.error) ? req.query.error : 'code_missing_or_invalid');
      return goBack(res,'failed');
    }
    let stage = 'exchange';
    try {
      const response = await http('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code,client_id:c.clientId,client_secret:c.clientSecret,redirect_uri:c.redirectUri,code_verifier:flow.verifier}),signal:AbortSignal.timeout(10000),redirect:'error'});
      if (!response.ok) {
        const body = await response.json().catch(()=>({}));
        const reason = ['invalid_grant','invalid_client','invalid_request','unauthorized_client','unsupported_grant_type','redirect_uri_mismatch'].includes(body.error) ? body.error : 'unknown';
        console.warn('[Google OAuth] exchange rejected:',response.status,reason);
        return goBack(res,'failed');
      }
      stage = 'verify';
      const referenceNow = googleReferenceTime(response);
      const claims = await verifyGoogleToken((await response.json()).id_token,c,flow.nonce,http,referenceNow);
      stage = 'account';
      const email = trustedEmail(claims);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return goBack(res,'denied');
      const user = await get(db,'SELECT * FROM users WHERE email=?',[email]);
      const linked = await get(db,'SELECT user_id FROM google_login_identities WHERE subject=?',[claims.sub]);
      if (linked && (!user || linked.user_id !== user.id)) return goBack(res,'denied');
      if (!user) {
        const now = Date.now();
        for (const [key,item] of signups) if (item.expires <= now) signups.delete(key);
        if (signups.size >= 1000) return goBack(res,'failed');
        const name = typeof claims.name === 'string' ? claims.name.trim().slice(0,120) : '';
        if (flow.target) return transferBack(res, flow.target, { signup: { subject: claims.sub, email, name } });
        signups.set(signupKey(req.sessionID,flow.tab),{subject:claims.sub,email,name,marker:flow.marker,csrf:random(),expires:now+ttl});
        console.info('[Google OAuth] signup required');
        return goBack(res,'signup');
      }
      if (user.status !== 'ACTIVE' || user.role !== 'TENANT_ADMIN') return goBack(res,'denied');
      const sessionUser = await resolveLoginSession(user);
      if (!sessionUser) return goBack(res,'denied');
      stage = 'bind';
      await run(db,'INSERT OR IGNORE INTO google_login_identities(subject,user_id,created_at) VALUES(?,?,?)',[claims.sub,user.id,nowIso()]);
      const binding = await get(db,'SELECT user_id FROM google_login_identities WHERE subject=?',[claims.sub]);
      if (!binding || binding.user_id !== user.id) return goBack(res,'denied');
      if (flow.target) return transferBack(res, flow.target, { userId: user.id });
      // Use the originating tab, not a callback-supplied tab parameter.
      if (!req.session.tabUsers || typeof req.session.tabUsers !== 'object') req.session.tabUsers = {};
      req.session.tabUsers[flow.tab] = sessionUser;
      stage = 'session_save';
      await saveSession(req);
      console.info('[Google OAuth] login succeeded');
      return res.redirect(303,c.origin + '/');
    } catch (error) {
      const known = ['Invalid token','Invalid algorithm','Invalid signature','Invalid claims','Keys unavailable','Clock drift excessive'];
      const reason = known.includes(error?.message) ? error.message : ['TimeoutError','AbortError','TypeError','SyntaxError'].includes(error?.name) ? error.name : 'internal_error';
      console.warn('[Google OAuth] failed:',stage,reason);
      return goBack(res,'failed');
    }
  });
  return { isAvailable };
}
module.exports = { registerGoogleLogin, verifyGoogleToken, trustedEmail, googleReferenceTime };
