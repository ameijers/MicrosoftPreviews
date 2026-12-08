// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { restoreView } from './persist';
import { migrateLegacy } from './state';
import { applyTheme, initialTheme } from './theme';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import '../../design/tokens.css';
import './ui.css';
import './styles.css';

// Links from before the redesign: /item/{id} and ?sel=…&view=… become the new paths and filters.
const item = /^\/item\/([0-9a-f]{16})\/?$/.exec(window.location.pathname)?.[1];
if (item) {
  const p = new URLSearchParams(window.location.search);
  p.set('item', item);
  window.history.replaceState(null, '', `/?${p.toString()}`);
}
applyTheme(initialTheme());
restoreView();
const legacy = migrateLegacy(window.location.pathname, window.location.search);
if (legacy) window.history.replaceState(null, '', legacy);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
