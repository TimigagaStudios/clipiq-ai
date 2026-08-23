const profiles = {
  landscape: { aspectRatio: "16:9", width: 1080, height: 608 },
  vertical: { aspectRatio: "9:16", width: 608, height: 1080 },
  square: { aspectRatio: "1:1", width: 1080, height: 1080 },
};

export function getRenderProfile(name = "landscape") {
  return profiles[name] || profiles.landscape;
}

/**
 * Build a scale/crop filter. A focal point is expressed as a normalized x/y
 * coordinate (0..1), allowing callers to keep a speaker or product in frame
 * instead of always taking the centre crop.
 */
export function videoFilterFor(name, captionFile = "", options = {}) {
  const profile = getRenderProfile(name);
  const focalX = clamp(Number(options.focalX ?? 0.5));
  const focalY = clamp(Number(options.focalY ?? 0.5));
  const filters = [
    `scale=${profile.width}:${profile.height}:force_original_aspect_ratio=increase`,
    `crop=${profile.width}:${profile.height}:max(0\,min(iw-${profile.width}\,(${focalX}*iw-${profile.width}/2))):max(0\,min(ih-${profile.height}\,(${focalY}*ih-${profile.height}/2)))`,
  ];
  if (captionFile) filters.push(`subtitles=${escapeFilterPath(captionFile)}`);
  return filters.join(",");
}

export function smartCropOptions({ focalX, focalY } = {}) {
  return { focalX: clamp(Number(focalX ?? 0.5)), focalY: clamp(Number(focalY ?? 0.5)) };
}

function clamp(value) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.5;
}

function escapeFilterPath(path) {
  return path.replaceAll("\\", "/").replaceAll(":", "\\:").replaceAll("'", "\\'");
}
