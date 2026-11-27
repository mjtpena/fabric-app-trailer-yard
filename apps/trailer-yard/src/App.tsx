import { Navigate, Route, Routes } from 'react-router-dom';

import { AppShell } from '@x10/shared/runtime';

import { AboutPage } from './pages/AboutPage';
import { DwellBillPage } from './pages/DwellBillPage';
import { GatehousePage } from './pages/GatehousePage';
import { HomePage } from './pages/HomePage';
import { JockeyRunPage } from './pages/JockeyRunPage';
import { PlugBoardPage } from './pages/PlugBoardPage';
import { YardPlanPage } from './pages/YardPlanPage';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<AppShell immersive><HomePage /></AppShell>} />
      <Route path="/gatehouse" element={<AppShell><GatehousePage /></AppShell>} />
      <Route path="/jockey" element={<AppShell><JockeyRunPage /></AppShell>} />
      <Route path="/plan" element={<AppShell wide><YardPlanPage /></AppShell>} />
      <Route path="/dwell" element={<AppShell><DwellBillPage /></AppShell>} />
      <Route path="/plugs" element={<AppShell><PlugBoardPage /></AppShell>} />
      <Route path="/about" element={<AppShell><AboutPage /></AppShell>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
