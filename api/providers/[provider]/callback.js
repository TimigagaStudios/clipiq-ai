// Vercel serverless — GET /api/providers/:provider/callback
// YouTube and Instagram OAuth callbacks with signed state and encrypted tokens.

import { createCipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

function redirect(res, params) {
  const base = process.env.APP_URL || 'http://localhost:5173';
  return res.redirect(`${base}/?${new URLSearchParams(params)}`);
}
function key() {
  const value = process.env.OAUTH_TOKEN_ENCRYPTION_KEY || '';
  if (!/^[0-9a-f]{64}$/i.test(value)) throw new Error('OAUTH_TOKEN_ENCRYPTION_KEY must be 32-byte hex.');
  return Buffer.from(value, 'hex');
}
function stateData(encoded, secret) {
  const raw = Buffer.from(encoded, 'base64url').toString('utf8');
  const [userId, provider, nonce, signature] = raw.split(':');
  if (!userId || !provider || !nonce || !signature) throw new Error('Invalid OAuth state.');
  const expected = createHmac('sha256', secret).update(`${userId}:${provider}:${nonce}`).digest('hex');
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new Error('OAuth state verification failed.');
  return { userId, provider };
}
function encrypt(value, secret) {
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', secret, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return { value: encrypted.toString('base64url'), iv: iv.toString('base64url'), tag: cipher.getAuthTag().toString('base64url') };
}

export default async function handler(req, res) {
  const provider = String(req.query.provider || '').toLowerCase();
  if (req.method !== 'GET' || !['youtube', 'instagram', 'tiktok'].includes(provider)) return redirect(res, { provider, connected: '0', error: 'Unsupported provider callback.' });
  if (req.query.error) return redirect(res, { provider, connected: '0', error: String(req.query.error) });

  try {
    if (!process.env.OAUTH_STATE_SECRET) throw new Error('OAUTH_STATE_SECRET is not configured.');
    const state = stateData(String(req.query.state || ''), process.env.OAUTH_STATE_SECRET);
    if (state.provider !== provider) throw new Error('OAuth provider mismatch.');
    const code = String(req.query.code || '');
    const url = process.env.SUPABASE_URL; const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!code || !url || !serviceRoleKey) throw new Error('OAuth server configuration is incomplete.');
    const admin = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    let tokens; let accountName = null; let metadata = {};

    if (provider === 'youtube') {
      if (!process.env.YOUTUBE_CLIENT_ID || !process.env.YOUTUBE_CLIENT_SECRET || !process.env.YOUTUBE_REDIRECT_URI) throw new Error('YouTube OAuth server configuration is incomplete.');
      const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: process.env.YOUTUBE_CLIENT_ID, client_secret: process.env.YOUTUBE_CLIENT_SECRET, redirect_uri: process.env.YOUTUBE_REDIRECT_URI, grant_type: 'authorization_code' }) });
      tokens = await response.json();
      if (!response.ok || !tokens.access_token) throw new Error(tokens.error_description || 'YouTube token exchange failed.');
      const channel = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { Authorization: `Bearer ${tokens.access_token}` } }).then((r) => r.json());
      accountName = channel.items?.[0]?.snippet?.title || null;
      metadata = { provider_account_id: channel.items?.[0]?.id || null };
    } else if (provider === 'instagram') {
      if (!process.env.META_APP_ID || !process.env.META_APP_SECRET || !process.env.META_REDIRECT_URI) throw new Error('Instagram OAuth server configuration is incomplete.');
      const response = await fetch('https://graph.facebook.com/v20.0/oauth/access_token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: process.env.META_APP_ID, client_secret: process.env.META_APP_SECRET, redirect_uri: process.env.META_REDIRECT_URI, code }) });
      tokens = await response.json();
      if (!response.ok || !tokens.access_token) throw new Error(tokens.error?.message || 'Instagram token exchange failed.');
      const account = await fetch(`https://graph.facebook.com/v20.0/me?fields=id,name&access_token=${encodeURIComponent(tokens.access_token)}`).then((r) => r.json());
      accountName = account.name || null; metadata = { provider_account_id: account.id || null };
    } else if (provider === 'tiktok') {
      if (!process.env.TIKTOK_CLIENT_KEY || !process.env.TIKTOK_CLIENT_SECRET || !process.env.TIKTOK_REDIRECT_URI) throw new Error('TikTok OAuth server configuration is incomplete.');
      const response = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_key: process.env.TIKTOK_CLIENT_KEY,
          client_secret: process.env.TIKTOK_CLIENT_SECRET,
          code,
          grant_type: 'authorization_code',
          redirect_uri: process.env.TIKTOK_REDIRECT_URI
        })
      });
      tokens = await response.json();
      if (!response.ok || !tokens.access_token) throw new Error(tokens.error_description || tokens.message || 'TikTok token exchange failed.');
      const user = await fetch('https://open.tiktokapis.com/v2/user/info/?fields=display_name,open_id', {
        headers: { Authorization: `Bearer ${tokens.access_token}` }
      }).then(r => r.json());
      accountName = user.data?.user?.display_name || null;
      metadata = { provider_account_id: user.data?.user?.open_id || null };
    }

    const secret = key(); const access = encrypt(tokens.access_token, secret); const refresh = tokens.refresh_token ? encrypt(tokens.refresh_token, secret) : null;
    const { error } = await admin.from('provider_secrets').upsert({ user_id: state.userId, provider, encrypted_access_token: access.value, encrypted_refresh_token: refresh?.value || null, encryption_iv: access.iv, encryption_tag: access.tag, refresh_encryption_iv: refresh?.iv || null, refresh_encryption_tag: refresh?.tag || null, updated_at: new Date().toISOString() }, { onConflict: 'user_id,provider' });
    if (error) throw error;
    const { error: connectionError } = await admin.from('provider_connections').upsert({
      user_id: state.userId,
      provider,
      status: 'connected',
      provider_account_name: accountName,
      scopes: provider === 'youtube'
        ? ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly']
        : provider === 'instagram'
          ? ['instagram_basic', 'instagram_content_publish']
          : ['user.info.basic', 'video.upload', 'video.publish'],
      metadata,
      token_expires_at: tokens.expires_in ? new Date(Date.now() + Number(tokens.expires_in) * 1000).toISOString() : null,
      last_error: null,
      verification_status: provider === 'tiktok' ? 'verified' : 'unverified',
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id,provider' });
    if (connectionError) throw connectionError;
    return redirect(res, { provider, connected: '1' });
  } catch (error) {
    return redirect(res, { provider, connected: '0', error: error instanceof Error ? error.message : 'OAuth callback failed.' });
  }
}
