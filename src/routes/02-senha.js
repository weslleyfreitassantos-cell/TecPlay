// Rotas: senha (4 rotas). Registradas na mesma ordem de antes em createApp.
// ctx dá acesso às variáveis e funções internas de createApp no momento do uso.
module.exports = function register(ctx) {
  ctx.app.post('/api/auth/password-reset/request', async (req, res) => {
    const userEmail = ctx.email(req.body?.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(userEmail)) return ctx.fail(res, 400, 'INVALID_EMAIL', 'Informe um e-mail válido.');
    if (!ctx.passwordResetMailer.configured) return ctx.fail(res, 503, 'EMAIL_UNAVAILABLE', 'O envio de e-mails de recuperação não está configurado. Tente novamente mais tarde.');
    try {
      const user = await ctx.get(ctx.db, 'SELECT id,email,name,organization_id,status FROM users WHERE email=?', [userEmail]);
      if (!user || user.status !== 'ACTIVE') return res.status(202).json({ success: true, message: 'Se o e-mail estiver cadastrado, enviaremos um link de recuperação.' });
      const recent = await ctx.get(ctx.db, 'SELECT created_at FROM password_reset_tokens WHERE user_id=? ORDER BY created_at DESC LIMIT 1', [user.id]);
      if (recent && Date.now() - Date.parse(recent.created_at) < 60 * 1000) return res.status(202).json({ success: true, message: 'Se o e-mail estiver cadastrado, enviaremos um link de recuperação.' });
      const token = ctx.crypto.randomBytes(32).toString('base64url');
      const tokenHash = ctx.passwordResetTokenHash(token);
      const createdAt = ctx.nowIso();
      const expiresAt = new Date(Date.now() + ctx.PASSWORD_RESET_TTL_MS).toISOString();
      await ctx.withTransaction(ctx.db, async () => {
        await ctx.run(ctx.db, 'DELETE FROM password_reset_tokens WHERE expires_at<=? OR used_at IS NOT NULL', [createdAt]);
        await ctx.run(ctx.db, 'UPDATE password_reset_tokens SET used_at=? WHERE user_id=? AND used_at IS NULL', [createdAt, user.id]);
        await ctx.run(ctx.db, 'INSERT INTO password_reset_tokens(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)', [tokenHash, user.id, createdAt, expiresAt]);
      });
      try {
        const brand = await ctx.passwordResetBrandContext(user, token);
        const origin = ctx.passwordResetOrigin();
        const resetUrl = `${origin}/?reset_password=${encodeURIComponent(token)}`;
        await ctx.passwordResetMailer.send({ to: user.email, name: user.name, resetUrl, brandName: brand.brandName, accentColor: brand.accentColor, logoPath: brand.logoPath, expiresMinutes: ctx.PASSWORD_RESET_TTL_MS / 60000 });
      } catch (error) {
        await ctx.run(ctx.db, 'DELETE FROM password_reset_tokens WHERE token_hash=?', [tokenHash]);
        console.warn('[Password reset] SMTP delivery failed:', error.code || 'EMAIL_SEND_FAILED');
        return res.status(202).json({ success: true, message: 'Se o e-mail estiver cadastrado, enviaremos um link de recuperação.' });
      }
      return res.status(202).json({ success: true, message: 'Se o e-mail estiver cadastrado, enviaremos um link de recuperação.' });
    } catch (error) {
      console.error('[Password reset] Request failed:', error.code || 'REQUEST_FAILED');
      return ctx.fail(res, 500, 'PASSWORD_RESET_FAILED', 'Não foi possível iniciar a recuperação de senha.');
    }
  });
  ctx.app.get('/api/auth/password-reset/validate', async (req, res) => {
    const token = String(req.query?.token || '');
    const reset = await ctx.findPasswordReset(token);
    if (!reset) return ctx.ok(res, { valid: false });
    const brand = await ctx.passwordResetBrandContext(reset, token);
    return ctx.ok(res, { valid: true, email: reset.email, branding: brand.branding });
  });
  ctx.app.get('/api/auth/password-reset/branding/asset', async (req, res) => {
    const reset = await ctx.findPasswordReset(req.query?.token);
    const asset = reset ? await ctx.passwordResetAssetPath(reset, ctx.clean(req.query?.kind, 30)) : null;
    if (!asset) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
    try {
      const stat = await ctx.fs.promises.stat(asset);
      if (!stat.isFile()) return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.');
      res.set('Cache-Control', 'private, no-store, max-age=0');
      res.type(ctx.path.extname(asset).slice(1));
      return res.send(await ctx.fs.promises.readFile(asset));
    } catch (_) { return ctx.fail(res, 404, 'BRANDING_ASSET_NOT_FOUND', 'Asset não encontrado.'); }
  });
  ctx.app.post('/api/auth/password-reset/complete', async (req, res) => {
    const token = String(req.body?.token || '');
    const password = String(req.body?.password || '');
    const passwordConfirm = String(req.body?.passwordConfirm || '');
    const passwordLength = Array.from(password).length;
    if (passwordLength < 8 || Buffer.byteLength(password, 'utf8') > 72) return ctx.fail(res, 400, 'INVALID_PASSWORD', 'A senha precisa ter ao menos 8 caracteres e no máximo 72 bytes.');
    if (password !== passwordConfirm) return ctx.fail(res, 400, 'PASSWORD_MISMATCH', 'As senhas não coincidem.');
    const reset = await ctx.findPasswordReset(token);
    if (!reset) return ctx.fail(res, 400, 'PASSWORD_RESET_INVALID', 'Este link de recuperação expirou ou já foi usado. Solicite um novo link.');
    const passwordHash = await ctx.bcrypt.hash(password, 10);
    const stamp = ctx.nowIso();
    try {
      await ctx.withTransaction(ctx.db, async () => {
        const current = await ctx.get(ctx.db, "SELECT id FROM users WHERE id=? AND status='ACTIVE'", [reset.user_id]);
        if (!current) throw Object.assign(new Error('PASSWORD_RESET_INVALID'), { code: 'PASSWORD_RESET_INVALID' });
        const consumed = await ctx.run(ctx.db, 'UPDATE password_reset_tokens SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires_at>?', [stamp, reset.token_hash, stamp]);
        if (consumed.changes !== 1) throw Object.assign(new Error('PASSWORD_RESET_INVALID'), { code: 'PASSWORD_RESET_INVALID' });
        await ctx.run(ctx.db, 'UPDATE users SET password_hash=?,session_version=session_version+1,updated_at=? WHERE id=?', [passwordHash, stamp, reset.user_id]);
        await ctx.run(ctx.db, 'DELETE FROM password_reset_tokens WHERE user_id=?', [reset.user_id]);
      });
      return ctx.ok(res, { message: 'Senha redefinida. Entre com a nova senha.' });
    } catch (error) {
      if (error.code === 'PASSWORD_RESET_INVALID') return ctx.fail(res, 400, 'PASSWORD_RESET_INVALID', 'Este link de recuperação expirou ou já foi usado. Solicite um novo link.');
      console.error('[Password reset] Completion failed:', error.code || 'RESET_FAILED');
      return ctx.fail(res, 500, 'PASSWORD_RESET_FAILED', 'Não foi possível redefinir a senha. Tente novamente.');
    }
  });
};
