import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { bootstrap } from './app/bootstrap';
import { ErrorScreen } from './app/ErrorScreen';
import { router } from './app/routes';
import './index.css';

const storageReady = await bootstrap();

createRoot(document.getElementById('root')!).render(
  <StrictMode>{storageReady ? <RouterProvider router={router} /> : <ErrorScreen kind="storage" />}</StrictMode>,
);
