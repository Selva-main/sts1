/**
 * Firebase Authentication Service for STS1 Platform Frontend
 * Handles Firebase authentication integration with React
 */

import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  onAuthStateChanged,
  deleteUser,
  reauthenticateWithCredential,
  EmailAuthProvider,
  FacebookAuthProvider,
  TwitterAuthProvider,
  GithubAuthProvider,
  OAuthProvider
} from 'firebase/auth';

// Import Firebase configuration and services
import firebaseConfig, { 
  auth, 
  googleProvider, 
  facebookProvider, 
  twitterProvider, 
  githubProvider, 
  microsoftProvider,
  handleFirebaseError,
  isFirebaseConfigured 
} from '../config/firebase';

// Import API service
import { apiService } from './api';

class FirebaseAuthService {
  constructor() {
    // Check if Firebase is configured
    if (!isFirebaseConfigured()) {
      console.warn('Firebase is not configured. Authentication features will be limited.');
      this.auth = null;
      this.isConfigured = false;
    } else {
      this.auth = auth;
      this.isConfigured = true;
    }
    
    this.currentUser = null;
    this.authStateListeners = [];
    this.providers = {
      google: googleProvider,
      facebook: facebookProvider,
      twitter: twitterProvider,
      github: githubProvider,
      microsoft: microsoftProvider
    };
    
    // Set up auth state listener if Firebase is configured
    if (this.isConfigured) {
      this.setupAuthStateListener();
    }
  }

  /**
   * Set up authentication state listener
   */
  setupAuthStateListener() {
    onAuthStateChanged(this.auth, async (user) => {
      this.currentUser = user;
      
      if (user) {
        try {
          // Get Firebase ID token
          const idToken = await user.getIdToken();
          
          // Verify token with backend and sync user data
          await this.syncUserWithBackend(idToken);
          
          // Store token for API requests
          localStorage.setItem('firebaseToken', idToken);
          
          // Notify listeners
          this.notifyAuthStateListeners(user, true);
        } catch (error) {
          console.error('Error syncing user with backend:', error);
          this.notifyAuthStateListeners(user, false);
        }
      } else {
        // Clear stored token
        localStorage.removeItem('firebaseToken');
        localStorage.removeItem('userData');
        
        // Notify listeners
        this.notifyAuthStateListeners(null, false);
      }
    });
  }

  /**
   * Sync Firebase user with backend
   */
  async syncUserWithBackend(idToken) {
    try {
      const response = await apiService.post('/firebase-auth/verify-token', {
        idToken
      });

      if (response.success) {
        // Store user data
        localStorage.setItem('userData', JSON.stringify(response.user));
        return response.user;
      } else {
        throw new Error(response.error?.message || 'Failed to sync user with backend');
      }
    } catch (error) {
      console.error('Backend sync error:', error);
      throw error;
    }
  }

  /**
   * Register new user with email and password
   */
  async registerWithEmail(email, password, firstName, lastName, phoneNumber = null) {
    try {
      if (!this.isConfigured) {
        throw new Error('Firebase is not configured');
      }

      // Create user in Firebase
      const userCredential = await createUserWithEmailAndPassword(this.auth, email, password);
      const user = userCredential.user;

      // Update Firebase profile
      await updateProfile(user, {
        displayName: `${firstName} ${lastName}`
      });

      // Send email verification
      await sendEmailVerification(user);

      // Get ID token
      const idToken = await user.getIdToken();

      // Register user in backend
      const response = await apiService.post('/firebase-auth/register', {
        email,
        password,
        firstName,
        lastName,
        phoneNumber
      });

      if (!response.success) {
        // If backend registration fails, delete Firebase user
        await deleteUser(user);
        throw new Error(response.error?.message || 'Registration failed');
      }

      return {
        user: response.user,
        needsEmailVerification: true
      };
    } catch (error) {
      console.error('Registration error:', error);
      throw this.handleFirebaseError(error);
    }
  }

  /**
   * Sign in with email and password
   */
  async signInWithEmail(email, password) {
    try {
      if (!this.isConfigured) {
        throw new Error('Firebase is not configured');
      }

      const userCredential = await signInWithEmailAndPassword(this.auth, email, password);
      const user = userCredential.user;

      // Get ID token
      const idToken = await user.getIdToken();

      // Verify with backend
      const userData = await this.syncUserWithBackend(idToken);

      return {
        user: userData,
        firebaseUser: user
      };
    } catch (error) {
      console.error('Sign in error:', error);
      throw this.handleFirebaseError(error);
    }
  }

  /**
   * Sign in with social provider
   */
  async signInWithProvider(providerName) {
    try {
      if (!this.isConfigured) {
        throw new Error('Firebase is not configured');
      }

      const provider = this.providers[providerName];
      if (!provider) {
        throw new Error(`Provider ${providerName} is not supported`);
      }

      const result = await signInWithPopup(this.auth, provider);
      const user = result.user;

      // Get ID token
      const idToken = await user.getIdToken();

      // Verify with backend
      const userData = await this.syncUserWithBackend(idToken);

      return {
        user: userData,
        firebaseUser: user,
        provider: providerName
      };
    } catch (error) {
      console.error(`${providerName} sign in error:`, error);
      throw this.handleFirebaseError(error);
    }
  }

  /**
   * Sign in with Google
   */
  async signInWithGoogle() {
    return this.signInWithProvider('google');
  }

  /**
   * Sign in with Facebook
   */
  async signInWithFacebook() {
    return this.signInWithProvider('facebook');
  }

  /**
   * Sign in with Twitter
   */
  async signInWithTwitter() {
    return this.signInWithProvider('twitter');
  }

  /**
   * Sign in with GitHub
   */
  async signInWithGithub() {
    return this.signInWithProvider('github');
  }

  /**
   * Sign in with Microsoft
   */
  async signInWithMicrosoft() {
    return this.signInWithProvider('microsoft');
  }

  /**
   * Sign out user
   */
  async signOut() {
    try {
      // Notify backend about logout
      const token = localStorage.getItem('firebaseToken');
      if (token) {
        try {
          await apiService.post('/firebase-auth/logout', {}, {
            headers: {
              Authorization: `Bearer ${token}`
            }
          });
        } catch (error) {
          console.warn('Backend logout failed:', error);
        }
      }

      // Sign out from Firebase
      await signOut(this.auth);

      // Clear local storage
      localStorage.removeItem('firebaseToken');
      localStorage.removeItem('userData');

      return true;
    } catch (error) {
      console.error('Sign out error:', error);
      throw error;
    }
  }

  /**
   * Send email verification
   */
  async sendEmailVerification() {
    try {
      if (!this.currentUser) {
        throw new Error('No user is currently signed in');
      }

      await sendEmailVerification(this.currentUser);
      return true;
    } catch (error) {
      console.error('Send email verification error:', error);
      throw this.handleFirebaseError(error);
    }
  }

  /**
   * Send password reset email
   */
  async sendPasswordResetEmail(email) {
    try {
      await sendPasswordResetEmail(this.auth, email);
      return true;
    } catch (error) {
      console.error('Send password reset error:', error);
      throw this.handleFirebaseError(error);
    }
  }

  /**
   * Update user profile
   */
  async updateUserProfile(profileData) {
    try {
      if (!this.currentUser) {
        throw new Error('No user is currently signed in');
      }

      // Update Firebase profile
      if (profileData.displayName) {
        await updateProfile(this.currentUser, {
          displayName: profileData.displayName
        });
      }

      // Update backend profile
      const token = await this.currentUser.getIdToken();
      const response = await apiService.put('/firebase-auth/profile', profileData, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (!response.success) {
        throw new Error(response.error?.message || 'Profile update failed');
      }

      // Update stored user data
      localStorage.setItem('userData', JSON.stringify(response.user));

      return response.user;
    } catch (error) {
      console.error('Update profile error:', error);
      throw error;
    }
  }

  /**
   * Delete user account
   */
  async deleteAccount(password) {
    try {
      if (!this.currentUser) {
        throw new Error('No user is currently signed in');
      }

      // Re-authenticate user before deletion
      const credential = EmailAuthProvider.credential(
        this.currentUser.email,
        password
      );
      await reauthenticateWithCredential(this.currentUser, credential);

      // Delete from backend first
      const token = await this.currentUser.getIdToken();
      const response = await apiService.delete('/firebase-auth/account', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (!response.success) {
        throw new Error(response.error?.message || 'Account deletion failed');
      }

      // Delete from Firebase
      await deleteUser(this.currentUser);

      // Clear local storage
      localStorage.removeItem('firebaseToken');
      localStorage.removeItem('userData');

      return true;
    } catch (error) {
      console.error('Delete account error:', error);
      throw this.handleFirebaseError(error);
    }
  }

  /**
   * Get current user
   */
  getCurrentUser() {
    return this.currentUser;
  }

  /**
   * Get stored user data
   */
  getStoredUserData() {
    try {
      const userData = localStorage.getItem('userData');
      return userData ? JSON.parse(userData) : null;
    } catch (error) {
      console.error('Error parsing stored user data:', error);
      return null;
    }
  }

  /**
   * Get current Firebase ID token
   */
  async getCurrentToken() {
    try {
      if (!this.currentUser) {
        return null;
      }

      return await this.currentUser.getIdToken();
    } catch (error) {
      console.error('Error getting current token:', error);
      return null;
    }
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated() {
    return !!this.currentUser;
  }

  /**
   * Check if user's email is verified
   */
  isEmailVerified() {
    return this.currentUser?.emailVerified || false;
  }

  /**
   * Add auth state change listener
   */
  onAuthStateChange(callback) {
    this.authStateListeners.push(callback);
    
    // Return unsubscribe function
    return () => {
      this.authStateListeners = this.authStateListeners.filter(
        listener => listener !== callback
      );
    };
  }

  /**
   * Notify auth state listeners
   */
  notifyAuthStateListeners(user, isBackendSynced) {
    this.authStateListeners.forEach(callback => {
      try {
        callback(user, isBackendSynced);
      } catch (error) {
        console.error('Auth state listener error:', error);
      }
    });
  }

  /**
   * Handle Firebase errors
   */
  handleFirebaseError(error) {
    // Use the centralized error handler from Firebase config
    if (handleFirebaseError) {
      const message = handleFirebaseError(error);
      return new Error(message);
    }

    // Fallback error handling
    const errorMessages = {
      'auth/user-not-found': 'No user found with this email address.',
      'auth/wrong-password': 'Incorrect password.',
      'auth/email-already-in-use': 'An account with this email already exists.',
      'auth/weak-password': 'Password is too weak.',
      'auth/invalid-email': 'Invalid email address.',
      'auth/user-disabled': 'This account has been disabled.',
      'auth/too-many-requests': 'Too many failed attempts. Please try again later.',
      'auth/network-request-failed': 'Network error. Please check your connection.',
      'auth/popup-closed-by-user': 'Sign-in popup was closed.',
      'auth/cancelled-popup-request': 'Sign-in was cancelled.',
      'auth/popup-blocked': 'Sign-in popup was blocked by the browser.',
      'auth/requires-recent-login': 'Please sign in again to complete this action.',
      'auth/invalid-credential': 'Invalid credentials provided.',
      'auth/credential-already-in-use': 'This credential is already associated with another account.'
    };

    const message = errorMessages[error.code] || error.message || 'An unexpected error occurred.';
    
    return new Error(message);
  }

  /**
   * Get available authentication providers
   */
  getAvailableProviders() {
    if (!this.isConfigured) {
      return [];
    }

    const enabledProviders = [];
    
    if (process.env.REACT_APP_ENABLE_GOOGLE_AUTH === 'true') {
      enabledProviders.push('google');
    }
    if (process.env.REACT_APP_ENABLE_FACEBOOK_AUTH === 'true') {
      enabledProviders.push('facebook');
    }
    if (process.env.REACT_APP_ENABLE_TWITTER_AUTH === 'true') {
      enabledProviders.push('twitter');
    }
    if (process.env.REACT_APP_ENABLE_GITHUB_AUTH === 'true') {
      enabledProviders.push('github');
    }
    if (process.env.REACT_APP_ENABLE_MICROSOFT_AUTH === 'true') {
      enabledProviders.push('microsoft');
    }

    return enabledProviders;
  }

  /**
   * Check if Firebase is configured and ready
   */
  isReady() {
    return this.isConfigured;
  }

  /**
   * Get Firebase configuration status
   */
  getConfigurationStatus() {
    return {
      isConfigured: this.isConfigured,
      availableProviders: this.getAvailableProviders(),
      features: {
        emailVerification: process.env.REACT_APP_ENABLE_EMAIL_VERIFICATION === 'true',
        twoFactorAuth: process.env.REACT_APP_ENABLE_2FA === 'true',
        socialAuth: this.getAvailableProviders().length > 0
      }
    };
  }

  /**
   * Link social account to existing user
   */
  async linkSocialAccount(providerName) {
    try {
      if (!this.isConfigured) {
        throw new Error('Firebase is not configured');
      }

      if (!this.currentUser) {
        throw new Error('No user is currently signed in');
      }

      const provider = this.providers[providerName];
      if (!provider) {
        throw new Error(`Provider ${providerName} is not supported`);
      }

      const result = await linkWithPopup(this.currentUser, provider);
      
      // Update backend with linked account
      const token = await this.currentUser.getIdToken();
      const response = await apiService.post('/firebase-auth/link-account', {
        provider: providerName,
        providerId: result.user.providerData.find(p => p.providerId === provider.providerId)?.uid
      }, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (!response.success) {
        throw new Error(response.error?.message || 'Failed to link account');
      }

      return result;
    } catch (error) {
      console.error(`Link ${providerName} account error:`, error);
      throw this.handleFirebaseError(error);
    }
  }

  /**
   * Unlink social account from user
   */
  async unlinkSocialAccount(providerId) {
    try {
      if (!this.isConfigured) {
        throw new Error('Firebase is not configured');
      }

      if (!this.currentUser) {
        throw new Error('No user is currently signed in');
      }

      await unlink(this.currentUser, providerId);
      
      // Update backend
      const token = await this.currentUser.getIdToken();
      const response = await apiService.post('/firebase-auth/unlink-account', {
        providerId
      }, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (!response.success) {
        throw new Error(response.error?.message || 'Failed to unlink account');
      }

      return true;
    } catch (error) {
      console.error('Unlink account error:', error);
      throw this.handleFirebaseError(error);
    }
  }

  /**
   * Refresh current user token
   */
  async refreshToken() {
    try {
      if (!this.currentUser) {
        throw new Error('No user is currently signed in');
      }

      const token = await this.currentUser.getIdToken(true); // Force refresh
      localStorage.setItem('firebaseToken', token);
      
      return token;
    } catch (error) {
      console.error('Token refresh error:', error);
      throw error;
    }
  }

  /**
   * Get user profile from backend
   */
  async getUserProfile() {
    try {
      const token = await this.getCurrentToken();
      if (!token) {
        throw new Error('No authentication token available');
      }

      const response = await apiService.get('/firebase-auth/profile', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (!response.success) {
        throw new Error(response.error?.message || 'Failed to get user profile');
      }

      // Update stored user data
      localStorage.setItem('userData', JSON.stringify(response.user));

      return response.user;
    } catch (error) {
      console.error('Get user profile error:', error);
      throw error;
    }
  }
}

// Export singleton instance
export const firebaseAuthService = new FirebaseAuthService();
export default firebaseAuthService;