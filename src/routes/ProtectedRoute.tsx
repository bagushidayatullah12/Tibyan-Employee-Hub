import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { AppAuthLoader } from '../components/feedback/LoadingSkeleton';

interface ProtectedRouteProps {
  children?: ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, authTransition } = useAuthStore();
  const location = useLocation();

  if (isLoading || authTransition === 'logging_in' || authTransition === 'logging_out') {
    return <AppAuthLoader />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children ? <>{children}</> : null;
}
