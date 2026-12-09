import './index.css';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';

(window as unknown as { __stealEggsMounted?: boolean }).__stealEggsMounted = true;
createRoot(document.getElementById('root')!).render(<App />);
