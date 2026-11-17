/**
 * Point d'entrée de la page installer-modele.html. Elle ne charge ni
 * l'application ni le moteur de détection : seulement l'installation.
 */
import ReactDOM from 'react-dom/client';
import { I18nProvider } from '../i18n/context';
import { PageInstallation } from './PageInstallation';
import '../layer-order.css';
import '@khaleeno/maskita-design-system/style.css';
import '../index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <PageInstallation />
  </I18nProvider>,
);
