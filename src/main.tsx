import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/fonts.css';
import './index.css';
import { registerPwaServiceWorker } from './utils/pwaRegistrar';

registerPwaServiceWorker();

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Elemen root DOM tidak ditemukan');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
);
