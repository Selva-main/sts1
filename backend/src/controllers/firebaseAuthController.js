/**
 * Firebase Authentication Controller for STS1 Platform
 * Handles Firebase-based authentication, user registration, and profile management
 */

const firebaseConfig = require('../config/firebase');
const User = require('../models/User');
const { sendEmail } = require('../services/emailService');
const { createAuditLog } = require('../services/auditService');
const logger = require('../utils/logger');
const rateLimit = require('express-rate-limit');

class FirebaseAuthController {
  constructor() {
    // Rate limiting for sensitive operations
    this.authLimiter = rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 10, // Limit each IP to 10 requests per windowMs
      message: {
        success: false,
        error: {
          message: 'Too many authentication attempts, please try again later',
          code: 'RATE_LIMIT_EXCEEDED'
        }
      },
      standardHeaders: true,
      legacyHeaders: false
    });

    this.emailLimiter = rateLimit({
      windowMs: 60 * 60 * 1000, // 1 hour
      max: 5, // Limit each IP to 5 email requests per hour
      message: {
        success: false,
        error: {
          message: 'Too many email requests, please try again later',
          code: 'EMAIL_RATE_LIMIT_EXCEEDED'
        }
      }
    });
  }

  /**
   * Verify Firebase ID Token and authenticate user
   */
  async verifyToken(req, res) {
    try {
      const { idToken } = req.body;

      if (!idToken) {
        return res.status(400).json({
          success: false,
          error: {
            message: 'Firebase ID token is required',
            code: 'MISSING_TOKEN'
          }
        });
      }

      // Verify Firebase ID token
      const decodedToken = await firebaseConfig.verifyIdToken(idToken);
      
      // Find or create user in MongoDB
      let user = await User.findByEmailOrFirebaseUid(decodedToken.email, decodedToken.uid);

      if (!user) {
        // Create new user from Firebase token
        user = await this.createUserFromFirebaseToken(decodedToken, req);
      } else if (!user.firebaseUid) {
        // Link existing user with Firebase UID
        user.firebaseUid = decodedToken.uid;
        user.emailVerified = decodedToken.email_verified || user.emailVerified;
        await user.save();
      }

      // Update last login information
      user.updateLastLogin(req.ip, req.get('User-Agent'));
      await user.save();

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'FIREBASE_LOGIN_SUCCESS',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        details: {
          firebaseUid: decodedToken.uid,
          authTime: new Date(decodedToken.auth_time * 1000)
        }
      });

      logger.info('Firebase authentication successful', {
        userId: user._id,
        firebaseUid: decodedToken.uid,
        email: user.email
      });

      res.json({
        success: true,
        message: 'Authentication successful',
        user: {
          id: user._id,
          firebaseUid: user.firebaseUid,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          organizationId: user.organizationId,
          organizationName: user.organizationId?.name,
          phoneNumber: user.phoneNumber,
          emailVerified: user.emailVerified,
          twoFactorEnabled: user.twoFactorEnabled,
          aadhaarVerified: user.aadhaarVerified,
          eMudhraCertified: user.eMudhraCertified,
          lastLoginAt: user.lastLoginAt,
          createdAt: user.createdAt
        },
        firebaseToken: {
          uid: decodedToken.uid,
          email: decodedToken.email,
          emailVerified: decodedToken.email_verified,
          authTime: new Date(decodedToken.auth_time * 1000),
          issuedAt: new Date(decodedToken.iat * 1000),
          expiresAt: new Date(decodedToken.exp * 1000)
        }
      });
    } catch (error) {
      logger.error('Firebase token verification error:', error);

      // Create audit log for failed authentication
      await createAuditLog({
        userId: null,
        action: 'FIREBASE_LOGIN_FAILED',
        resource: 'user',
        resourceId: null,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        details: {
          error: error.message,
          code: error.code
        }
      });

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

      res.status(500).json({
        success: false,
        error: {
          message: 'Authentication failed',
          code: 'AUTH_FAILED'
        }
      });
    }
  }

  /**
   * Register new user with Firebase
   */
  async register(req, res) {
    try {
      const { email, password, firstName, lastName, phoneNumber, organizationId } = req.body;

      // Validate required fields
      if (!email || !password || !firstName || !lastName) {
        return res.status(400).json({
          success: false,
          error: {
            message: 'Email, password, first name, and last name are required',
            code: 'MISSING_REQUIRED_FIELDS'
          }
        });
      }

      // Check if user already exists
      const existingUser = await User.findByEmail(email);
      if (existingUser) {
        return res.status(409).json({
          success: false,
          error: {
            message: 'User with this email already exists',
            code: 'USER_EXISTS'
          }
        });
      }

      // Create user in Firebase
      const firebaseUser = await firebaseConfig.createUser({
        email: email.toLowerCase(),
        password,
        displayName: `${firstName} ${lastName}`,
        phoneNumber,
        emailVerified: false
      });

      // Create user in MongoDB
      const userData = {
        firebaseUid: firebaseUser.uid,
        email: email.toLowerCase(),
        firstName,
        lastName,
        phoneNumber,
        organizationId,
        emailVerified: false,
        role: 'member',
        passwordHash: 'firebase-auth', // Placeholder since Firebase handles auth
        isActive: true
      };

      const user = new User(userData);
      await user.save();

      // Generate email verification link
      const verificationLink = await firebaseConfig.generateEmailVerificationLink(email);

      // Send verification email
      await sendEmail({
        to: email,
        subject: 'Verify your STS1 Platform account',
        template: 'email-verification',
        data: {
          firstName,
          verificationUrl: verificationLink,
          platformName: 'STS1 Platform',
          email
        }
      });

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'FIREBASE_USER_REGISTERED',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        details: {
          firebaseUid: firebaseUser.uid,
          email
        }
      });

      logger.info('Firebase user registered successfully', {
        userId: user._id,
        firebaseUid: firebaseUser.uid,
        email
      });

      res.status(201).json({
        success: true,
        message: 'User registered successfully. Please check your email for verification.',
        user: {
          id: user._id,
          firebaseUid: user.firebaseUid,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          emailVerified: user.emailVerified
        }
      });
    } catch (error) {
      logger.error('Firebase registration error:', error);

      // Handle Firebase-specific errors
      if (error.code === 'auth/email-already-exists') {
        return res.status(409).json({
          success: false,
          error: {
            message: 'User with this email already exists',
            code: 'USER_EXISTS'
          }
        });
      }

      if (error.code === 'auth/invalid-email') {
        return res.status(400).json({
          success: false,
          error: {
            message: 'Invalid email address',
            code: 'INVALID_EMAIL'
          }
        });
      }

      if (error.code === 'auth/weak-password') {
        return res.status(400).json({
          success: false,
          error: {
            message: 'Password is too weak',
            code: 'WEAK_PASSWORD'
          }
        });
      }

      res.status(500).json({
        success: false,
        error: {
          message: 'Registration failed',
          code: 'REGISTRATION_FAILED'
        }
      });
    }
  }

  /**
   * Send email verification link
   */
  async sendEmailVerification(req, res) {
    try {
      const { email } = req.body;

      if (!email) {
        return res.status(400).json({
          success: false,
          error: {
            message: 'Email is required',
            code: 'MISSING_EMAIL'
          }
        });
      }

      // Check if user exists
      const user = await User.findByEmail(email);
      if (!user) {
        // Don't reveal if user exists or not
        return res.json({
          success: true,
          message: 'If an account with that email exists, a verification link has been sent.'
        });
      }

      if (user.emailVerified) {
        return res.status(400).json({
          success: false,
          error: {
            message: 'Email is already verified',
            code: 'EMAIL_ALREADY_VERIFIED'
          }
        });
      }

      // Generate email verification link
      const verificationLink = await firebaseConfig.generateEmailVerificationLink(email);

      // Send verification email
      await sendEmail({
        to: email,
        subject: 'Verify your STS1 Platform account',
        template: 'email-verification',
        data: {
          firstName: user.firstName,
          verificationUrl: verificationLink,
          platformName: 'STS1 Platform',
          email
        }
      });

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'EMAIL_VERIFICATION_SENT',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      logger.info('Email verification sent', { userId: user._id, email });

      res.json({
        success: true,
        message: 'If an account with that email exists, a verification link has been sent.'
      });
    } catch (error) {
      logger.error('Send email verification error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to send verification email',
          code: 'EMAIL_SEND_FAILED'
        }
      });
    }
  }

  /**
   * Send password reset link
   */
  async sendPasswordReset(req, res) {
    try {
      const { email } = req.body;

      if (!email) {
        return res.status(400).json({
          success: false,
          error: {
            message: 'Email is required',
            code: 'MISSING_EMAIL'
          }
        });
      }

      // Check if user exists
      const user = await User.findByEmail(email);
      if (!user) {
        // Don't reveal if user exists or not
        return res.json({
          success: true,
          message: 'If an account with that email exists, a password reset link has been sent.'
        });
      }

      // Generate password reset link
      const resetLink = await firebaseConfig.generatePasswordResetLink(email);

      // Send password reset email
      await sendEmail({
        to: email,
        subject: 'Reset your STS1 Platform password',
        template: 'password-reset',
        data: {
          firstName: user.firstName,
          resetUrl: resetLink,
          platformName: 'STS1 Platform',
          email,
          expiryTime: '1 hour'
        }
      });

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'PASSWORD_RESET_SENT',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      logger.info('Password reset sent', { userId: user._id, email });

      res.json({
        success: true,
        message: 'If an account with that email exists, a password reset link has been sent.'
      });
    } catch (error) {
      logger.error('Send password reset error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to send password reset email',
          code: 'EMAIL_SEND_FAILED'
        }
      });
    }
  }

  /**
   * Get user profile
   */
  async getProfile(req, res) {
    try {
      const userId = req.user.userId;
      const user = await User.findById(userId).populate('organizationId', 'name');

      if (!user) {
        return res.status(404).json({
          success: false,
          error: {
            message: 'User not found',
            code: 'USER_NOT_FOUND'
          }
        });
      }

      res.json({
        success: true,
        user: {
          id: user._id,
          firebaseUid: user.firebaseUid,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          organizationId: user.organizationId?._id,
          organizationName: user.organizationId?.name,
          phoneNumber: user.phoneNumber,
          emailVerified: user.emailVerified,
          twoFactorEnabled: user.twoFactorEnabled,
          aadhaarVerified: user.aadhaarVerified,
          eMudhraCertified: user.eMudhraCertified,
          lastLoginAt: user.lastLoginAt,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt
        }
      });
    } catch (error) {
      logger.error('Get profile error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to get user profile',
          code: 'PROFILE_FETCH_FAILED'
        }
      });
    }
  }

  /**
   * Update user profile
   */
  async updateProfile(req, res) {
    try {
      const userId = req.user.userId;
      const { firstName, lastName, phoneNumber } = req.body;

      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({
          success: false,
          error: {
            message: 'User not found',
            code: 'USER_NOT_FOUND'
          }
        });
      }

      // Update user fields
      if (firstName) user.firstName = firstName;
      if (lastName) user.lastName = lastName;
      if (phoneNumber !== undefined) user.phoneNumber = phoneNumber;

      await user.save();

      // Update Firebase user profile
      if (user.firebaseUid) {
        await firebaseConfig.updateUser(user.firebaseUid, {
          displayName: `${user.firstName} ${user.lastName}`,
          phoneNumber: user.phoneNumber
        });
      }

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'PROFILE_UPDATED',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        details: { firstName, lastName, phoneNumber }
      });

      logger.info('Profile updated', { userId: user._id, email: user.email });

      res.json({
        success: true,
        message: 'Profile updated successfully',
        user: {
          id: user._id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          phoneNumber: user.phoneNumber
        }
      });
    } catch (error) {
      logger.error('Update profile error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to update profile',
          code: 'PROFILE_UPDATE_FAILED'
        }
      });
    }
  }

  /**
   * Delete user account
   */
  async deleteAccount(req, res) {
    try {
      const userId = req.user.userId;
      const { password } = req.body;

      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({
          success: false,
          error: {
            message: 'User not found',
            code: 'USER_NOT_FOUND'
          }
        });
      }

      // For Firebase users, we don't verify password here as Firebase handles it
      // The client should re-authenticate before calling this endpoint

      // Soft delete user in MongoDB
      user.deletedAt = new Date();
      user.isActive = false;
      await user.save();

      // Delete user from Firebase
      if (user.firebaseUid) {
        await firebaseConfig.deleteUser(user.firebaseUid);
      }

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'ACCOUNT_DELETED',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      logger.info('Account deleted', { userId: user._id, email: user.email });

      res.json({
        success: true,
        message: 'Account deleted successfully'
      });
    } catch (error) {
      logger.error('Delete account error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to delete account',
          code: 'ACCOUNT_DELETE_FAILED'
        }
      });
    }
  }

  /**
   * Create user from Firebase token
   */
  async createUserFromFirebaseToken(decodedToken, req) {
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
  }

  /**
   * Logout user
   */
  async logout(req, res) {
    try {
      const userId = req.user.userId;

      // Create audit log
      await createAuditLog({
        userId,
        action: 'FIREBASE_LOGOUT',
        resource: 'user',
        resourceId: userId,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      logger.info('User logged out', { userId });

      res.json({
        success: true,
        message: 'Logged out successfully'
      });
    } catch (error) {
      logger.error('Logout error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Logout failed',
          code: 'LOGOUT_FAILED'
        }
      });
    }
  }
}

module.exports = new FirebaseAuthController();