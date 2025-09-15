/**
 * Error Handling Middleware for STS1 Platform
 * Comprehensive error handling with security considerations
 */

const logger = require('../utils/logger');

// Custom error classes
class AppError extends Error {
  constructor(message, statusCode, code = null, isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    this.timestamp = new Date().toISOString();
    
    Error.captureStackTrace(this, this.constructor);
  }
}

class ValidationError extends AppError {
  constructor(message, errors = []) {
    super(message, 400, 'VALIDATION_ERROR');
    this.errors = errors;
  }
}

class AuthenticationError extends AppError {
  constructor(message = 'Authentication failed') {
    super(message, 401, 'AUTHENTICATION_ERROR');
  }
}

class AuthorizationError extends AppError {
  constructor(message = 'Access denied') {
    super(message, 403, 'AUTHORIZATION_ERROR');
  }
}

class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND_ERROR');
  }
}

class ConflictError extends AppError {
  constructor(message = 'Resource conflict') {
    super(message, 409, 'CONFLICT_ERROR');
  }
}

class RateLimitError extends AppError {
  constructor(message = 'Rate limit exceeded') {
    super(message, 429, 'RATE_LIMIT_ERROR');
  }
}

class ComplianceError extends AppError {
  constructor(message, complianceType) {
    super(message, 422, 'COMPLIANCE_ERROR');
    this.complianceType = complianceType;
  }
}

class ExternalServiceError extends AppError {
  constructor(message, service, originalError = null) {
    super(message, 502, 'EXTERNAL_SERVICE_ERROR');
    this.service = service;
    this.originalError = originalError;
  }
}

// Error response formatter
function formatErrorResponse(error, req) {
  const isDevelopment = process.env.NODE_ENV === 'development';
  const isProduction = process.env.NODE_ENV === 'production';

  const baseResponse = {
    success: false,
    error: {
      message: error.message,
      code: error.code || 'INTERNAL_ERROR',
      timestamp: error.timestamp || new Date().toISOString(),
      requestId: req.id || req.headers['x-request-id'],
    }
  };

  // Add additional error details in development
  if (isDevelopment && !isProduction) {
    baseResponse.error.stack = error.stack;
    baseResponse.error.details = error.details;
  }

  // Add validation errors if present
  if (error instanceof ValidationError && error.errors) {
    baseResponse.error.validationErrors = error.errors;
  }

  // Add compliance-specific information
  if (error instanceof ComplianceError) {
    baseResponse.error.complianceType = error.complianceType;
    baseResponse.error.complianceGuidance = getComplianceGuidance(error.complianceType);
  }

  // Add rate limit information
  if (error instanceof RateLimitError) {
    baseResponse.error.retryAfter = error.retryAfter;
  }

  return baseResponse;
}

// Get compliance guidance messages
function getComplianceGuidance(complianceType) {
  const guidance = {
    'aadhaar_esign': 'Ensure Aadhaar eSign process follows IT Act 2000 Section 3A requirements',
    'estamping': 'Verify stamp duty calculation and payment for the specified state',
    'emudhra_ekyc': 'Complete eKYC verification before proceeding with digital signature',
    'document_retention': 'Document retention period must comply with regulatory requirements',
    'audit_trail': 'Maintain comprehensive audit trail for legal compliance'
  };

  return guidance[complianceType] || 'Ensure compliance with applicable regulations';
}

// Main error handler middleware
function errorHandler(error, req, res, next) {
  // Ensure error has required properties
  if (!error.statusCode) {
    error.statusCode = 500;
  }

  if (!error.isOperational) {
    error.isOperational = false;
  }

  // Log error with context
  const errorContext = {
    url: req.originalUrl,
    method: req.method,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    userId: req.user?.id,
    organizationId: req.user?.organizationId,
    requestId: req.id || req.headers['x-request-id'],
    body: req.body,
    params: req.params,
    query: req.query
  };

  // Log based on error severity
  if (error.statusCode >= 500) {
    logger.error('Server Error', {
      error: {
        message: error.message,
        stack: error.stack,
        code: error.code,
        statusCode: error.statusCode
      },
      context: errorContext
    });
  } else if (error.statusCode >= 400) {
    logger.warn('Client Error', {
      error: {
        message: error.message,
        code: error.code,
        statusCode: error.statusCode
      },
      context: errorContext
    });
  }

  // Security logging for authentication/authorization errors
  if (error instanceof AuthenticationError || error instanceof AuthorizationError) {
    logger.security('Security Event', {
      type: error.constructor.name,
      message: error.message,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      endpoint: req.originalUrl,
      method: req.method
    });
  }

  // Compliance logging
  if (error instanceof ComplianceError) {
    logger.compliance('Compliance Error', {
      type: error.complianceType,
      message: error.message,
      userId: req.user?.id,
      organizationId: req.user?.organizationId
    });
  }

  // Handle specific error types
  let statusCode = error.statusCode;
  let errorResponse;

  // Database errors
  if (error.code === '23505') { // PostgreSQL unique violation
    statusCode = 409;
    error.message = 'Resource already exists';
    error.code = 'DUPLICATE_RESOURCE';
  } else if (error.code === '23503') { // PostgreSQL foreign key violation
    statusCode = 400;
    error.message = 'Invalid reference to related resource';
    error.code = 'INVALID_REFERENCE';
  } else if (error.code === '23502') { // PostgreSQL not null violation
    statusCode = 400;
    error.message = 'Required field is missing';
    error.code = 'MISSING_REQUIRED_FIELD';
  }

  // JWT errors
  if (error.name === 'JsonWebTokenError') {
    statusCode = 401;
    error.message = 'Invalid authentication token';
    error.code = 'INVALID_TOKEN';
  } else if (error.name === 'TokenExpiredError') {
    statusCode = 401;
    error.message = 'Authentication token has expired';
    error.code = 'TOKEN_EXPIRED';
  }

  // Multer errors (file upload)
  if (error.code === 'LIMIT_FILE_SIZE') {
    statusCode = 413;
    error.message = 'File size exceeds maximum allowed limit';
    error.code = 'FILE_TOO_LARGE';
  } else if (error.code === 'LIMIT_FILE_COUNT') {
    statusCode = 413;
    error.message = 'Too many files uploaded';
    error.code = 'TOO_MANY_FILES';
  }

  // Format error response
  errorResponse = formatErrorResponse(error, req);

  // Set security headers
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-XSS-Protection': '1; mode=block'
  });

  // Send error response
  res.status(statusCode).json(errorResponse);
}

// 404 Not Found handler
function notFoundHandler(req, res, next) {
  const error = new NotFoundError(`Route ${req.originalUrl} not found`);
  
  logger.warn('Route Not Found', {
    url: req.originalUrl,
    method: req.method,
    ip: req.ip,
    userAgent: req.get('User-Agent')
  });

  next(error);
}

// Async error wrapper
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// Validation error handler
function handleValidationError(errors) {
  const formattedErrors = errors.map(error => ({
    field: error.param || error.path,
    message: error.msg || error.message,
    value: error.value,
    location: error.location
  }));

  return new ValidationError('Validation failed', formattedErrors);
}

// Database connection error handler
function handleDatabaseError(error) {
  logger.error('Database Error', {
    message: error.message,
    code: error.code,
    stack: error.stack
  });

  return new AppError('Database connection error', 503, 'DATABASE_ERROR');
}

// External service error handler
function handleExternalServiceError(service, error) {
  logger.error('External Service Error', {
    service,
    message: error.message,
    code: error.code,
    response: error.response?.data
  });

  return new ExternalServiceError(
    `External service ${service} is currently unavailable`,
    service,
    error
  );
}

// Rate limit error handler
function handleRateLimitError(req, res, next) {
  const error = new RateLimitError('Too many requests, please try again later');
  error.retryAfter = Math.ceil(req.rateLimit.resetTime / 1000);
  
  logger.rateLimit(req.ip, req.originalUrl, req.rateLimit.limit, req.rateLimit.current);
  
  next(error);
}

// Compliance validation
function validateCompliance(type, data) {
  switch (type) {
    case 'aadhaar_esign':
      if (!data.maskedAadhaar || !data.otp) {
        throw new ComplianceError('Aadhaar eSign requires masked Aadhaar and OTP', 'aadhaar_esign');
      }
      break;
    
    case 'estamping':
      if (!data.state || !data.documentType || !data.stampDuty) {
        throw new ComplianceError('eStamping requires state, document type, and stamp duty amount', 'estamping');
      }
      break;
    
    case 'emudhra_ekyc':
      if (!data.kycMethod || !data.kycData) {
        throw new ComplianceError('eMudhra eKYC requires KYC method and verification data', 'emudhra_ekyc');
      }
      break;
    
    default:
      throw new ComplianceError('Unknown compliance type', type);
  }
}

// Error monitoring integration
function reportError(error, context = {}) {
  // Integration with error monitoring services like Sentry
  if (process.env.SENTRY_DSN && error.statusCode >= 500) {
    // Sentry.captureException(error, { extra: context });
  }

  // Custom error reporting logic
  logger.error('Error Report', {
    error: {
      message: error.message,
      stack: error.stack,
      code: error.code,
      statusCode: error.statusCode
    },
    context
  });
}

module.exports = {
  // Error classes
  AppError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
  RateLimitError,
  ComplianceError,
  ExternalServiceError,
  
  // Middleware functions
  errorHandler,
  notFoundHandler,
  asyncHandler,
  
  // Helper functions
  handleValidationError,
  handleDatabaseError,
  handleExternalServiceError,
  handleRateLimitError,
  validateCompliance,
  reportError,
  formatErrorResponse
};