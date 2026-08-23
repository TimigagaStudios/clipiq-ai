// Vercel serverless — GET /api/providers/:provider/connect
// Starts a provider OAuth flow when server-side OAuth variables are configured.
// GET /api/providers/tiktok/connect?action=verify is a read-only health check
// used before requesting TikTok app review or publishing.

import { createHmac, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const providers = new Set(['youtube', 'instagram', 'tiktok']);

async function verifyTikTok(req, res) {
  const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  const configured = Boolean(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET && process.env.TIKTOK_REDIRECT_URI);
  if (!bearer) return res.status(401).json({ configured, connected: false, verified: false, error: 'Authentication is required.' });
  if (!configured || !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(200).json({ configured: false, connected: false, verified: false, checks: { appCredentials: false, callback: false, account: false } });
  }

  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: auth, error: authError } = await admin.auth.getUser(bearer);
  if (authError || !auth.user) return res.status(401).json({ configured: true, connected: false, verified: false, error: 'Invalid session.' });
  const { data: connection, error } = await admin.from('provider_connections').select('status,provider_account_name,scopes,metadata').eq('user_id', auth.user.id).eq('provider', 'tiktok').maybeSingle();
  if (error) return res.status(500).json({ error: error.message });

  const connected = connection?.status === 'connected';
  const scopes = connection?.scopes || [];
  const hasPublishScope = scopes.includes('video.publish');
  return res.status(200).json({
    configured: true,
    connected,
    verified: connected && hasPublishScope,
    accountName: connection?.provider_account_name || null,
    checks: { appCredentials: true, callback: true, account: connected, publishScope: hasPublishScope },
  });
}

export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed' });
  const provider = String(req.query.provider || '').toLowerCase();
  if (!providers.has(provider)) return res.status(400).json({ error: 'Unsupported provider.' });

  if (req.method === 'GET' && String(req.query.action || '') === 'verify') {
    if (provider !== 'tiktok') return res.status(400).json({ error: 'Verification is only available for TikTok.' });
    return verifyTikTok(req, res);
  }

  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Authentication is required.' });
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const stateSecret = process.env.OAUTH_STATE_SECRET;
  if (!supabaseUrl || !serviceRoleKey || !stateSecret) return res.status(503).json({ error: 'OAuth deployment is not configured yet.' });

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return res.status(401).json({ error: 'Invalid session.' });

  if (req.method === 'POST' && req.query.action === 'disconnect') {
    const { error: secretError } = await admin.from('provider_secrets').delete().eq('user_id', data.user.id).eq('provider', provider);
    if (secretError) return res.status(500).json({ error: secretError.message });
    const { error: connectionError } = await admin.from('provider_connections').update({ status: 'disconnected', last_error: null, token_expires_at: null, updated_at: new Date().toISOString() }).eq('user_id', data.user.id).eq('provider', provider);
    if (connectionError) return res.status(500).json({ error: connectionError.message });
    return res.status(200).json({ provider, status: 'disconnected' });
  }

  if (req.method !== 'GET') return res.status(400).json({ error: 'Unsupported connection action.' });
  const nonce = randomBytes(18).toString('hex');
  const payload = `${data.user.id}:${provider}:${nonce}`;
  const signature = createHmac('sha256', stateSecret).update(payload).digest('hex');
  const state = Buffer.from(`${payload}:${signature}`).toString('base64url');
  if (provider === 'youtube') {
    const clientId = process.env.YOUTUBE_CLIENT_ID;
    const redirectUri = process.env.YOUTUBE_REDIRECT_URI;
    if (!clientId || !redirectUri) return res.status(503).json({ error: 'YouTube OAuth is not configured yet.' });
    const params = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', access_type: 'offline', prompt: 'consent', scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly', state });
    return res.status(200).json({ provider, authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params}` });
  }
  if (provider === 'instagram') {
    const clientId = process.env.META_APP_ID;
    const redirectUri = process.env.META_REDIRECT_URI;
    if (!clientId || !redirectUri) return res.status(503).json({ error: 'Instagram OAuth is not configured yet.' });
    const params = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: 'instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement', state });
    return res.status(200).json({ provider, authUrl: `https://www.facebook.com/v20.0/dialog/oauth?${params}` });
  }
  if (provider === 'tiktok') {
    const clientId = process.env.TIKTOK_CLIENT_KEY;
    const redirectUri = process.env.TIKTOK_REDIRECT_URI;
    if (!clientId || !redirectUri) return res.status(503).json({ error: 'TikTok OAuth is not configured yet.' });
    const params = new URLSearchParams({
      client_key: clientId,
      response_type: 'code',
      scope: 'user.info.basic,video.upload,video.publish',
      redirect_uri: redirectUri,
      state
    });
    return res.status(200).json({ provider, authUrl: `https://www.tiktok.com/v2/auth/authorize/?${params}` });
  }
  return res.status(501).json({ error: 'Unsupported provider integration.' });
}
