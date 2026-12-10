import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useMediaQuery } from './useMediaQuery';
import { themeChanged } from '@/state/settingsSlice';

/**
 * Theme state: preference ('light' | 'dark' | 'system') and the resolved theme.
 * @returns {{ theme: string, resolvedTheme: 'light'|'dark', setTheme: (t: string) => void, accentColor: string }}
 */
export function useTheme() {
  const dispatch = useDispatch();
  const theme = useSelector((s) => s.settings.theme);
  const accentColor = useSelector((s) => s.settings.accentColor);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const resolvedTheme = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;
  return { theme, resolvedTheme, accentColor, setTheme: (t) => dispatch(themeChanged(t)) };
}

/** Applies the theme class, color-scheme and accent to <html>. Mounted once at the root. */
export function useApplyTheme() {
  const { resolvedTheme, accentColor } = useTheme();
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    root.style.colorScheme = resolvedTheme;
    root.setAttribute('data-accent', accentColor);
  }, [resolvedTheme, accentColor]);
}
