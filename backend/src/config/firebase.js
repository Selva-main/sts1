/**
 * Firebase Configuration for STS1 Platform
 * Firebase Admin SDK setup for authentication and user management
 */

const admin = require('firebase-admin');
const logger = require('../utils/logger');

class FirebaseConfig {
  constructor() {
    this.app = null;
    this.auth = null;
    this.isInitialized = false;
  }

  /**
   * Initialize Firebase Admin SDK
   */
  initialize() {
    try {
      // Check if Firebase is already initialized
      if (this.isInitialized) {
        return this.app;
      }

      // Initialize Firebase Admin SDK
      const serviceAccount = this.getServiceAccountConfig();
      
      this.app = admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: process.env.FIREBASE_PROJECT_ID,
        databaseURL: process.env.FIREBASE_DATABASE_URL,
        storageBucket: process.env.FIREBASE_STORAGE_BUCKET
      });

      this.auth = admin.auth();
      this.isInitialized = true;

      logger.info('Firebase Admin SDK initialized successfully', {
        projectId: process.env.FIREBASE_PROJECT_ID
      });

      return this.app;
    } catch (error) {
      logger.error('Failed to initialize Firebase Admin SDK:', error);
      throw error;
    }
  }

  /**
   * Get service account configuration
   */
  getServiceAccountConfig() {
    // Option 1: Use service account key file
    if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY_PATH) {
      return require(process.env.FIREBASE_SERVICE_ACCOUNT_KEY_PATH);
    }

    // Option 2: Use environment variables
    if (process.env.FIREBASE_PRIVATE_KEY) {
      return {
        type: 'service_account',
        project_id: process.env.FIREBASE_PROJECT_ID,
        private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
        private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        client_email: process.env.FIREBASE_CLIENT_EMAIL,
        client_id: process.env.FIREBASE_CLIENT_ID,
        auth_uri: 'https://accounts.google.com/o/oauth2/auth',
        token_uri: 'https://oauth2.googleapis.com/token',
        auth_provider_x509_cert_url: 'https://www.googleapis.com/oauth2/v1/certs',
        client_x509_cert_url: `https://www.googleapis.com/robot/v1/metadata/x509/${encodeURIComponent(process.env.FIREBASE_CLIENT_EMAIL)}`
      };
    }

    throw new Error('Firebase service account configuration not found. Please set FIREBASE_SERVICE_ACCOUNT_KEY_PATH or Firebase environment variables.');
  }

  /**
   * Get Firebase Auth instance
   */
  getAuth() {
    if (!this.isInitialized) {
      this.initialize();
    }
    return this.auth;
  }

  /**
   * Get Firebase App instance
   */
  getApp() {
    if (!this.isInitialized) {
      this.initialize();
    }
    return this.app;
  }

  /**
   * Verify Firebase ID token
   */
  async verifyIdToken(idToken) {
    try {
      const auth = this.getAuth();
      const decodedToken = await auth.verifyIdToken(idToken);
      
      logger.debug('Firebase ID token verified successfully', {
        uid: decodedToken.uid,
        email: decodedToken.email
      });

      return decodedToken;
    } catch (error) {
      logger.error('Firebase ID token verification failed:', error);
      throw error;
    }
  }

  /**
   * Create custom token for user
   */
  async createCustomToken(uid, additionalClaims = {}) {
    try {
      const auth = this.getAuth();
      const customToken = await auth.createCustomToken(uid, additionalClaims);
      
      logger.debug('Firebase custom token created', { uid });
      
      return customToken;
    } catch (error) {
      logger.error('Failed to create Firebase custom token:', error);
      throw error;
    }
  }

  /**
   * Get user by UID
   */
  async getUserByUid(uid) {
    try {
      const auth = this.getAuth();
      const userRecord = await auth.getUser(uid);
      
      return userRecord;
    } catch (error) {
      logger.error('Failed to get Firebase user:', error);
      throw error;
    }
  }

  /**
   * Get user by email
   */
  async getUserByEmail(email) {
    try {
      const auth = this.getAuth();
      const userRecord = await auth.getUserByEmail(email);
      
      return userRecord;
    } catch (error) {
      if (error.code === 'auth/user-not-found') {
        return null;
      }
      logger.error('Failed to get Firebase user by email:', error);
      throw error;
    }
  }

  /**
   * Create Firebase user
   */
  async createUser(userData) {
    try {
      const auth = this.getAuth();
      const userRecord = await auth.createUser({
        uid: userData.uid,
        email: userData.email,
        emailVerified: userData.emailVerified || false,
        password: userData.password,
        displayName: userData.displayName,
        phoneNumber: userData.phoneNumber,
        disabled: userData.disabled || false
      });

      logger.info('Firebase user created successfully', {
        uid: userRecord.uid,
        email: userRecord.email
      });

      return userRecord;
    } catch (error) {
      logger.error('Failed to create Firebase user:', error);
      throw error;
    }
  }

  /**
   * Update Firebase user
   */
  async updateUser(uid, userData) {
    try {
      const auth = this.getAuth();
      const userRecord = await auth.updateUser(uid, userData);

      logger.info('Firebase user updated successfully', {
        uid: userRecord.uid,
        email: userRecord.email
      });

      return userRecord;
    } catch (error) {
      logger.error('Failed to update Firebase user:', error);
      throw error;
    }
  }

  /**
   * Delete Firebase user
   */
  async deleteUser(uid) {
    try {
      const auth = this.getAuth();
      await auth.deleteUser(uid);

      logger.info('Firebase user deleted successfully', { uid });
    } catch (error) {
      logger.error('Failed to delete Firebase user:', error);
      throw error;
    }
  }

  /**
   * Set custom user claims
   */
  async setCustomUserClaims(uid, customClaims) {
    try {
      const auth = this.getAuth();
      await auth.setCustomUserClaims(uid, customClaims);

      logger.info('Firebase custom user claims set successfully', {
        uid,
        claims: customClaims
      });
    } catch (error) {
      logger.error('Failed to set Firebase custom user claims:', error);
      throw error;
    }
  }

  /**
   * Generate email verification link
   */
  async generateEmailVerificationLink(email) {
    try {
      const auth = this.getAuth();
      const link = await auth.generateEmailVerificationLink(email, {
        url: `${process.env.FRONTEND_URL}/dashboard`,
        handleCodeInApp: true
      });

      logger.info('Email verification link generated', { email });
      
      return link;
    } catch (error) {
      logger.error('Failed to generate email verification link:', error);
      throw error;
    }
  }

  /**
   * Generate password reset link
   */
  async generatePasswordResetLink(email) {
    try {
      const auth = this.getAuth();
      const link = await auth.generatePasswordResetLink(email, {
        url: `${process.env.FRONTEND_URL}/login`,
        handleCodeInApp: true
      });

      logger.info('Password reset link generated', { email });
      
      return link;
    } catch (error) {
      logger.error('Failed to generate password reset link:', error);
      throw error;
    }
  }

  /**
   * List users with pagination
   */
  async listUsers(maxResults = 1000, pageToken = null) {
    try {
      const auth = this.getAuth();
      const listUsersResult = await auth.listUsers(maxResults, pageToken);

      return {
        users: listUsersResult.users,
        pageToken: listUsersResult.pageToken
      };
    } catch (error) {
      logger.error('Failed to list Firebase users:', error);
      throw error;
    }
  }

  /**
   * Health check for Firebase connection
   */
  async healthCheck() {
    try {
      const auth = this.getAuth();
      // Try to list users to verify connection
      await auth.listUsers(1);
      
      return {
        status: 'healthy',
        initialized: this.isInitialized,
        timestamp: new Date().toISOString(),
        projectId: process.env.FIREBASE_PROJECT_ID
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        initialized: this.isInitialized,
        error: error.message,
        timestamp: new Date().toISOString()
      };
    }
  }
}

// Export singleton instance
const firebaseConfig = new FirebaseConfig();

module.exports = firebaseConfig;