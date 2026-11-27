import { createRoot } from 'react-dom/client';
import { setAssetBase } from '@qirong7777/yuque-editor';
import App from './App';
import { baseUrl } from './assets';

// The editor resolves Lake runtime files against its own asset base. Tell it up
// front, so a sub-path deployment never falls back to the site root.
setAssetBase(baseUrl);

createRoot(document.getElementById('root')!).render(<App />);
