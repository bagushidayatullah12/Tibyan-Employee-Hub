import './utils/overlayBackStack';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/fonts.css';
import './index.css';
import { registerPwaServiceWorker } from './utils/pwaRegistrar';
import { installDevLocalNetworkGuards } from './utils/devLocalNetworkGuard';
import { installRuntimeChunkRecovery, markAppMounted } from './utils/chunkRecovery';

installDevLocalNetworkGuards();
installRuntimeChunkRecovery();
registerPwaServiceWorker();

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Elemen root DOM tidak ditemukan');
}

markAppMounted();

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
);
