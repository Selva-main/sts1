/**
 * Firebase Protected Route Component for STS1 Platform
 * Handles route protection with Firebase authentication
 */

import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Box, CircularProgress, Typography, Alert, Button } from '@mui/material';
import { useFirebaseAuth } from '../../contexts/FirebaseAuthContext';

const FirebaseProtectedRoute = ({ 
  children, 
  requireEmailVerification = false,
  requiredRoles = [],
  fallbackPath = '/firebase-login'
}) => {
  const location = useLocation();
  const { 
    user, 
    firebaseUser, 
    loading, 
    isAuthenticated, 
    isEmailVerified,
    isBackendSynced,
    sendEmailVerification 
  } = useFirebaseAuth();

  // Show loading spinner while authentication state is being determined
  if (loading) {
    return (
      <Box
        sx={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'
        }}
      >
        <CircularProgress size={60} sx={{ color: 'white', mb: 2 }} />
        <Typography variant="h6" color="white">
          Loading...
        </Typography>
      </Box>
    );
  }

  // Redirect to login if not authenticated
  if (!isAuthenticated) {
    return (
      <Navigate 
        to={fallbackPath} 
        state={{ from: location }} 
        replace 
      />
    );
  }

  // Show backend sync error if Firebase user exists but backend sync failed
  if (firebaseUser && !isBackendSynced) {
    return (
      <Box
        sx={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
          padding: 3
        }}
      >
        <Alert 
          severity="error" 
          sx={{ 
            mb: 2, 
            maxWidth: 500,
            backgroundColor: 'rgba(255, 255, 255, 0.9)'
          }}
        >
          <Typography variant="h6" gutterBottom>
            Authentication Error
          </Typography>
          <Typography variant="body2">
            There was an issue syncing your account with our servers. Please try refreshing the page or contact support if the problem persists.
          </Typography>
        </Alert>
        <Button
          variant="contained"
          onClick={() => window.location.reload()}
          sx={{
            background: 'linear-gradient(45deg, #667eea 30%, #764ba2 90%)',
            '&:hover': {
              background: 'linear-gradient(45deg, #5a6fd8 30%, #6a4190 90%)',
            }
          }}
        >
          Refresh Page
        </Button>
      </Box>
    );
  }

  // Check email verification requirement
  if (requireEmailVerification && !isEmailVerified) {
    return (
      <Box
        sx={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
          padding: 3
        }}
      >
        <Alert 
          severity="warning" 
          sx={{ 
            mb: 2, 
            maxWidth: 500,
            backgroundColor: 'rgba(255, 255, 255, 0.9)'
          }}
        >
          <Typography variant="h6" gutterBottom>
            Email Verification Required
          </Typography>
          <Typography variant="body2" sx={{ mb: 2 }}>
            Please verify your email address to access this page. Check your inbox for a verification email.
          </Typography>
          <Button
            variant="outlined"
            onClick={sendEmailVerification}
            size="small"
            sx={{ mr: 1 }}
          >
            Resend Verification Email
          </Button>
          <Button
            variant="text"
            onClick={() => window.location.reload()}
            size="small"
          >
            I've Verified
          </Button>
        </Alert>
      </Box>
    );
  }

  // Check role-based access
  if (requiredRoles.length > 0 && user) {
    const userRole = user.role || 'member';
    const hasRequiredRole = requiredRoles.includes(userRole);
    
    if (!hasRequiredRole) {
      return (
        <Box
          sx={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
            padding: 3
          }}
        >
          <Alert 
            severity="error" 
            sx={{ 
              mb: 2, 
              maxWidth: 500,
              backgroundColor: 'rgba(255, 255, 255, 0.9)'
            }}
          >
            <Typography variant="h6" gutterBottom>
              Access Denied
            </Typography>
            <Typography variant="body2">
              You don't have the required permissions to access this page. 
              Required roles: {requiredRoles.join(', ')}. 
              Your role: {userRole}.
            </Typography>
          </Alert>
          <Button
            variant="contained"
            onClick={() => window.history.back()}
            sx={{
              background: 'linear-gradient(45deg, #667eea 30%, #764ba2 90%)',
              '&:hover': {
                background: 'linear-gradient(45deg, #5a6fd8 30%, #6a4190 90%)',
              }
            }}
          >
            Go Back
          </Button>
        </Box>
      );
    }
  }

  // All checks passed, render the protected content
  return children;
};

export default FirebaseProtectedRoute;