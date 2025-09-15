/**
 * Authentication Controller for STS1 Platform
 * Handles user authentication, registration, and security features
 */

const jwt = require('jsonwebtoken');
const speakeasy = require('speakeasy');
const QRCode = require('qrcode');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const { sendEmail } = require('../services/emailService');
const { createAuditLog } = require('../services/auditService');
const logger = require('../utils/logger');

class AuthController {
  constructor() {
    // No need to instantiate User model with MongoDB/Mongoose
    
    // Rate limiting for sensitive operations
    this.loginLimiter = rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 5, // 5 attempts per window
      message: { error: 'Too many login attempts, please try again later' },
      standardHeaders: true,
      legacyHeaders: false,
    });

    this.registerLimiter = rateLimit({
      windowMs: 60 * 60 * 1000, // 1 hour
      max: 3, // 3 registrations per hour per IP
      message: { error: 'Too many registration attempts, please try again later' },
    });
  }

  /**
   * User Registration
   */
  async register(req, res) {
    try {
      const { email, password, firstName, lastName, organizationId, phoneNumber } = req.body;

      // Validate input
      if (!email || !password || !firstName || !lastName) {
        return res.status(400).json({
          error: 'Email, password, first name, and last name are required'
        });
      }

      // Password strength validation
      if (password.length < 8) {
        return res.status(400).json({
          error: 'Password must be at least 8 characters long'
        });
      }

      const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/;
      if (!passwordRegex.test(password)) {
        return res.status(400).json({
          error: 'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character'
        });
      }

      // Create user
      const user = await User.createUser({
        email,
        password,
        firstName,
        lastName,
        organizationId,
        phoneNumber
      });

      // Send verification email
      await this.sendVerificationEmail(user);

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'USER_REGISTERED',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        details: { email: user.email }
      });

      logger.info('User registered successfully', { userId: user._id, email: user.email });

      res.status(201).json({
        message: 'User registered successfully. Please check your email for verification.',
        user: {
          id: user._id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role
        }
      });
    } catch (error) {
      logger.error('Registration error:', error);
      
      if (error.message === 'User with this email already exists') {
        return res.status(409).json({ error: error.message });
      }

      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * User Login
   */
  async login(req, res) {
    try {
      const { email, password, twoFactorCode } = req.body;

      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      // Find user
      const user = await User.findByEmail(email);
      if (!user) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      // Check if email is verified
      if (!user.emailVerified) {
        return res.status(401).json({ 
          error: 'Please verify your email address before logging in',
          code: 'EMAIL_NOT_VERIFIED'
        });
      }

      // Verify password
      const isPasswordValid = await user.verifyPassword(password);
      if (!isPasswordValid) {
        await createAuditLog({
          userId: user._id,
          action: 'LOGIN_FAILED',
          resource: 'user',
          resourceId: user._id,
          ipAddress: req.ip,
          userAgent: req.get('User-Agent'),
          details: { reason: 'Invalid password' }
        });

        return res.status(401).json({ error: 'Invalid credentials' });
      }

      // Check 2FA if enabled
      if (user.twoFactorEnabled) {
        if (!twoFactorCode) {
          return res.status(200).json({
            requiresTwoFactor: true,
            message: 'Two-factor authentication code required'
          });
        }

        const isValidTwoFactor = speakeasy.totp.verify({
          secret: user.twoFactorSecret,
          encoding: 'base32',
          token: twoFactorCode,
          window: 2 // Allow 2 time steps (60 seconds) of variance
        });

        if (!isValidTwoFactor) {
          await createAuditLog({
            userId: user._id,
            action: 'LOGIN_FAILED',
            resource: 'user',
            resourceId: user._id,
            ipAddress: req.ip,
            userAgent: req.get('User-Agent'),
            details: { reason: 'Invalid 2FA code' }
          });

          return res.status(401).json({ error: 'Invalid two-factor authentication code' });
        }
      }

      // Generate tokens
      const tokens = await this.generateTokens(user);

      // Update last login
      user.updateLastLogin(req.ip, req.get('User-Agent'));
      await user.save();

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'LOGIN_SUCCESS',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      logger.info('User logged in successfully', { userId: user._id, email: user.email });

      res.json({
        message: 'Login successful',
        user: {
          id: user._id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          organizationId: user.organizationId,
          organizationName: user.organizationId?.name,
          twoFactorEnabled: user.twoFactorEnabled
        },
        ...tokens
      });
    } catch (error) {
      logger.error('Login error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * Refresh Token
   */
  async refreshToken(req, res) {
    try {
      const { refreshToken } = req.body;

      if (!refreshToken) {
        return res.status(400).json({ error: 'Refresh token is required' });
      }

      // Verify refresh token
      const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
      
      // Find user
      const user = await User.findById(decoded.userId);
      if (!user) {
        return res.status(401).json({ error: 'Invalid refresh token' });
      }

      // Generate new tokens
      const tokens = await this.generateTokens(user);

      res.json({
        message: 'Token refreshed successfully',
        ...tokens
      });
    } catch (error) {
      logger.error('Token refresh error:', error);
      
      if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
        return res.status(401).json({ error: 'Invalid or expired refresh token' });
      }

      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * Generate JWT tokens
   */
  async generateTokens(user) {
    const payload = {
      userId: user._id,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId
    };

    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || '15m'
    });

    const refreshToken = jwt.sign(
      { userId: user._id },
      process.env.JWT_REFRESH_SECRET,
      { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' }
    );

    return { accessToken, refreshToken };
  }

  /**
   * Send verification email
   */
  async sendVerificationEmail(user) {
    const verificationUrl = `${process.env.FRONTEND_URL}/verify-email/${user.emailVerificationToken}`;
    
    await sendEmail({
      to: user.email,
      subject: 'Verify your STS1 Platform account',
      template: 'email-verification',
      data: {
        firstName: user.firstName,
        verificationUrl,
        platformName: 'STS1 Platform',
        email: user.email
      }
    });
  }

  /**
   * Verify Email
   */
  async verifyEmail(req, res) {
    try {
      const { token } = req.params;

      const user = await User.findByEmailVerificationToken(token);
      if (!user) {
        return res.status(400).json({ error: 'Invalid or expired verification token' });
      }

      user.emailVerified = true;
      user.emailVerificationToken = undefined;
      user.emailVerificationExpires = undefined;
      await user.save();

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'EMAIL_VERIFIED',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      logger.info('Email verified successfully', { userId: user._id, email: user.email });

      res.json({ message: 'Email verified successfully' });
    } catch (error) {
      logger.error('Email verification error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * Forgot Password
   */
  async forgotPassword(req, res) {
    try {
      const { email } = req.body;

      const user = await User.findByEmail(email);
      if (!user) {
        // Don't reveal if user exists or not
        return res.json({ message: 'If an account with that email exists, a password reset link has been sent.' });
      }

      const resetToken = user.generatePasswordResetToken();
      await user.save();

      const resetUrl = `${process.env.FRONTEND_URL}/reset-password/${resetToken}`;
      
      await sendEmail({
        to: user.email,
        subject: 'Reset your STS1 Platform password',
        template: 'password-reset',
        data: {
          firstName: user.firstName,
          resetUrl,
          platformName: 'STS1 Platform',
          email: user.email,
          expiryTime: '1 hour'
        }
      });

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'PASSWORD_RESET_REQUESTED',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      logger.info('Password reset requested', { userId: user._id, email: user.email });

      res.json({ message: 'If an account with that email exists, a password reset link has been sent.' });
    } catch (error) {
      logger.error('Forgot password error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * Reset Password
   */
  async resetPassword(req, res) {
    try {
      const { token, password } = req.body;

      const user = await User.findByPasswordResetToken(token);
      if (!user) {
        return res.status(400).json({ error: 'Invalid or expired reset token' });
      }

      // Password strength validation
      if (password.length < 8) {
        return res.status(400).json({
          error: 'Password must be at least 8 characters long'
        });
      }

      const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/;
      if (!passwordRegex.test(password)) {
        return res.status(400).json({
          error: 'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character'
        });
      }

      user.passwordHash = password; // Will be hashed by pre-save middleware
      user.passwordResetToken = undefined;
      user.passwordResetExpires = undefined;
      await user.save();

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'PASSWORD_RESET_COMPLETED',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      logger.info('Password reset completed', { userId: user._id, email: user.email });

      res.json({ message: 'Password reset successfully' });
    } catch (error) {
      logger.error('Reset password error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * Setup Two-Factor Authentication
   */
  async setupTwoFactor(req, res) {
    try {
      const userId = req.user.userId;
      const user = await User.findById(userId);

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      if (user.twoFactorEnabled) {
        return res.status(400).json({ error: 'Two-factor authentication is already enabled' });
      }

      const secret = speakeasy.generateSecret({
        name: `STS1 Platform (${user.email})`,
        issuer: 'STS1 Platform'
      });

      user.twoFactorSecret = secret.base32;
      await user.save();

      const qrCodeUrl = await QRCode.toDataURL(secret.otpauth_url);

      res.json({
        secret: secret.base32,
        qrCode: qrCodeUrl,
        manualEntryKey: secret.base32
      });
    } catch (error) {
      logger.error('Setup 2FA error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * Enable Two-Factor Authentication
   */
  async enableTwoFactor(req, res) {
    try {
      const { token } = req.body;
      const userId = req.user.userId;
      const user = await User.findById(userId);

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      if (user.twoFactorEnabled) {
        return res.status(400).json({ error: 'Two-factor authentication is already enabled' });
      }

      const isValid = speakeasy.totp.verify({
        secret: user.twoFactorSecret,
        encoding: 'base32',
        token,
        window: 2
      });

      if (!isValid) {
        return res.status(400).json({ error: 'Invalid verification code' });
      }

      user.twoFactorEnabled = true;
      await user.save();

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'TWO_FACTOR_ENABLED',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      logger.info('Two-factor authentication enabled', { userId: user._id, email: user.email });

      res.json({ message: 'Two-factor authentication enabled successfully' });
    } catch (error) {
      logger.error('Enable 2FA error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * Disable Two-Factor Authentication
   */
  async disableTwoFactor(req, res) {
    try {
      const { password } = req.body;
      const userId = req.user.userId;
      const user = await User.findById(userId);

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      if (!user.twoFactorEnabled) {
        return res.status(400).json({ error: 'Two-factor authentication is not enabled' });
      }

      const isPasswordValid = await user.verifyPassword(password);
      if (!isPasswordValid) {
        return res.status(401).json({ error: 'Invalid password' });
      }

      user.twoFactorEnabled = false;
      user.twoFactorSecret = undefined;
      await user.save();

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'TWO_FACTOR_DISABLED',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      logger.info('Two-factor authentication disabled', { userId: user._id, email: user.email });

      res.json({ message: 'Two-factor authentication disabled successfully' });
    } catch (error) {
      logger.error('Disable 2FA error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * Get User Profile
   */
  async getProfile(req, res) {
    try {
      const userId = req.user.userId;
      const user = await User.findById(userId).populate('organizationId', 'name');

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      res.json({
        user: {
          id: user._id,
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
          createdAt: user.createdAt
        }
      });
    } catch (error) {
      logger.error('Get profile error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * Update User Profile
   */
  async updateProfile(req, res) {
    try {
      const userId = req.user.userId;
      const { firstName, lastName, phoneNumber } = req.body;

      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      if (firstName) user.firstName = firstName;
      if (lastName) user.lastName = lastName;
      if (phoneNumber !== undefined) user.phoneNumber = phoneNumber;

      await user.save();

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
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * Change Password
   */
  async changePassword(req, res) {
    try {
      const { currentPassword, newPassword } = req.body;
      const userId = req.user.userId;

      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const isCurrentPasswordValid = await user.verifyPassword(currentPassword);
      if (!isCurrentPasswordValid) {
        return res.status(401).json({ error: 'Current password is incorrect' });
      }

      // Password strength validation
      if (newPassword.length < 8) {
        return res.status(400).json({
          error: 'Password must be at least 8 characters long'
        });
      }

      const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/;
      if (!passwordRegex.test(newPassword)) {
        return res.status(400).json({
          error: 'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character'
        });
      }

      user.passwordHash = newPassword; // Will be hashed by pre-save middleware
      await user.save();

      // Create audit log
      await createAuditLog({
        userId: user._id,
        action: 'PASSWORD_CHANGED',
        resource: 'user',
        resourceId: user._id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      logger.info('Password changed', { userId: user._id, email: user.email });

      res.json({ message: 'Password changed successfully' });
    } catch (error) {
      logger.error('Change password error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * Logout
   */
  async logout(req, res) {
    try {
      const userId = req.user.userId;

      // Create audit log
      await createAuditLog({
        userId,
        action: 'LOGOUT',
        resource: 'user',
        resourceId: userId,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      logger.info('User logged out', { userId });

      res.json({ message: 'Logged out successfully' });
    } catch (error) {
      logger.error('Logout error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}

module.exports = new AuthController();