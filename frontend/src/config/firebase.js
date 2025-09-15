/**
 * Firebase Configuration for STS1 Digital Signature Platform
 * Initializes Firebase app with authentication and other services
 */

import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  connectAuthEmulator,
  GoogleAuthProvider,
  FacebookAuthProvider,
  TwitterAuthProvider,
  GithubAuthProvider,
  OAuthProvider
} from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { getPerformance } from 'firebase/performance';

// Firebase configuration from environment variables
const firebaseConfig = {
  apiKey: process.env.REACT_APP_FIREBASE_API_KEY,
  authDomain: process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.REACT_APP_FIREBASE_PROJECT_ID,
  storageBucket: process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.REACT_APP_FIREBASE_APP_ID,
  measurementId: process.env.REACT_APP_FIREBASE_MEASUREMENT_ID
};

// Validate Firebase configuration
const validateFirebaseConfig = () => {
  const requiredFields = [
    'apiKey',
    'authDomain', 
    'projectId',
    'storageBucket',
    'messagingSenderId',
    'appId'
  ];

  const missingFields = requiredFields.filter(field => !firebaseConfig[field]);
  
  if (missingFields.length > 0) {
    console.error('Missing Firebase configuration fields:', missingFields);
    throw new Error(`Firebase configuration incomplete. Missing: ${missingFields.join(', ')}`);
  }
};

// Initialize Firebase only if configuration is valid
let app;
let auth;
let db;
let storage;
let functions;
let analytics;
let performance;

try {
  validateFirebaseConfig();
  
  // Initialize Firebase App
  app = initializeApp(firebaseConfig);
  
  // Initialize Firebase services
  auth = getAuth(app);
  db = getFirestore(app);
  storage = getStorage(app);
  functions = getFunctions(app);
  
  // Initialize Analytics (only in production and if supported)
  if (process.env.NODE_ENV === 'production') {
    isSupported().then((supported) => {
      if (supported) {
        analytics = getAnalytics(app);
        performance = getPerformance(app);
      }
    });
  }
  
  // Connect to emulators in development
  if (process.env.NODE_ENV === 'development' && process.env.REACT_APP_USE_FIREBASE_EMULATOR === 'true') {
    try {
      connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
      connectFirestoreEmulator(db, 'localhost', 8080);
      connectStorageEmulator(storage, 'localhost', 9199);
      connectFunctionsEmulator(functions, 'localhost', 5001);
      console.log('Connected to Firebase emulators');
    } catch (error) {
      console.warn('Failed to connect to Firebase emulators:', error.message);
    }
  }
  
  console.log('Firebase initialized successfully');
  
} catch (error) {
  console.error('Firebase initialization failed:', error);
  
  // Create mock services for development when Firebase is not configured
  if (process.env.NODE_ENV === 'development') {
    console.warn('Using mock Firebase services for development');
    auth = null;
    db = null;
    storage = null;
    functions = null;
    analytics = null;
    performance = null;
  } else {
    throw error;
  }
}

// Authentication providers
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('email');
googleProvider.addScope('profile');

export const facebookProvider = new FacebookAuthProvider();
facebookProvider.addScope('email');

export const twitterProvider = new TwitterAuthProvider();

export const githubProvider = new GithubAuthProvider();
githubProvider.addScope('user:email');

// Microsoft provider (Azure AD)
export const microsoftProvider = new OAuthProvider('microsoft.com');
microsoftProvider.addScope('email');
microsoftProvider.addScope('profile');

// Custom provider configurations
export const providerConfigs = {
  google: {
    provider: googleProvider,
    scopes: ['email', 'profile'],
    customParameters: {
      prompt: 'select_account'
    }
  },
  facebook: {
    provider: facebookProvider,
    scopes: ['email'],
    customParameters: {}
  },
  twitter: {
    provider: twitterProvider,
    scopes: [],
    customParameters: {}
  },
  github: {
    provider: githubProvider,
    scopes: ['user:email'],
    customParameters: {}
  },
  microsoft: {
    provider: microsoftProvider,
    scopes: ['email', 'profile'],
    customParameters: {
      tenant: process.env.REACT_APP_AZURE_TENANT_ID || 'common'
    }
  }
};

// Firebase service configuration
export const firebaseServices = {
  auth: {
    enabled: !!auth,
    persistence: 'local', // 'local', 'session', 'none'
    emailVerificationRequired: process.env.REACT_APP_ENABLE_EMAIL_VERIFICATION === 'true',
    multiFactorEnabled: process.env.REACT_APP_ENABLE_2FA === 'true'
  },
  firestore: {
    enabled: !!db,
    cacheSizeBytes: 40 * 1024 * 1024, // 40MB
    enablePersistence: true
  },
  storage: {
    enabled: !!storage,
    maxUploadSize: 100 * 1024 * 1024, // 100MB
    allowedFileTypes: ['image/*', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
  },
  functions: {
    enabled: !!functions,
    region: process.env.REACT_APP_FIREBASE_FUNCTIONS_REGION || 'us-central1'
  },
  analytics: {
    enabled: !!analytics && process.env.REACT_APP_ENABLE_ANALYTICS === 'true',
    anonymizeIp: true,
    cookieUpdate: false
  }
};

// Error handling utilities
export const handleFirebaseError = (error) => {
  const errorMessages = {
    'auth/user-not-found': 'No user found with this email address.',
    'auth/wrong-password': 'Incorrect password.',
    'auth/email-already-in-use': 'An account with this email already exists.',
    'auth/weak-password': 'Password should be at least 6 characters.',
    'auth/invalid-email': 'Invalid email address.',
    'auth/user-disabled': 'This account has been disabled.',
    'auth/too-many-requests': 'Too many failed attempts. Please try again later.',
    'auth/network-request-failed': 'Network error. Please check your connection.',
    'auth/popup-closed-by-user': 'Sign-in popup was closed before completion.',
    'auth/cancelled-popup-request': 'Sign-in was cancelled.',
    'auth/popup-blocked': 'Sign-in popup was blocked by the browser.',
    'auth/operation-not-allowed': 'This sign-in method is not enabled.',
    'auth/invalid-verification-code': 'Invalid verification code.',
    'auth/invalid-verification-id': 'Invalid verification ID.',
    'auth/code-expired': 'Verification code has expired.',
    'auth/missing-verification-code': 'Verification code is required.',
    'auth/missing-verification-id': 'Verification ID is required.',
    'auth/quota-exceeded': 'SMS quota exceeded. Please try again later.',
    'auth/invalid-phone-number': 'Invalid phone number format.',
    'auth/missing-phone-number': 'Phone number is required.',
    'auth/requires-recent-login': 'Please sign in again to complete this action.',
    'auth/credential-already-in-use': 'This credential is already associated with another account.',
    'auth/account-exists-with-different-credential': 'An account already exists with the same email but different sign-in credentials.'
  };

  return errorMessages[error.code] || error.message || 'An unexpected error occurred.';
};

// Firebase utilities
export const isFirebaseConfigured = () => {
  return !!(firebaseConfig.apiKey && firebaseConfig.projectId);
};

export const getFirebaseErrorCode = (error) => {
  return error?.code || 'unknown-error';
};

export const isNetworkError = (error) => {
  return error?.code === 'auth/network-request-failed' || 
         error?.message?.includes('network') ||
         error?.message?.includes('offline');
};

// Export Firebase services
export {
  app,
  auth,
  db,
  storage,
  functions,
  analytics,
  performance
};

// Default export
export default {
  app,
  auth,
  db,
  storage,
  functions,
  analytics,
  performance,
  providers: providerConfigs,
  services: firebaseServices,
  handleError: handleFirebaseError,
  isConfigured: isFirebaseConfigured
};