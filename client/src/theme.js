/**
 * Theme engine: maps the server-side theme document onto CSS custom properties.
 * Every dashboard, table, form and button reads these variables, so a saved
 * theme from the Theme Studio instantly restyles the whole application.
 */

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
];

export const COLOR_LABELS = {
  primary: 'Primary',
  secondary: 'Secondary',
  accent: 'Accent',
  sidebar: 'Sidebar',
  header: 'Header',
  background: 'Background',
  card: 'Card',
  text: 'Text',
  muted: 'Muted text',
  border: 'Border',
  button: 'Button',
  buttonText: 'Button text',
  success: 'Success',
  warning: 'Warning',
  error: 'Error',
};

export const TYPOGRAPHY_FIELDS = [
  { key: 'fontFamily', label: 'Application font' },
  { key: 'headingFont', label: 'Heading font' },
  { key: 'bodyFont', label: 'Body font' },
  { key: 'dashboardFont', label: 'Dashboard font' },
  { key: 'tableFont', label: 'Table font' },
  { key: 'buttonFont', label: 'Button font' },
];

const FONT_VARS = {
  fontFamily: '--font-app',
  headingFont: '--font-heading',
  bodyFont: '--font-body',
  dashboardFont: '--font-dashboard',
  tableFont: '--font-table',
  buttonFont: '--font-button',
};

export const FALLBACK_THEME = {
  name: 'Indigo Enterprise',
  mode: 'light',
  colors: {
    primary: '#4f46e5',
    secondary: '#0ea5e9',
    accent: '#f59e0b',
    sidebar: '#111827',
    header: '#ffffff',
    background: '#f5f6fa',
    card: '#ffffff',
    text: '#111827',
    muted: '#6b7280',
    border: '#e5e7eb',
    button: '#4f46e5',
    buttonText: '#ffffff',
    success: '#16a34a',
    warning: '#f59e0b',
    error: '#dc2626',
  },
  typography: {
    fontFamily: 'Inter',
    headingFont: 'Manrope',
    bodyFont: 'Inter',
    dashboardFont: 'Manrope',
    tableFont: 'Inter',
    buttonFont: 'Inter',
    baseSize: 15,
    headingWeight: 700,
    bodyWeight: 400,
    letterSpacing: 0,
    lineHeight: 1.55,
  },
};

/** Relative luminance of a hex colour, used to pick readable foreground text. */
export function readableText(color) {
  const hex = String(color || '').replace('#', '');
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) return '#ffffff';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const channel = (value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  return luminance > 0.55 ? '#0b1220' : '#ffffff';
}

export function mergeTheme(theme) {
  const source = theme || {};
  return {
    name: source.name || FALLBACK_THEME.name,
    mode: source.mode === 'dark' ? 'dark' : 'light',
    colors: { ...FALLBACK_THEME.colors, ...(source.colors || {}) },
    typography: { ...FALLBACK_THEME.typography, ...(source.typography || {}) },
  };
}

export function applyTheme(theme) {
  const merged = mergeTheme(theme);
  const root = document.documentElement;
  const { colors, typography } = merged;

  for (const key of COLOR_KEYS) {
    root.style.setProperty(`--${key}`, colors[key]);
  }
  root.style.setProperty('--sidebar-text', readableText(colors.sidebar));
  root.style.setProperty('--header-text', readableText(colors.header));
  root.style.setProperty('--sidebar-muted', `${readableText(colors.sidebar)}a8`);
  root.style.setProperty('--on-primary', readableText(colors.primary));
  root.style.setProperty('--on-button', readableText(colors.button));

  for (const [key, variable] of Object.entries(FONT_VARS)) {
    const family = typography[key] || FALLBACK_THEME.typography[key];
    root.style.setProperty(variable, `'${family}', system-ui, -apple-system, 'Segoe UI', sans-serif`);
  }
  root.style.setProperty('--font-size-base', `${Number(typography.baseSize) || 15}px`);
  root.style.setProperty('--weight-heading', String(Number(typography.headingWeight) || 700));
  root.style.setProperty('--weight-body', String(Number(typography.bodyWeight) || 400));
  root.style.setProperty('--letter-spacing', `${Number(typography.letterSpacing) || 0}px`);
  root.style.setProperty('--line-height', String(Number(typography.lineHeight) || 1.55));
  root.dataset.mode = merged.mode;
  root.dataset.theme = merged.name;
  root.style.colorScheme = merged.mode;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', colors.primary);
  return merged;
}

export function themeCssText(theme) {
  const merged = mergeTheme(theme);
  const lines = COLOR_KEYS.map((key) => `  --${key}: ${merged.colors[key]};`);
  for (const [key, variable] of Object.entries(FONT_VARS)) {
    lines.push(`  ${variable}: '${merged.typography[key]}', system-ui, sans-serif;`);
  }
  return `:root {\n${lines.join('\n')}\n}`;
}
