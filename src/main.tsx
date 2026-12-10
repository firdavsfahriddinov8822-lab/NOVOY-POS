import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import './index.css';
import App from './App.tsx';
import { engine } from './lib/engine.ts';
import { nativeInit } from './lib/native.ts';
import './lib/rtc.ts';

const theme = localStorage.getItem('novoy.theme');
if (theme) document.documentElement.setAttribute('data-theme', theme);
engine.boot();
nativeInit();
createRoot(document.getElementById('root')!).render(<App />);
