export async function publishTikTok(request, context) {
  const { supabase, supabaseUrl, bucket, accessToken } = context;
  const [connections, clips] = await Promise.all([
    supabase(`provider_connections?user_id=eq.${encodeURIComponent(request.user_id)}&provider=eq.tiktok&select=metadata,status`),
    supabase(`clips?id=eq.${encodeURIComponent(request.clip_id)}&user_id=eq.${encodeURIComponent(request.user_id)}&select=video_url,title,hook`),
  ]);
  const connection = connections?.[0];
  const clip = clips?.[0];
  if (connection?.status !== 'connected' || !clip?.video_url) {
    throw new Error('TikTok connection or rendered clip is unavailable.');
  }

  const signed = await supabase(`storage/v1/object/sign/${bucket}/${clip.video_url}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 3600 })
  });
  const videoUrl = `${supabaseUrl}/storage/v1${signed.signedURL || signed.signedUrl}`;

  const response = await fetch('https://open.tiktokapis.com/v2/post/publish/video/init/', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      post_info: {
        title: request.title || clip.title || 'Created with ClipIQ AI',
        privacy_level: 'PUBLIC_TO_EVERYONE'
      },
      source_info: {
        source: 'PULL_FROM_URL',
        video_url: videoUrl
      }
    })
  });

  const body = await response.json();
  if (!response.ok || body.error) {
    throw new Error(body.error?.message || body.message || 'TikTok publishing initialization failed.');
  }

  // For TikTok, the video is now being pulled and processed.
  // The publish_id can be used to track status, but for now we consider it "published" (queued for processing).
  return { status: 'published', providerPostId: body.data?.publish_id };
}
