/**
 * Firebase Authentication Routes for STS1 Platform
 * Handles Firebase-based authentication endpoints
 */

const express = require('express');
const { body, validationResult } = require('express-validator');
const firebaseAuthController = require('../controllers/firebaseAuthController');
const { authenticateFirebaseToken, requireEmailVerification } = require('../middleware/firebaseAuth');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * Validation middleware
 */
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    logger.warn('Validation errors:', { errors: errors.array(), ip: req.ip });
    return res.status(400).json({
      success: false,
      error: {
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: errors.array()
      }
    });
  }
  next();
};

/**
 * @route   POST /api/firebase-auth/verify-token
 * @desc    Verify Firebase ID token and authenticate user
 * @access  Public
 */
router.post('/verify-token',
  firebaseAuthController.authLimiter,
  [
    body('idToken')
      .notEmpty()
      .withMessage('Firebase ID token is required')
      .isLength({ min: 10 })
      .withMessage('Invalid token format')
  ],
  handleValidationErrors,
  firebaseAuthController.verifyToken.bind(firebaseAuthController)
);

/**
 * @route   POST /api/firebase-auth/register
 * @desc    Register new user with Firebase
 * @access  Public
 */
router.post('/register',
  firebaseAuthController.authLimiter,
  [
    body('email')
      .isEmail()
      .normalizeEmail()
      .withMessage('Valid email is required'),
    body('password')
      .isLength({ min: 8 })
      .withMessage('Password must be at least 8 characters long')
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
      .withMessage('Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character'),
    body('firstName')
      .trim()
      .isLength({ min: 1, max: 50 })
      .withMessage('First name is required and must be between 1-50 characters'),
    body('lastName')
      .trim()
      .isLength({ min: 1, max: 50 })
      .withMessage('Last name is required and must be between 1-50 characters'),
    body('phoneNumber')
      .optional()
      .isMobilePhone()
      .withMessage('Valid phone number is required'),
    body('organizationId')
      .optional()
      .isMongoId()
      .withMessage('Valid organization ID is required')
  ],
  handleValidationErrors,
  firebaseAuthController.register.bind(firebaseAuthController)
);

/**
 * @route   POST /api/firebase-auth/send-email-verification
 * @desc    Send email verification link
 * @access  Public
 */
router.post('/send-email-verification',
  firebaseAuthController.emailLimiter,
  [
    body('email')
      .isEmail()
      .normalizeEmail()
      .withMessage('Valid email is required')
  ],
  handleValidationErrors,
  firebaseAuthController.sendEmailVerification.bind(firebaseAuthController)
);

/**
 * @route   POST /api/firebase-auth/send-password-reset
 * @desc    Send password reset link
 * @access  Public
 */
router.post('/send-password-reset',
  firebaseAuthController.emailLimiter,
  [
    body('email')
      .isEmail()
      .normalizeEmail()
      .withMessage('Valid email is required')
  ],
  handleValidationErrors,
  firebaseAuthController.sendPasswordReset.bind(firebaseAuthController)
);

/**
 * @route   GET /api/firebase-auth/profile
 * @desc    Get user profile
 * @access  Private
 */
router.get('/profile',
  authenticateFirebaseToken,
  firebaseAuthController.getProfile.bind(firebaseAuthController)
);

/**
 * @route   PUT /api/firebase-auth/profile
 * @desc    Update user profile
 * @access  Private
 */
router.put('/profile',
  authenticateFirebaseToken,
  [
    body('firstName')
      .optional()
      .trim()
      .isLength({ min: 1, max: 50 })
      .withMessage('First name must be between 1-50 characters'),
    body('lastName')
      .optional()
      .trim()
      .isLength({ min: 1, max: 50 })
      .withMessage('Last name must be between 1-50 characters'),
    body('phoneNumber')
      .optional()
      .isMobilePhone()
      .withMessage('Valid phone number is required')
  ],
  handleValidationErrors,
  firebaseAuthController.updateProfile.bind(firebaseAuthController)
);

/**
 * @route   DELETE /api/firebase-auth/account
 * @desc    Delete user account
 * @access  Private
 */
router.delete('/account',
  authenticateFirebaseToken,
  requireEmailVerification,
  firebaseAuthController.deleteAccount.bind(firebaseAuthController)
);

/**
 * @route   POST /api/firebase-auth/logout
 * @desc    Logout user
 * @access  Private
 */
router.post('/logout',
  authenticateFirebaseToken,
  firebaseAuthController.logout.bind(firebaseAuthController)
);

/**
 * Health check endpoint
 */
router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'Firebase Auth service is healthy',
    timestamp: new Date().toISOString()
  });
});

module.exports = router;