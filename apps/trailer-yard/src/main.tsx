import {
  ClipboardCheck,
  Grid2x2,
  Info,
  MapPin,
  PlugZap,
  Receipt,
  Route,
} from 'lucide-react';

import { mountApp } from '@x10/shared/runtime';

import { App } from './App';
import { config } from './app.config';
import './index.css';

const icons: Record<string, React.ReactNode> = {
  '/': <MapPin size={16} />,
  '/gatehouse': <ClipboardCheck size={16} />,
  '/jockey': <Route size={16} />,
  '/plan': <Grid2x2 size={16} />,
  '/dwell': <Receipt size={16} />,
  '/plugs': <PlugZap size={16} />,
  '/about': <Info size={16} />,
};

mountApp(
  {
    ...config,
    nav: config.nav.map((item) => ({ ...item, icon: icons[item.to] })),
  },
  <App />,
);
