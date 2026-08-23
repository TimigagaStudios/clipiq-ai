// GET /api/providers/tiktok/verify
// Read-only health check used before requesting TikTok app review or publishing.
import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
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
