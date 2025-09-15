/**
 * Main Routes Configuration for STS1 Platform
 * API route definitions and middleware setup
 */

const express = require('express');
const { authenticate, authorize } = require('../middleware/auth');
const { requestId } = require('../middleware/security');
const logger = require('../utils/logger');

const router = express.Router();

// Add request ID to all API routes
router.use(requestId);

// API status endpoint
router.get('/status', (req, res) => {
  res.json({
    success: true,
    message: 'STS1 API is operational',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    features: {
      aadhaarESign: true,
      eStamping: true,
      eMudhraeKYC: true,
      bulkOperations: true,
      whiteLabeling: true
    }
  });
});

// Import authentication controllers
const authController = require('../controllers/authController');
const firebaseAuthRoutes = require('./firebaseAuth');
const { body, validationResult } = require('express-validator');

// Validation middleware
const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ 
      success: false,
      error: {
        message: 'Validation failed',
        details: errors.array()
      }
    });
  }
  next();
};

// Firebase Authentication routes (public)
router.use('/firebase-auth', firebaseAuthRoutes);

// Traditional Authentication routes (public)
router.post('/auth/register', 
  authController.registerLimiter,
  [
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 8 }),
    body('firstName').trim().isLength({ min: 1 }),
    body('lastName').trim().isLength({ min: 1 }),
    body('phoneNumber').optional().isMobilePhone()
  ], 
  validateRequest,
  authController.register
);

router.post('/auth/login', 
  authController.loginLimiter,
  [
    body('email').isEmail().normalizeEmail(),
    body('password').exists(),
    body('twoFactorCode').optional().isLength({ min: 6, max: 6 })
  ], 
  validateRequest,
  authController.login
);

router.post('/auth/refresh', 
  [body('refreshToken').exists()],
  validateRequest,
  authController.refreshToken
);

router.post('/auth/logout', authenticate, authController.logout);

// Email verification
router.get('/auth/verify-email/:token', authController.verifyEmail);

// Password reset
router.post('/auth/forgot-password', 
  [body('email').isEmail().normalizeEmail()],
  validateRequest,
  authController.forgotPassword
);

router.post('/auth/reset-password', 
  [
    body('token').exists(),
    body('password').isLength({ min: 8 })
  ],
  validateRequest,
  authController.resetPassword
);

// Two-Factor Authentication
router.post('/auth/2fa/setup', authenticate, authController.setupTwoFactor);

router.post('/auth/2fa/enable', 
  authenticate,
  [body('token').isLength({ min: 6, max: 6 })],
  validateRequest,
  authController.enableTwoFactor
);

router.post('/auth/2fa/disable', 
  authenticate,
  [body('password').exists()],
  validateRequest,
  authController.disableTwoFactor
);

// Protected routes (require authentication)
router.use(authenticate);

// User profile routes
router.get('/profile', authController.getProfile);

router.put('/profile', 
  [
    body('firstName').optional().trim().isLength({ min: 1 }),
    body('lastName').optional().trim().isLength({ min: 1 }),
    body('phoneNumber').optional().isMobilePhone()
  ],
  validateRequest,
  authController.updateProfile
);

router.post('/change-password', 
  [
    body('currentPassword').exists(),
    body('newPassword').isLength({ min: 8 })
  ],
  validateRequest,
  authController.changePassword
);

// Document management routes
router.get('/documents', (req, res) => {
  // TODO: Implement document listing
  res.json({
    success: true,
    data: {
      documents: [],
      pagination: {
        page: 1,
        limit: 10,
        total: 0
      }
    }
  });
});

router.post('/documents', (req, res) => {
  // TODO: Implement document upload
  res.json({ 
    success: true, 
    message: 'Document uploaded successfully',
    data: { documentId: 'mock-doc-id' }
  });
});

router.get('/documents/:id', (req, res) => {
  // TODO: Implement document retrieval
  res.json({
    success: true,
    data: {
      id: req.params.id,
      title: 'Sample Document',
      status: 'draft'
    }
  });
});

router.put('/documents/:id', (req, res) => {
  // TODO: Implement document update
  res.json({ 
    success: true, 
    message: 'Document updated successfully' 
  });
});

router.delete('/documents/:id', (req, res) => {
  // TODO: Implement document deletion
  res.json({ 
    success: true, 
    message: 'Document deleted successfully' 
  });
});

// Signature workflow routes
router.post('/documents/:id/send', (req, res) => {
  // TODO: Implement send for signature
  res.json({ 
    success: true, 
    message: 'Document sent for signature' 
  });
});

router.get('/documents/:id/status', (req, res) => {
  // TODO: Implement signature status
  res.json({
    success: true,
    data: {
      status: 'pending',
      signers: [],
      completionPercentage: 0
    }
  });
});

// Indian Compliance routes
router.post('/compliance/aadhaar/initiate', (req, res) => {
  // TODO: Implement Aadhaar eSign initiation
  res.json({ 
    success: true, 
    message: 'Aadhaar eSign initiated',
    data: { transactionId: 'mock-txn-id' }
  });
});

router.post('/compliance/aadhaar/verify-otp', (req, res) => {
  // TODO: Implement OTP verification
  res.json({ 
    success: true, 
    message: 'OTP verified successfully' 
  });
});

router.post('/compliance/estamp/calculate', (req, res) => {
  // TODO: Implement stamp duty calculation
  res.json({
    success: true,
    data: {
      stampDuty: 1000,
      state: 'tamil_nadu',
      documentType: 'agreement'
    }
  });
});

router.post('/compliance/estamp/pay', (req, res) => {
  // TODO: Implement eStamp payment
  res.json({ 
    success: true, 
    message: 'eStamp payment processed',
    data: { certificateId: 'mock-cert-id' }
  });
});

router.post('/compliance/emudhra/authenticate', (req, res) => {
  // TODO: Implement eMudhra eKYC
  res.json({ 
    success: true, 
    message: 'eMudhra eKYC authentication successful',
    data: { certificateId: 'mock-emudhra-cert' }
  });
});

// Admin routes (require admin role)
router.get('/admin/users', authorize('admin'), (req, res) => {
  // TODO: Implement user management
  res.json({
    success: true,
    data: {
      users: [],
      pagination: { page: 1, limit: 10, total: 0 }
    }
  });
});

router.get('/admin/organizations', authorize('admin'), (req, res) => {
  // TODO: Implement organization management
  res.json({
    success: true,
    data: {
      organizations: [],
      pagination: { page: 1, limit: 10, total: 0 }
    }
  });
});

router.get('/admin/audit-logs', authorize('admin'), (req, res) => {
  // TODO: Implement audit log retrieval
  res.json({
    success: true,
    data: {
      logs: [],
      pagination: { page: 1, limit: 10, total: 0 }
    }
  });
});

// Analytics and reporting routes
router.get('/analytics/dashboard', authorize('admin', 'manager'), (req, res) => {
  // TODO: Implement dashboard analytics
  res.json({
    success: true,
    data: {
      totalDocuments: 0,
      pendingSignatures: 0,
      completedDocuments: 0,
      complianceMetrics: {}
    }
  });
});

router.get('/reports/compliance/:type', authorize('admin', 'manager'), (req, res) => {
  // TODO: Implement compliance reports
  res.json({
    success: true,
    data: {
      reportType: req.params.type,
      generatedAt: new Date().toISOString(),
      data: []
    }
  });
});

// Webhook endpoints
router.post('/webhooks/signdesk', (req, res) => {
  // TODO: Implement SignDesk webhook handler
  logger.webhook('signdesk_webhook', req.body);
  res.json({ success: true });
});

router.post('/webhooks/emudhra', (req, res) => {
  // TODO: Implement eMudhra webhook handler
  logger.webhook('emudhra_webhook', req.body);
  res.json({ success: true });
});

// Error handling for undefined routes
router.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    error: {
      message: `Route ${req.method} ${req.originalUrl} not found`,
      code: 'ROUTE_NOT_FOUND'
    }
  });
});

module.exports = router;