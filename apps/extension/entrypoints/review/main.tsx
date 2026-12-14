import { createRoot } from 'react-dom/client';
import { App } from './App';
import { registerFonts } from '@/lib/fonts';
import { applyTheme, loadTheme, onThemeChange } from '@/lib/theme';
import '@/lib/tokens.css';
import '@/components/base.css';
import './style.css';

const theme = (pref: Parameters<typeof applyTheme>[1]) => applyTheme(document.documentElement, pref);
registerFonts();
loadTheme().then(theme);
onThemeChange(theme);
createRoot(document.getElementById('root')!).render(<App origin={new URLSearchParams(location.search).get('origin') ?? ''} />);
