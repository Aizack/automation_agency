import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@astryxdesign/theme-neutral/theme.css'
import './index.css'
import './mobile.css'
import App from './App.tsx'
import { initPwaController, registerFrantServiceWorker } from './mobile/utils/pwaController'

initPwaController();
registerFrantServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
