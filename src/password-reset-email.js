const nodemailer = require('nodemailer');
const path = require('node:path');

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function createPasswordResetMailer(env = process.env, suppliedTransport = null) {
  const host = String(env.SMTP_HOST || '').trim();
  const port = Number(env.SMTP_PORT || 587);
  const user = String(env.SMTP_USER || '').trim();
  const pass = String(env.SMTP_PASS || '');
  const configuredFrom = String(env.EMAIL_FROM || env.SMTP_ADMIN_EMAIL || user).trim();
  const parsedFrom = configuredFrom.match(/^(.*?)\s*<([^<>]+)>$/);
  const fromAddress = (parsedFrom ? parsedFrom[2] : configuredFrom).trim();
  const fromName = (parsedFrom?.[1] || env.SMTP_SENDER_NAME || 'Tec Play').replace(/["\\\r\n]/g, '').trim();
  const senderName = String(env.SMTP_SENDER_NAME || 'Tec Play').trim();
  const secure = String(env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
  const configured = Boolean(suppliedTransport || (host && Number.isInteger(port) && port > 0 && fromAddress && user && pass));
  const transport = suppliedTransport || (configured ? nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    requireTLS: !secure,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
    tls: { minVersion: 'TLSv1.2' }
  }) : null);

  return {
    configured,
    async verify() {
      if (!configured || !transport) throw Object.assign(new Error('SMTP is not configured'), { code: 'EMAIL_TRANSPORT_NOT_CONFIGURED' });
      return transport.verify();
    },
    async send({ to, name, resetUrl, brandName, accentColor, logoPath, expiresMinutes = 45 }) {
      if (!configured || !transport) throw Object.assign(new Error('SMTP is not configured'), { code: 'EMAIL_TRANSPORT_NOT_CONFIGURED' });
      const safeBrandName = escapeHtml(brandName || 'Tec Play');
      const safeName = escapeHtml(name || '');
      const safeAccent = /^#[0-9a-f]{6}$/i.test(accentColor || '') ? accentColor : '#2B83DB';
      const safeUrl = escapeHtml(resetUrl);
      const attachments = logoPath ? [{ filename: path.basename(logoPath), path: logoPath, cid: 'tecplay-reset-brand-logo' }] : [];
      const logo = logoPath
        ? '<img src="cid:tecplay-reset-brand-logo" alt="" width="150" style="display:block;max-width:150px;max-height:72px;object-fit:contain;margin:0 auto 20px">'
        : `<div style="width:56px;height:56px;margin:0 auto 20px;border-radius:16px;background:${safeAccent};color:#fff;font-size:38px;line-height:56px;font-weight:800;text-align:center">P</div>`;
      const greeting = safeName ? `Olá, ${safeName}.` : 'Olá.';
      const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:28px 12px;background:#f1f4f8;font-family:Arial,Helvetica,sans-serif;color:#17324a"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#fff;border:1px solid #dce4ed;border-radius:20px;overflow:hidden"><tr><td style="height:6px;background:${safeAccent}"></td></tr><tr><td style="padding:32px 30px;text-align:center">${logo}<p style="margin:0 0 8px;color:${safeAccent};font-size:13px;font-weight:700">${safeBrandName}</p><h1 style="margin:0 0 14px;font-size:25px;line-height:1.25;color:#17324a">Redefina sua senha</h1><p style="margin:0 0 22px;color:#5c7185;font-size:15px;line-height:1.6">${greeting} Recebemos uma solicitação para alterar a senha da sua conta.</p><a href="${safeUrl}" style="display:inline-block;padding:14px 24px;border-radius:10px;background:${safeAccent};color:#fff;text-decoration:none;font-size:15px;font-weight:700">Criar nova senha</a><p style="margin:22px 0 8px;color:#6b7f92;font-size:13px;line-height:1.6">Este link expira em ${expiresMinutes} minutos e só pode ser usado uma vez.</p><p style="margin:18px 0 0;color:#91a0ae;font-size:12px;line-height:1.6">Se você não solicitou esta alteração, ignore este e-mail. Sua senha continuará a mesma.</p></td></tr></table><p style="margin:16px 0 0;color:#91a0ae;font-size:11px">Enviado com segurança por ${safeBrandName}</p></td></tr></table></body></html>`;
      const text = `${brandName || 'Tec Play'} — Redefina sua senha\n\n${greeting} Use este link para criar uma nova senha: ${resetUrl}\n\nO link expira em ${expiresMinutes} minutos e só pode ser usado uma vez. Se você não pediu a alteração, ignore esta mensagem.`;
      return transport.sendMail({
        from: { name: fromName || senderName.replace(/["\\\r\n]/g, ''), address: fromAddress },
        to,
        subject: `Redefina sua senha — ${brandName || 'Tec Play'}`,
        text,
        html,
        attachments
      });
    }
  };
}

module.exports = { createPasswordResetMailer };
