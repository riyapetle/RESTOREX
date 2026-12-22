/**
 * App.jsx — route table.
 * /login sits outside MainLayout (no chrome behind the door); every product
 * page renders inside it. /drills and /reports are wrapped in RequireAuth
 * because their API calls need a JWT; the rest are readable without signing in
 * (writes are then simply not offered).
 */
import { Routes, Route } from 'react-router-dom';
import MainLayout from './layouts/MainLayout.jsx';
import RequireAuth from './components/RequireAuth.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Infrastructure from './pages/Infrastructure.jsx';
import Simulations from './pages/Simulations.jsx';
import Drills from './pages/Drills.jsx';
import Analytics from './pages/Analytics.jsx';
import Reports from './pages/Reports.jsx';
import Login from './pages/Login.jsx';
import NotFound from './pages/NotFound.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route element={<MainLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="infrastructure" element={<Infrastructure />} />
        <Route path="simulations" element={<Simulations />} />
        <Route
          path="drills"
          element={
            <RequireAuth>
              <Drills />
            </RequireAuth>
          }
        />
        <Route path="analytics" element={<Analytics />} />
        <Route
          path="reports"
          element={
            <RequireAuth>
              <Reports />
            </RequireAuth>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
