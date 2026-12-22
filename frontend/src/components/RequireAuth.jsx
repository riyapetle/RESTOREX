/**
 * components/RequireAuth.jsx — route guard for the authenticated areas
 * (Recovery Drills, Reports). The backend already rejects these calls without
 * a JWT, so this only stops the UI from rendering a page that could only show
 * errors. A stored session that is still being validated shows a busy state
 * rather than bouncing the user to /login.
 */
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldHalf } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.jsx';

export default function RequireAuth({ children }) {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2">
        <ShieldHalf aria-hidden="true" size={28} className="animate-pulse text-accent" />
        <p className="text-xs text-muted">Checking your session…</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return children;
}
