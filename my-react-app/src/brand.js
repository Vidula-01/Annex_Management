export const THEME_STORAGE_KEY = "annex-theme";
const DEFAULT_BRAND = "#176048";
const DEFAULT_ACCENT = "#c88e33";
const HEX = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;

/** Applies website settings' brand colours to CSS custom properties across the whole app. */
export function applyBrand(settings) {
  if (!settings) return;
  const root = document.documentElement.style;
  const primary = settings.primary_color;
  // Ignore the legacy schema default (#0b3d91) so existing installs keep the unified green unless customised.
  if (primary && HEX.test(primary) && primary.toLowerCase() !== "#0b3d91") {
    root.setProperty("--brand", primary);
  } else {
    root.setProperty("--brand", DEFAULT_BRAND);
  }
  const secondary = settings.secondary_color;
  // Ignore plain white (#ffffff) which was the legacy default.
  if (secondary && HEX.test(secondary) && secondary.toLowerCase() !== "#ffffff") {
    root.setProperty("--accent", secondary);
  } else {
    root.setProperty("--accent", DEFAULT_ACCENT);
  }
}

/** Loads website settings once on boot so admin/resident/auth pages inherit the annex's brand colour too. */
export function initTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "dark" || saved === "light") {
      document.documentElement.dataset.theme = saved;
    }
  } catch {
    /* ignore storage errors */
  }
  fetch("/api/website-settings", { credentials: "same-origin" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => j?.data?.settings && applyBrand(j.data.settings))
    .catch(() => {});
}
