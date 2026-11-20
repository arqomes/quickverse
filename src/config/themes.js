// src/config/themes.js - Coleção de temas visuais do QuickVerse (ATUALIZADO)
const baseFont = '"Inter", "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif';

const themes = {
  dark: {
    name: 'Escuro',
    colors: {
      // Backgrounds
      background: '#1a1a1a',
      backgroundSecondary: '#242424',
      surface: '#2d2d2d',
      header: '#1f1f1f',
      footer: '#1f1f1f',
      
      // Text colors
      textPrimary: '#f5f5f5',
      textSecondary: '#b4b4b4',
      textMuted: '#808080',
      
      // Accent colors
      accent: '#e07b39',
      accentHover: '#ff8c47',
      logo: '#e07b39',
      
      // Button colors
      buttonText: '#f5f5f5',
      buttonBackground: 'rgba(255, 255, 255, 0.08)',
      buttonHover: 'rgba(255, 255, 255, 0.12)',
      buttonActive: 'rgba(255, 255, 255, 0.16)',
      
      // Border and dividers
      border: 'rgba(255, 255, 255, 0.1)',
      divider: 'rgba(255, 255, 255, 0.06)',
      
      // Status colors
      success: '#10b981',
      warning: '#f59e0b',
      error: '#ef4444',
      info: '#3b82f6',
      
      // Overlay
      overlay: 'rgba(0, 0, 0, 0.7)',
      
      // Scrollbar
      scrollbarTrack: 'rgba(255, 255, 255, 0.05)',
      scrollbarThumb: 'rgba(255, 255, 255, 0.15)',
      scrollbarThumbHover: 'rgba(255, 255, 255, 0.25)',
      
      // Verse colors
      verseEven: 'rgba(255, 255, 255, 0.03)',
      verseOdd: 'transparent',
      
      // Input colors
      inputBackground: 'rgba(255, 255, 255, 0.05)',
      inputBorder: 'rgba(255, 255, 255, 0.1)',
      inputFocus: '#e07b39',
      
      // Card colors
      cardBackground: '#2d2d2d',
      cardBorder: 'rgba(255, 255, 255, 0.1)',
      
      // Special elements
      highlight: 'rgba(224, 123, 57, 0.15)',
      highlightBorder: '#e07b39',
      highlightText: '#1f2234'
    },
    typography: {
      fontSize: 15,
      lineHeight: 1.6,
      fontWeight: '400',
      fontFamily: baseFont
    }
  },
  
  light: {
    name: 'Claro',
    colors: {
      // Backgrounds
      background: '#ffffff',
      backgroundSecondary: '#f9fafb',
      surface: '#ffffff',
      header: '#f9fafb',
      footer: '#f9fafb',
      
      // Text colors
      textPrimary: '#111827',
      textSecondary: '#6b7280',
      textMuted: '#9ca3af',
      
      // Accent colors
      accent: '#e07b39',
      accentHover: '#c96a2e',
      logo: '#e07b39',
      
      // Button colors
      buttonText: '#111827',
      buttonBackground: '#f3f4f6',
      buttonHover: '#e5e7eb',
      buttonActive: '#d1d5db',
      
      // Border and dividers
      border: '#e5e7eb',
      divider: '#f3f4f6',
      
      // Status colors
      success: '#10b981',
      warning: '#f59e0b',
      error: '#ef4444',
      info: '#3b82f6',
      
      // Overlay
      overlay: 'rgba(0, 0, 0, 0.5)',
      
      // Scrollbar
      scrollbarTrack: '#f3f4f6',
      scrollbarThumb: '#d1d5db',
      scrollbarThumbHover: '#9ca3af',
      
      // Verse colors
      verseEven: '#f9fafb',
      verseOdd: 'transparent',
      
      // Input colors
      inputBackground: '#ffffff',
      inputBorder: '#e5e7eb',
      inputFocus: '#e07b39',
      
      // Card colors
      cardBackground: '#ffffff',
      cardBorder: '#e5e7eb',
      
      // Special elements
      highlight: 'rgba(224, 123, 57, 0.1)',
      highlightBorder: '#e07b39',
      highlightText: '#111827'
    },
    typography: {
      fontSize: 15,
      lineHeight: 1.6,
      fontWeight: '400',
      fontFamily: baseFont
    }
  },
  
  soft: {
    name: 'Suave',
    colors: {
      // Backgrounds - Tons de cinza moderno
      background: '#2a2a2a',
      backgroundSecondary: '#1f1f1f',
      surface: '#3a3a3a',
      header: '#2e2e2e',
      footer: '#2e2e2e',
      
      // Text colors - Cinzas claros e neutros
      textPrimary: '#e5e5e5',
      textSecondary: '#b0b0b0',
      textMuted: '#808080',
      
      // Accent colors - Laranja vibrante para contraste
      accent: '#ff9455',
      accentHover: '#ffb17f',
      logo: '#ff9455',
      
      // Button colors - Cinza mais escuro
      buttonText: '#e5e5e5',
      buttonBackground: 'rgba(0, 0, 0, 0.25)',
      buttonHover: 'rgba(255, 148, 85, 0.15)',
      buttonActive: 'rgba(255, 148, 85, 0.25)',
      
      // Border and dividers
      border: 'rgba(255, 255, 255, 0.10)',
      divider: 'rgba(255, 255, 255, 0.05)',
      
      // Status colors
      success: '#4ade80',
      warning: '#fbbf24',
      error: '#f87171',
      info: '#60a5fa',
      
      // Overlay
      overlay: 'rgba(0, 0, 0, 0.75)',
      
      // Scrollbar
      scrollbarTrack: 'rgba(255, 255, 255, 0.05)',
      scrollbarThumb: 'rgba(255, 148, 85, 0.40)',
      scrollbarThumbHover: 'rgba(255, 148, 85, 0.60)',
      
      // Verse colors
      verseEven: 'rgba(255, 148, 85, 0.08)',
      verseOdd: 'transparent',
      
      // Input colors
      inputBackground: 'rgba(0, 0, 0, 0.30)',
      inputBorder: 'rgba(255, 255, 255, 0.10)',
      inputFocus: '#ff9455',
      
      // Card colors
      cardBackground: '#1f1f1f',
      cardBorder: 'rgba(255, 255, 255, 0.10)',
      
      // Special elements
      highlight: 'rgba(255, 148, 85, 0.15)',
      highlightBorder: '#ff9455',
      highlightText: '#1f2234'
    },
    typography: {
      fontSize: 15,
      lineHeight: 1.6,
      fontWeight: '400',
      fontFamily: baseFont
    }
  }
};

function getTheme(themeName = 'soft') {
  return themes[themeName] || themes.soft;
}

function getThemesList() {
  return Object.keys(themes).map((key) => ({
    id: key,
    name: themes[key].name
  }));
}

function generateThemeCSS(themeName = 'soft', overrides = {}) {
  const theme = getTheme(themeName);
  const { colors, typography } = theme;
  const fontSize = overrides.fontSize || typography.fontSize;
  const lineHeight = overrides.lineHeight || typography.lineHeight;
  const fontFamily = overrides.fontFamily || typography.fontFamily;
  const fontWeight = overrides.fontWeight || typography.fontWeight;

  return `
    :root {
      /* Background colors */
      --bg-primary: ${colors.background};
      --bg-secondary: ${colors.backgroundSecondary};
      --surface: ${colors.surface};
      --header-bg: ${colors.header};
      --footer-bg: ${colors.footer};
      
      /* Text colors */
      --text-primary: ${colors.textPrimary};
      --text-secondary: ${colors.textSecondary};
      --text-muted: ${colors.textMuted};
      
      /* Accent colors */
      --accent: ${colors.accent};
      --accent-hover: ${colors.accentHover};
      --logo-color: ${colors.logo};
      
      /* Button colors */
      --button-text: ${colors.buttonText};
      --button-bg: ${colors.buttonBackground};
      --button-hover: ${colors.buttonHover};
      --button-active: ${colors.buttonActive};
      
      /* Border and dividers */
      --border: ${colors.border};
      --divider: ${colors.divider};
      
      /* Status colors */
      --success: ${colors.success};
      --warning: ${colors.warning};
      --error: ${colors.error};
      --info: ${colors.info};
      
      /* Overlay */
      --overlay: ${colors.overlay};
      
      /* Scrollbar */
      --scrollbar-track: ${colors.scrollbarTrack};
      --scrollbar-thumb: ${colors.scrollbarThumb};
      --scrollbar-thumb-hover: ${colors.scrollbarThumbHover};
      
      /* Verse colors */
      --verse-even: ${colors.verseEven};
      --verse-odd: ${colors.verseOdd};
      
      /* Input colors */
      --input-bg: ${colors.inputBackground};
      --input-border: ${colors.inputBorder};
      --input-focus: ${colors.inputFocus};
      
      /* Card colors */
      --card-bg: ${colors.cardBackground};
      --card-border: ${colors.cardBorder};
      
      /* Special elements */
      --highlight: ${colors.highlight};
      --highlight-border: ${colors.highlightBorder};
      --highlight-text: ${colors.highlightText || colors.textPrimary};
      
      /* Typography */
      --font-size: ${fontSize}px;
      --line-height: ${lineHeight};
      --font-weight: ${fontWeight};
      --font-family: ${fontFamily};
    }
  `;
}

function applyTheme(themeName = 'soft', overrides = {}) {
  const css = generateThemeCSS(themeName, overrides);
  const existingStyle = typeof document !== 'undefined' && document.getElementById('dynamic-theme');
  
  if (existingStyle) {
    existingStyle.textContent = css;
  } else if (typeof document !== 'undefined') {
    const style = document.createElement('style');
    style.id = 'dynamic-theme';
    style.textContent = css;
    document.head.appendChild(style);
  }

  if (typeof document !== 'undefined') {
    document.body.setAttribute('data-theme', themeName);
  }
}

module.exports = {
  themes,
  getTheme,
  getThemesList,
  generateThemeCSS,
  applyTheme
};
