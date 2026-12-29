import { createRoot } from 'react-dom/client';
import { AppProvider } from './state';
import App from './App';
import '@fontsource-variable/manrope/latin.css';
import './styles.css';
import './studio.css';

createRoot(document.getElementById('root')!).render(
  <AppProvider>
    <App />
  </AppProvider>,
);
