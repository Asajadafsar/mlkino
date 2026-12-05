import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import axios from 'axios';
import {installCsrf} from './Core/Csrf';
import {installPanelVersionCheck} from './Core/PanelVersion';

installCsrf(axios);


const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);
installPanelVersionCheck(undefined, () => root.render(
  // <React.StrictMode>
    <App />
  // </React.StrictMode>
));

if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator && window.isSecureContext) {
    const scope = (process.env.PUBLIC_URL || '/panel').replace(/\/$/, '') + '/'
    void navigator.serviceWorker.register(scope + 'pwa-worker.js').catch(() => {})
}
