/**
 * Main App Component for STS1 Digital Signature Platform
 * Root component with routing, authentication, and global providers
 */

import React, { Suspense, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider, CssBaseline, Box } from '@mui/material';
import { Provider } from 'react-redux';
import { QueryClient, QueryClientProvider } from 'react-query';
import { ReactQueryDevtools } from 'react-query/devtools';
import { ToastContainer } from 'react-toastify';
import { HelmetProvider } from 'react-helmet-async';

// Theme and styling
import { theme } from './theme';
import 'react-toastify/dist/ReactToastify.css';

// Store
import { store } from './store';

// Components
import ErrorBoundary from './components/ErrorBoundary';
import LoadingSpinner from './components/LoadingSpinner';
import PrivateRoute from './components/PrivateRoute';
import Layout from './components/Layout';

// Firebase Authentication Components
import { FirebaseAuthProvider } from './contexts/FirebaseAuthContext';
import FirebaseLogin from './components/auth/FirebaseLogin';
import FirebaseRegister from './components/auth/FirebaseRegister';
import FirebaseProtectedRoute from './components/auth/FirebaseProtectedRoute';

// Pages (lazy loaded for code splitting)
const LoginPage = React.lazy(() => import('./pages/auth/LoginPage'));
const RegisterPage = React.lazy(() => import('./pages/auth/RegisterPage'));
const DashboardPage = React.lazy(() => import('./pages/DashboardPage'));
const DocumentsPage = React.lazy(() => import('./pages/documents/DocumentsPage'));
const DocumentViewPage = React.lazy(() => import('./pages/documents/DocumentViewPage'));
const SignaturePage = React.lazy(() => import('./pages/signature/SignaturePage'));
const ProfilePage = React.lazy(() => import('./pages/ProfilePage'));
const CompliancePage = React.lazy(() => import('./pages/compliance/CompliancePage'));
const AdminPage = React.lazy(() => import('./pages/admin/AdminPage'));
const NotFoundPage = React.lazy(() => import('./pages/NotFoundPage'));

// Services
import { authService } from './services/authService';
import { socketService } from './services/socketService';

// Hooks
import { useAuth } from './hooks/useAuth';

// Create React Query client
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 3,
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
      staleTime: 5 * 60 * 1000, // 5 minutes
      cacheTime: 10 * 60 * 1000, // 10 minutes
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
    mutations: {
      retry: 1,
    },
  },
});

// App component
function App() {
  return (
    <ErrorBoundary>
      <HelmetProvider>
        <Provider store={store}>
          <QueryClientProvider client={queryClient}>
            <FirebaseAuthProvider>
              <ThemeProvider theme={theme}>
                <CssBaseline />
                <Router>
                  <AppContent />
                </Router>
              <ToastContainer
                position="top-right"
                autoClose={5000}
                hideProgressBar={false}
                newestOnTop
                closeOnClick
                rtl={false}
                pauseOnFocusLoss
                draggable
                pauseOnHover
                theme="light"
              />
              {process.env.NODE_ENV === 'development' && (
                <ReactQueryDevtools initialIsOpen={false} />
              )}
              </ThemeProvider>
            </FirebaseAuthProvider>
          </QueryClientProvider>
        </Provider>
      </HelmetProvider>
    </ErrorBoundary>
  );
}

// App content with authentication logic
function AppContent() {
  const { user, isLoading, initialize } = useAuth();

  useEffect(() => {
    // Initialize authentication on app start
    initialize();
  }, [initialize]);

  useEffect(() => {
    // Initialize WebSocket connection when user is authenticated
    if (user) {
      socketService.connect();
      socketService.joinUserRoom(user.id);
    } else {
      socketService.disconnect();
    }

    return () => {
      socketService.disconnect();
    };
  }, [user]);

  // Show loading spinner while initializing
  if (isLoading) {
    return (
      <Box
        display="flex"
        justifyContent="center"
        alignItems="center"
        minHeight="100vh"
        bgcolor="background.default"
      >
        <LoadingSpinner size={60} />
      </Box>
    );
  }

  return (
    <Suspense fallback={<LoadingSpinner />}>
      <Routes>
        {/* Public routes - Traditional Authentication */}
        <Route
          path="/login"
          element={
            user ? <Navigate to="/dashboard" replace /> : <LoginPage />
          }
        />
        <Route
          path="/register"
          element={
            user ? <Navigate to="/dashboard" replace /> : <RegisterPage />
          }
        />

        {/* Public routes - Firebase Authentication */}
        <Route
          path="/firebase-login"
          element={<FirebaseLogin />}
        />
        <Route
          path="/firebase-register"
          element={<FirebaseRegister />}
        />

        {/* Protected routes - Traditional Authentication */}
        <Route
          path="/"
          element={
            <PrivateRoute>
              <Layout />
            </PrivateRoute>
          }
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="documents/:id" element={<DocumentViewPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="compliance" element={<CompliancePage />} />
          
          {/* Admin routes */}
          <Route
            path="admin/*"
            element={
              <PrivateRoute requiredRole="admin">
                <AdminPage />
              </PrivateRoute>
            }
          />
        </Route>

        {/* Protected routes - Firebase Authentication */}
        <Route
          path="/firebase/*"
          element={
            <FirebaseProtectedRoute>
              <Layout />
            </FirebaseProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/firebase/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="documents/:id" element={<DocumentViewPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="compliance" element={<CompliancePage />} />
          
          {/* Admin routes */}
          <Route
            path="admin/*"
            element={
              <FirebaseProtectedRoute requiredRoles={['admin']}>
                <AdminPage />
              </FirebaseProtectedRoute>
            }
          />
        </Route>

        {/* Signature route (special layout) */}
        <Route
          path="/sign/:token"
          element={
            <Suspense fallback={<LoadingSpinner />}>
              <SignaturePage />
            </Suspense>
          }
        />

        {/* 404 route */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

export default App;