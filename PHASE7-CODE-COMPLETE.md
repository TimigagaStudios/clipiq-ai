# ClipIQ Phase 7 code package

Phase 7 adds the final creator-facing publishing safeguards and clip metadata:

- **TikTok verification:** `GET /api/providers/tiktok/connect?action=verify` reports whether TikTok credentials, callback setup, an authenticated account, and the `video.publish` scope are present. It never exposes provider tokens.
- **Smart cropping:** the worker's render filter accepts normalized focal-point coordinates and keeps that point inside vertical and square crops. Set `CLIPIQ_SMART_CROP=false` for a centre crop, or configure `CLIPIQ_CROP_FOCAL_X` and `CLIPIQ_CROP_FOCAL_Y` between 0 and 1.
- **Hashtags:** every worker-generated clip receives a deterministic topical hashtag set with safe fallback tags. Existing `clips.hashtags` storage is reused and the dashboard displays the generated tags.
- **Database metadata:** migration 018 records crop mode/focal point and TikTok connection verification state.

Run migration 018 after migrations 001 through 017. TikTok app credentials and callback URLs remain deployment configuration; no secrets belong in the repository.
