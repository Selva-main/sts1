/**
 * Firebase Authentication Context for STS1 Platform
 * Provides Firebase authentication state and methods to React components
 */

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { firebaseAuthService } from '../services/firebaseAuth';

// Create context
const FirebaseAuthContext = createContext({});

// Custom hook to use Firebase auth context
export const useFirebaseAuth = () => {
  const context = useContext(FirebaseAuthContext);
  if (!context) {
    throw new Error('useFirebaseAuth must be used within a FirebaseAuthProvider');
  }
  return context;
};

// Firebase Auth Provider component
export const FirebaseAuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isBackendSynced, setIsBackendSynced] = useState(false);
  const [error, setError] = useState(null);

  // Initialize auth state
  useEffect(() => {
    const unsubscribe = firebaseAuthService.onAuthStateChange((firebaseUser, backendSynced) => {
      setFirebaseUser(firebaseUser);
      setIsBackendSynced(backendSynced);
      
      if (firebaseUser && backendSynced) {
        // Get user data from localStorage (set by firebaseAuthService)
        const userData = firebaseAuthService.getStoredUserData();
        setUser(userData);
      } else {
        setUser(null);
      }
      
      setLoading(false);
      setError(null);
    });

    return unsubscribe;
  }, []);

  // Register with email and password
  const register = useCallback(async (email, password, firstName, lastName, phoneNumber) => {
    try {
      setLoading(true);
      setError(null);
      
      const result = await firebaseAuthService.registerWithEmail(
        email, 
        password, 
        firstName, 
        lastName, 
        phoneNumber
      );
      
      return result;
    } catch (error) {
      setError(error.message);
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  // Sign in with email and password
  const signIn = useCallback(async (email, password) => {
    try {
      setLoading(true);
      setError(null);
      
      const result = await firebaseAuthService.signInWithEmail(email, password);
      return result;
    } catch (error) {
      setError(error.message);
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  // Sign in with Google
  const signInWithGoogle = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      const result = await firebaseAuthService.signInWithGoogle();
      return result;
    } catch (error) {
      setError(error.message);
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  // Sign out
  const signOut = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      await firebaseAuthService.signOut();
      setUser(null);
      setFirebaseUser(null);
      setIsBackendSynced(false);
    } catch (error) {
      setError(error.message);
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  // Send email verification
  const sendEmailVerification = useCallback(async () => {
    try {
      setError(null);
      await firebaseAuthService.sendEmailVerification();
    } catch (error) {
      setError(error.message);
      throw error;
    }
  }, []);

  // Send password reset email
  const sendPasswordResetEmail = useCallback(async (email) => {
    try {
      setError(null);
      await firebaseAuthService.sendPasswordResetEmail(email);
    } catch (error) {
      setError(error.message);
      throw error;
    }
  }, []);

  // Update user profile
  const updateProfile = useCallback(async (profileData) => {
    try {
      setLoading(true);
      setError(null);
      
      const updatedUser = await firebaseAuthService.updateUserProfile(profileData);
      setUser(updatedUser);
      
      return updatedUser;
    } catch (error) {
      setError(error.message);
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  // Delete account
  const deleteAccount = useCallback(async (password) => {
    try {
      setLoading(true);
      setError(null);
      
      await firebaseAuthService.deleteAccount(password);
      setUser(null);
      setFirebaseUser(null);
      setIsBackendSynced(false);
    } catch (error) {
      setError(error.message);
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  // Get current token
  const getCurrentToken = useCallback(async () => {
    try {
      return await firebaseAuthService.getCurrentToken();
    } catch (error) {
      setError(error.message);
      throw error;
    }
  }, []);

  // Refresh token
  const refreshToken = useCallback(async () => {
    try {
      return await firebaseAuthService.refreshToken();
    } catch (error) {
      setError(error.message);
      throw error;
    }
  }, []);

  // Get user profile from backend
  const getUserProfile = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      const userProfile = await firebaseAuthService.getUserProfile();
      setUser(userProfile);
      
      return userProfile;
    } catch (error) {
      setError(error.message);
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  // Clear error
  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // Check if user is authenticated
  const isAuthenticated = user && firebaseUser && isBackendSynced;

  // Check if email is verified
  const isEmailVerified = firebaseUser?.emailVerified || false;

  // Context value
  const value = {
    // State
    user,
    firebaseUser,
    loading,
    error,
    isAuthenticated,
    isEmailVerified,
    isBackendSynced,

    // Authentication methods
    register,
    signIn,
    signInWithGoogle,
    signOut,

    // Email methods
    sendEmailVerification,
    sendPasswordResetEmail,

    // Profile methods
    updateProfile,
    deleteAccount,
    getUserProfile,

    // Token methods
    getCurrentToken,
    refreshToken,

    // Utility methods
    clearError
  };

  return (
    <FirebaseAuthContext.Provider value={value}>
      {children}
    </FirebaseAuthContext.Provider>
  );
};

export default FirebaseAuthContext;