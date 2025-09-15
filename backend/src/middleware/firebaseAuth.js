/**
 * Firebase Authentication Middleware for STS1 Platform
 * Handles Firebase ID token verification and user authentication
 */

const firebaseConfig = require('../config/firebase');
const User = require('../models/User');
const { createAuditLog } = require('../services/auditService');
const logger = require('../utils/logger');

/**
 * Middleware to authenticate Firebase ID tokens
 */
const authenticateFirebaseToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Authorization header with Bearer token required',
          code: 'MISSING_TOKEN'
        }
      });
    }

    const idToken = authHeader.split('Bearer ')[1];
    
    if (!idToken) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Firebase ID token required',
          code: 'MISSING_TOKEN'
        }
      });
    }

    // Verify Firebase ID token
    const decodedToken = await firebaseConfig.verifyIdToken(idToken);
    
    // Find or create user in MongoDB
    let user = await User.findOne({ 
      $or: [
        { firebaseUid: decodedToken.uid },
        { email: decodedToken.email }
      ],
      deletedAt: null 
    }).populate('organizationId', 'name');

    if (!user) {
      // Create new user from Firebase token
      user = await createUserFromFirebaseToken(decodedToken, req);
    } else if (!user.firebaseUid) {
      // Link existing user with Firebase UID
      user.firebaseUid = decodedToken.uid;
      user.emailVerified = decodedToken.email_verified || user.emailVerified;
      await user.save();
    }

    // Update last login information
    user.updateLastLogin(req.ip, req.get('User-Agent'));
    await user.save();

    // Add user and Firebase token info to request
    req.user = {
      userId: user._id,
      firebaseUid: decodedToken.uid,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId?._id,
      organizationName: user.organizationId?.name,
      emailVerified: user.emailVerified,
      twoFactorEnabled: user.twoFactorEnabled,
      firebaseToken: decodedToken
    };

    // Create audit log for authentication
    await createAuditLog({
      userId: user._id,
      action: 'FIREBASE_AUTH_SUCCESS',
      resource: 'user',
      resourceId: user._id,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      details: {
        firebaseUid: decodedToken.uid,
        authTime: new Date(decodedToken.auth_time * 1000)
      }
    });

    next();
  } catch (error) {
    logger.error('Firebase authentication error:', error);

    // Create audit log for failed authentication
    if (error.code) {
      await createAuditLog({
        userId: null,
        action: 'FIREBASE_AUTH_FAILED',
        resource: 'user',
        resourceId: null,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        details: {
          error: error.message,
          code: error.code
        }
      });
    }

    // Handle specific Firebase auth errors
    if (error.code === 'auth/id-token-expired') {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Firebase ID token has expired',
          code: 'TOKEN_EXPIRED'
        }
      });
    }

    if (error.code === 'auth/id-token-revoked') {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Firebase ID token has been revoked',
          code: 'TOKEN_REVOKED'
        }
      });
    }

    if (error.code === 'auth/invalid-id-token') {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Invalid Firebase ID token',
          code: 'INVALID_TOKEN'
        }
      });
    }

    return res.status(401).json({
      success: false,
      error: {
        message: 'Authentication failed',
        code: 'AUTH_FAILED'
      }
    });
  }
};

/**
 * Create user from Firebase token
 */
const createUserFromFirebaseToken = async (decodedToken, req) => {
  try {
    const { uid, email, name, email_verified, phone_number } = decodedToken;
    
    // Parse display name
    const nameParts = (name || email.split('@')[0]).split(' ');
    const firstName = nameParts[0] || 'User';
    const lastName = nameParts.slice(1).join(' ') || '';

    // Create user in MongoDB
    const userData = {
      firebaseUid: uid,
      email: email.toLowerCase(),
      firstName,
      lastName,
      emailVerified: email_verified || false,
      phoneNumber: phone_number || null,
      role: 'member',
      passwordHash: 'firebase-auth', // Placeholder since Firebase handles auth
      isActive: true
    };

    const user = new User(userData);
    await user.save();

    // Create audit log for user creation
    await createAuditLog({
      userId: user._id,
      action: 'USER_CREATED_FROM_FIREBASE',
      resource: 'user',
      resourceId: user._id,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      details: {
        firebaseUid: uid,
        email,
        provider: 'firebase'
      }
    });

    logger.info('User created from Firebase token', {
      userId: user._id,
      firebaseUid: uid,
      email
    });

    return user;
  } catch (error) {
    logger.error('Failed to create user from Firebase token:', error);
    throw error;
  }
};

/**
 * Middleware to check if user has specific role
 */
const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Authentication required',
          code: 'AUTH_REQUIRED'
        }
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: {
          message: 'Insufficient permissions',
          code: 'INSUFFICIENT_PERMISSIONS',
          requiredRoles: roles,
          userRole: req.user.role
        }
      });
    }

    next();
  };
};

/**
 * Middleware to check if user belongs to organization
 */
const requireOrganization = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      error: {
        message: 'Authentication required',
        code: 'AUTH_REQUIRED'
      }
    });
  }

  if (!req.user.organizationId) {
    return res.status(403).json({
      success: false,
      error: {
        message: 'Organization membership required',
        code: 'ORGANIZATION_REQUIRED'
      }
    });
  }

  next();
};

/**
 * Middleware to check if email is verified
 */
const requireEmailVerification = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      error: {
        message: 'Authentication required',
        code: 'AUTH_REQUIRED'
      }
    });
  }

  if (!req.user.emailVerified) {
    return res.status(403).json({
      success: false,
      error: {
        message: 'Email verification required',
        code: 'EMAIL_NOT_VERIFIED'
      }
    });
  }

  next();
};

/**
 * Optional authentication middleware (doesn't fail if no token)
 */
const optionalFirebaseAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }

    const idToken = authHeader.split('Bearer ')[1];
    
    if (!idToken) {
      return next();
    }

    // Verify Firebase ID token
    const decodedToken = await firebaseConfig.verifyIdToken(idToken);
    
    // Find user in MongoDB
    const user = await User.findOne({ 
      $or: [
        { firebaseUid: decodedToken.uid },
        { email: decodedToken.email }
      ],
      deletedAt: null 
    }).populate('organizationId', 'name');

    if (user) {
      req.user = {
        userId: user._id,
        firebaseUid: decodedToken.uid,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId?._id,
        organizationName: user.organizationId?.name,
        emailVerified: user.emailVerified,
        twoFactorEnabled: user.twoFactorEnabled,
        firebaseToken: decodedToken
      };
    }

    next();
  } catch (error) {
    // Don't fail on optional auth, just continue without user
    logger.debug('Optional Firebase auth failed:', error.message);
    next();
  }
};

module.exports = {
  authenticateFirebaseToken,
  requireRole,
  requireOrganization,
  requireEmailVerification,
  optionalFirebaseAuth,
  createUserFromFirebaseToken
};