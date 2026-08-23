-- ClipIQ Phase 7: smart-crop metadata and TikTok verification state.
-- Run after migrations 001 through 017.

alter table public.clips add column if not exists crop_focal_x numeric not null default 0.5;
alter table public.clips add column if not exists crop_focal_y numeric not null default 0.5;
alter table public.clips add column if not exists crop_mode text not null default 'smart';
alter table public.provider_connections add column if not exists verification_status text not null default 'unverified';

alter table public.clips drop constraint if exists clips_crop_mode_check;
alter table public.clips add constraint clips_crop_mode_check check (crop_mode in ('smart', 'center'));
alter table public.clips drop constraint if exists clips_crop_focal_x_check;
alter table public.clips add constraint clips_crop_focal_x_check check (crop_focal_x between 0 and 1);
alter table public.clips drop constraint if exists clips_crop_focal_y_check;
alter table public.clips add constraint clips_crop_focal_y_check check (crop_focal_y between 0 and 1);
alter table public.provider_connections drop constraint if exists provider_connections_verification_status_check;
alter table public.provider_connections add constraint provider_connections_verification_status_check check (verification_status in ('unverified','pending','verified','failed'));
