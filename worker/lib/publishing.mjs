import { createDecipheriv } from "node:crypto";
import { publishInstagram } from "./instagram-publisher.mjs";
import { publishYouTube } from "./youtube-publisher.mjs";
import { publishTikTok } from "./tiktok-publisher.mjs";

const supportedPlatforms = new Set(["TikTok", "Instagram", "YouTube"]);

export function isPublishPlatform(value) {
  return supportedPlatforms.has(value);
}

export async function publishClip(request, context) {
  if (!isPublishPlatform(request.platform)) throw new Error(`Unsupported publishing platform: ${request.platform}`);
  if (request.platform === "YouTube") return publishYouTube(request, context);

  const provider = request.platform.toLowerCase();
  const secrets = await context.supabase(`provider_secrets?user_id=eq.${encodeURIComponent(request.user_id)}&provider=eq.${provider}&select=encrypted_access_token,encryption_iv,encryption_tag`);
  const secret = secrets?.[0];
  if (!secret) throw new Error(`${request.platform} connection secret is unavailable.`);
  const accessToken = decrypt(secret.encrypted_access_token, secret.encryption_iv, secret.encryption_tag, context.encryptionKey);

  if (request.platform === "Instagram") {
    return publishInstagram(request, { ...context, accessToken });
  }
  if (request.platform === "TikTok") {
    return publishTikTok(request, { ...context, accessToken });
  }

  throw new Error(`Platform ${request.platform} implementation missing in publishClip.`);
}

function decrypt(value, ivValue, tagValue, key) {
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivValue, "base64url"));
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(value, "base64url")), decipher.final()]).toString("utf8");
}
