import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import App from './App';
import './styles.css';

// Tombol back Android: tutup sheet/menu dulu, lalu mundur halaman, lalu keluar aplikasi.
if (Capacitor.isNativePlatform()) {
  CapApp.addListener('backButton', () => {
    const scrim = document.querySelector<HTMLElement>('.scrim');
    if (scrim) { scrim.click(); return; }
    if (location.hash && location.hash !== '#/' && location.hash !== '#') history.back();
    else CapApp.exitApp();
  });
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
