/**
 * Theme + typography definitions shared by the API and the client defaults.
 */

export const FONTS = [
  'Inter',
  'Poppins',
  'Manrope',
  'Roboto',
  'Nunito Sans',
  'DM Sans',
  'Plus Jakarta Sans',
];

export const FONT_STACKS = {
  Inter: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
  Poppins: "'Poppins', 'Inter', system-ui, sans-serif",
  Manrope: "'Manrope', 'Inter', system-ui, sans-serif",
  Roboto: "'Roboto', 'Inter', system-ui, sans-serif",
  'Nunito Sans': "'Nunito Sans', 'Inter', system-ui, sans-serif",
  'DM Sans': "'DM Sans', 'Inter', system-ui, sans-serif",
  'Plus Jakarta Sans': "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
};

export const COLOR_KEYS = [
  'primary',
  'secondary',
  'accent',
  'sidebar',
  'header',
  'background',
  'card',
  'text',
  'muted',
  'border',
  'button',
  'buttonText',
  'success',
  'warning',
  'error',
  'info',
];

export const TYPOGRAPHY_KEYS = [
  'fontFamily',
  'headingFont',
  'bodyFont',
  'dashboardFont',
  'tableFont',
  'buttonFont',
];

export const DEFAULT_THEME = {
  name: 'Indigo Aurora',
  mode: 'light',
  colors: {
    primary: '#4f46e5',
    secondary: '#0ea5e9',
    accent: '#f59e0b',
    sidebar: '#0f172a',
    header: '#ffffff',
    background: '#f5f7fb',
    card: '#ffffff',
    text: '#0f172a',
    muted: '#64748b',
    border: '#e2e8f0',
    button: '#4f46e5',
    buttonText: '#ffffff',
    success: '#16a34a',
    warning: '#f59e0b',
    error: '#dc2626',
    info: '#2563eb',
  },
  typography: {
    fontFamily: 'Inter',
    headingFont: 'Poppins',
    bodyFont: 'Inter',
    dashboardFont: 'Inter',
    tableFont: 'Inter',
    buttonFont: 'Inter',
    baseSize: 15,
    headingWeight: 700,
    bodyWeight: 400,
    letterSpacing: 0,
    lineHeight: 1.5,
  },
  radius: 14,
};

export const PRESETS = [
  {
    key: 'indigo-aurora',
    name: 'Indigo Aurora',
    mode: 'light',
    colors: {
      primary: '#4f46e5', secondary: '#0ea5e9', accent: '#f59e0b',
      sidebar: '#0f172a', header: '#ffffff', background: '#f5f7fb', card: '#ffffff',
      text: '#0f172a', muted: '#64748b', border: '#e2e8f0',
      button: '#4f46e5', buttonText: '#ffffff',
      success: '#16a34a', warning: '#f59e0b', error: '#dc2626', info: '#2563eb',
    },
    typography: { fontFamily: 'Inter', headingFont: 'Poppins', bodyFont: 'Inter' },
  },
  {
    key: 'emerald-scholar',
    name: 'Emerald Scholar',
    mode: 'light',
    colors: {
      primary: '#047857', secondary: '#0f766e', accent: '#d97706',
      sidebar: '#052e26', header: '#ffffff', background: '#f2f8f5', card: '#ffffff',
      text: '#0b1f1a', muted: '#4b635b', border: '#d5e5dd',
      button: '#047857', buttonText: '#ffffff',
      success: '#15803d', warning: '#b45309', error: '#b91c1c', info: '#0369a1',
    },
    typography: { fontFamily: 'Manrope', headingFont: 'Manrope', bodyFont: 'Manrope' },
  },
  {
    key: 'midnight-slate',
    name: 'Midnight Slate',
    mode: 'dark',
    colors: {
      primary: '#818cf8', secondary: '#38bdf8', accent: '#fbbf24',
      sidebar: '#020617', header: '#0b1220', background: '#070d1a', card: '#0f172a',
      text: '#e2e8f0', muted: '#94a3b8', border: '#1e293b',
      button: '#6366f1', buttonText: '#ffffff',
      success: '#34d399', warning: '#fbbf24', error: '#f87171', info: '#60a5fa',
    },
    typography: { fontFamily: 'Inter', headingFont: 'Plus Jakarta Sans', bodyFont: 'Inter' },
  },
  {
    key: 'royal-purple',
    name: 'Royal Purple',
    mode: 'dark',
    colors: {
      primary: '#a855f7', secondary: '#22d3ee', accent: '#f472b6',
      sidebar: '#1b0b2e', header: '#160a26', background: '#0d0618', card: '#1c0f2e',
      text: '#f3e8ff', muted: '#b8a6cf', border: '#2f1b47',
      button: '#9333ea', buttonText: '#ffffff',
      success: '#4ade80', warning: '#fbbf24', error: '#fb7185', info: '#38bdf8',
    },
    typography: { fontFamily: 'DM Sans', headingFont: 'Poppins', bodyFont: 'DM Sans' },
  },
  {
    key: 'sunset-amber',
    name: 'Sunset Amber',
    mode: 'light',
    colors: {
      primary: '#ea580c', secondary: '#be123c', accent: '#0ea5e9',
      sidebar: '#2b1206', header: '#ffffff', background: '#fdf6f1', card: '#ffffff',
      text: '#241209', muted: '#7c5c4b', border: '#f0dcd0',
      button: '#ea580c', buttonText: '#ffffff',
      success: '#15803d', warning: '#b45309', error: '#b91c1c', info: '#0369a1',
    },
    typography: { fontFamily: 'Nunito Sans', headingFont: 'Poppins', bodyFont: 'Nunito Sans' },
  },
  {
    key: 'ocean-teal',
    name: 'Ocean Teal',
    mode: 'light',
    colors: {
      primary: '#0e7490', secondary: '#2563eb', accent: '#f59e0b',
      sidebar: '#04283a', header: '#ffffff', background: '#f1f8fa', card: '#ffffff',
      text: '#08222e', muted: '#4f6b78', border: '#d6e6ec',
      button: '#0e7490', buttonText: '#ffffff',
      success: '#15803d', warning: '#b45309', error: '#b91c1c', info: '#1d4ed8',
    },
    typography: { fontFamily: 'Roboto', headingFont: 'Manrope', bodyFont: 'Roboto' },
  },
];

const HEX = /^#[0-9a-fA-F]{6}$/;

const clamp = (value, min, max, fallback) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
};

/** Validates an incoming theme payload against the allowed shape. */
export function sanitizeTheme(input, base = DEFAULT_THEME) {
  const theme = {
    name: typeof input?.name === 'string' ? input.name.slice(0, 60) : base.name,
    mode: input?.mode === 'dark' ? 'dark' : 'light',
    colors: { ...base.colors },
    typography: { ...base.typography },
    radius: clamp(input?.radius ?? base.radius, 0, 28, base.radius),
  };
  for (const key of COLOR_KEYS) {
    const value = input?.colors?.[key];
    if (typeof value === 'string' && HEX.test(value)) theme.colors[key] = value.toLowerCase();
  }
  for (const key of TYPOGRAPHY_KEYS) {
    const value = input?.typography?.[key];
    if (typeof value === 'string' && FONTS.includes(value)) theme.typography[key] = value;
  }
  theme.typography.baseSize = clamp(input?.typography?.baseSize ?? base.typography.baseSize, 11, 22, 15);
  theme.typography.headingWeight = clamp(input?.typography?.headingWeight ?? 700, 300, 900, 700);
  theme.typography.bodyWeight = clamp(input?.typography?.bodyWeight ?? 400, 300, 700, 400);
  theme.typography.letterSpacing = clamp(input?.typography?.letterSpacing ?? 0, -1, 3, 0);
  theme.typography.lineHeight = clamp(input?.typography?.lineHeight ?? 1.5, 1.1, 2.2, 1.5);
  return theme;
}

export function presetTheme(key) {
  const preset = PRESETS.find((p) => p.key === key);
  if (!preset) return null;
  return sanitizeTheme(
    {
      name: preset.name,
      mode: preset.mode,
      colors: { ...DEFAULT_THEME.colors, ...preset.colors },
      typography: { ...DEFAULT_THEME.typography, ...preset.typography },
      radius: DEFAULT_THEME.radius,
    },
    DEFAULT_THEME,
  );
}
