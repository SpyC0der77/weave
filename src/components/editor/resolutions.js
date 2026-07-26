 function _nullishCoalesce(lhs, rhsFn) { if (lhs != null) { return lhs; } else { return rhsFn(); } } 






export const VIEWPORT_RESOLUTIONS = [
  { id: "1920x1080", label: "1920 × 1080", width: 1920, height: 1080 },
  { id: "1280x720", label: "1280 × 720", width: 1280, height: 720 },
  { id: "2560x1440", label: "2560 × 1440", width: 2560, height: 1440 },
  { id: "3840x2160", label: "3840 × 2160", width: 3840, height: 2160 },
  { id: "1080x1920", label: "1080 × 1920", width: 1080, height: 1920 },
  { id: "1080x1080", label: "1080 × 1080", width: 1080, height: 1080 },
]

export const DEFAULT_RESOLUTION =
  _nullishCoalesce(VIEWPORT_RESOLUTIONS.find((r) => r.id === "1920x1080"), () => (
  VIEWPORT_RESOLUTIONS[0]))
