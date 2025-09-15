/**
 * Authentication and Authorization Middleware for STS1 Platform
 * JWT-based authentication with role-based access control
 */

const jwt = require('jsonwebtoken');
const { AuthenticationError, AuthorizationError } = require('./errorHandler');
const logger = require('../utils/logger');
const config = require('../config');

// JWT token verification
function verifyToken(token, secret) {
  try {
    return jwt.verify(token, secret, {
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
      algorithms: [config.jwt.algorithm]
    });
  } catch (error) {
    throw new AuthenticationError('Invalid or expired token');
  }
}

// Extract token from request
function extractToken(req) {
  const authHeader = req.headers.authorization;
  
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }
  
  // Check for token in cookies (for web sessions)
  if (req.cookies && req.cookies.accessToken) {
    return req.cookies.accessToken;
  }
  
  // Check for token in query parameter (for webhook callbacks)
  if (req.query.token) {
    return req.query.token;
  }
  
  return null;
}

// Main authentication middleware
async function authenticate(req, res, next) {
  try {
    const token = extractToken(req);
    
    if (!token) {
      throw new AuthenticationError('Authentication token required');
    }

    // Verify JWT token
    const decoded = verifyToken(token, config.jwt.secret);
    
    // TODO: Add token blacklist check here
    // const isBlacklisted = await checkTokenBlacklist(token);
    // if (isBlacklisted) {
    //   throw new AuthenticationError('Token has been revoked');
    // }

    // TODO: Fetch user from database
    // const user = await getUserById(decoded.sub);
    // if (!user || user.status !== 'active') {
    //   throw new AuthenticationError('User account is inactive');
    // }

    // Mock user data for now
    const user = {
      id: decoded.sub,
      email: decoded.email,
      role: decoded.role,
      organizationId: decoded.organizationId,
      permissions: decoded.permissions || [],
      aadhaarVerified: decoded.aadhaarVerified || false,
      emudhraeKYCVerified: decoded.emudhraeKYCVerified || false,
      twoFactorEnabled: decoded.twoFactorEnabled || false
    };

    // Attach user to request
    req.user = user;
    req.token = token;

    // Log authentication event
    logger.auth('token_verified', user.id, req.ip, req.get('User-Agent'), {
      endpoint: req.originalUrl,
      method: req.method
    });

    next();
  } catch (error) {
    logger.auth('authentication_failed', null, req.ip, req.get('User-Agent'), {
      endpoint: req.originalUrl,
      method: req.method,
      error: error.message
    });
    
    next(error);
  }
}

// Optional authentication (doesn't fail if no token)
async function optionalAuthenticate(req, res, next) {
  try {
    const token = extractToken(req);
    
    if (token) {
      const decoded = verifyToken(token, config.jwt.secret);
      
      // Mock user data
      req.user = {
        id: decoded.sub,
        email: decoded.email,
        role: decoded.role,
        organizationId: decoded.organizationId,
        permissions: decoded.permissions || []
      };
      req.token = token;
    }
    
    next();
  } catch (error) {
    // Don't fail for optional authentication
    next();
  }
}

// Role-based authorization
function authorize(...allowedRoles) {
  return (req, res, next) => {
    try {
      if (!req.user) {
        throw new AuthenticationError('Authentication required');
      }

      if (allowedRoles.length === 0) {
        // No specific roles required, just need to be authenticated
        return next();
      }

      if (!allowedRoles.includes(req.user.role)) {
        logger.security('unauthorized_access_attempt', {
          userId: req.user.id,
          userRole: req.user.role,
          requiredRoles: allowedRoles,
          endpoint: req.originalUrl,
          method: req.method,
          ip: req.ip
        });
        
        throw new AuthorizationError('Insufficient permissions');
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

// Permission-based authorization
function requirePermission(permission) {
  return (req, res, next) => {
    try {
      if (!req.user) {
        throw new AuthenticationError('Authentication required');
      }

      if (!req.user.permissions.includes(permission)) {
        logger.security('permission_denied', {
          userId: req.user.id,
          requiredPermission: permission,
          userPermissions: req.user.permissions,
          endpoint: req.originalUrl,
          method: req.method,
          ip: req.ip
        });
        
        throw new AuthorizationError(`Permission '${permission}' required`);
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

// Organization-based authorization
function requireOrganization(req, res, next) {
  try {
    if (!req.user) {
      throw new AuthenticationError('Authentication required');
    }

    if (!req.user.organizationId) {
      throw new AuthorizationError('Organization membership required');
    }

    next();
  } catch (error) {
    next(error);
  }
}

// Resource ownership authorization
function requireOwnership(resourceIdParam = 'id') {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        throw new AuthenticationError('Authentication required');
      }

      const resourceId = req.params[resourceIdParam];
      
      // TODO: Implement resource ownership check
      // const resource = await getResourceById(resourceId);
      // if (!resource) {
      //   throw new NotFoundError('Resource not found');
      // }
      
      // if (resource.ownerId !== req.user.id && req.user.role !== 'admin') {
      //   throw new AuthorizationError('Access denied to this resource');
      // }

      next();
    } catch (error) {
      next(error);
    }
  };
}

// API key validation middleware
async function validateApiKey(req, res, next) {
  try {
    // Skip API key validation for certain routes
    const skipRoutes = ['/health', '/metrics', '/api-docs'];
    if (skipRoutes.some(route => req.path.startsWith(route))) {
      return next();
    }

    const apiKey = req.headers['x-api-key'];
    
    if (!apiKey) {
      // If no API key, continue to JWT authentication
      return next();
    }

    // TODO: Validate API key against database
    // const keyData = await validateApiKeyInDatabase(apiKey);
    // if (!keyData || !keyData.isActive) {
    //   throw new AuthenticationError('Invalid API key');
    // }

    // Mock API key validation
    if (apiKey === 'test-api-key') {
      req.apiKey = {
        id: 'test-key-id',
        organizationId: 'test-org-id',
        permissions: ['read', 'write'],
        rateLimit: 1000
      };
      
      logger.auth('api_key_validated', null, req.ip, req.get('User-Agent'), {
        keyId: req.apiKey.id,
        endpoint: req.originalUrl
      });
    }

    next();
  } catch (error) {
    next(error);
  }
}

// Two-factor authentication requirement
function requireTwoFactor(req, res, next) {
  try {
    if (!req.user) {
      throw new AuthenticationError('Authentication required');
    }

    if (!req.user.twoFactorEnabled) {
      throw new AuthorizationError('Two-factor authentication required');
    }

    next();
  } catch (error) {
    next(error);
  }
}

// Indian compliance verification requirements
function requireAadhaarVerification(req, res, next) {
  try {
    if (!req.user) {
      throw new AuthenticationError('Authentication required');
    }

    if (!req.user.aadhaarVerified) {
      throw new AuthorizationError('Aadhaar verification required for this operation');
    }

    next();
  } catch (error) {
    next(error);
  }
}

function requireeMudhraeKYC(req, res, next) {
  try {
    if (!req.user) {
      throw new AuthenticationError('Authentication required');
    }

    if (!req.user.emudhraeKYCVerified) {
      throw new AuthorizationError('eMudhra eKYC verification required for this operation');
    }

    next();
  } catch (error) {
    next(error);
  }
}

// Rate limiting per user
function userRateLimit(maxRequests = 100, windowMs = 15 * 60 * 1000) {
  const userRequests = new Map();

  return (req, res, next) => {
    try {
      const userId = req.user?.id || req.ip;
      const now = Date.now();
      const windowStart = now - windowMs;

      // Clean old entries
      if (userRequests.has(userId)) {
        const requests = userRequests.get(userId).filter(time => time > windowStart);
        userRequests.set(userId, requests);
      } else {
        userRequests.set(userId, []);
      }

      const currentRequests = userRequests.get(userId);

      if (currentRequests.length >= maxRequests) {
        logger.rateLimit(req.ip, req.originalUrl, maxRequests, currentRequests.length, {
          userId: req.user?.id
        });
        
        throw new RateLimitError('User rate limit exceeded');
      }

      currentRequests.push(now);
      next();
    } catch (error) {
      next(error);
    }
  };
}

// Session validation
function validateSession(req, res, next) {
  try {
    if (!req.session) {
      throw new AuthenticationError('Session required');
    }

    // Check session expiry
    if (req.session.expiresAt && new Date() > new Date(req.session.expiresAt)) {
      req.session.destroy();
      throw new AuthenticationError('Session expired');
    }

    next();
  } catch (error) {
    next(error);
  }
}

// IP whitelist validation
function validateIPWhitelist(allowedIPs = []) {
  return (req, res, next) => {
    try {
      if (allowedIPs.length === 0) {
        return next();
      }

      const clientIP = req.ip;
      
      if (!allowedIPs.includes(clientIP)) {
        logger.security('ip_not_whitelisted', {
          clientIP,
          allowedIPs,
          endpoint: req.originalUrl,
          userId: req.user?.id
        });
        
        throw new AuthorizationError('IP address not authorized');
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

// Generate JWT token
function generateToken(payload, expiresIn = config.jwt.expiresIn) {
  return jwt.sign(payload, config.jwt.secret, {
    expiresIn,
    issuer: config.jwt.issuer,
    audience: config.jwt.audience,
    algorithm: config.jwt.algorithm
  });
}

// Generate refresh token
function generateRefreshToken(payload) {
  return jwt.sign(payload, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshExpiresIn,
    issuer: config.jwt.issuer,
    audience: config.jwt.audience,
    algorithm: config.jwt.algorithm
  });
}

// Verify refresh token
function verifyRefreshToken(token) {
  try {
    return jwt.verify(token, config.jwt.refreshSecret, {
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
      algorithms: [config.jwt.algorithm]
    });
  } catch (error) {
    throw new AuthenticationError('Invalid refresh token');
  }
}

module.exports = {
  authenticate,
  optionalAuthenticate,
  authorize,
  requirePermission,
  requireOrganization,
  requireOwnership,
  validateApiKey,
  requireTwoFactor,
  requireAadhaarVerification,
  requireeMudhraeKYC,
  userRateLimit,
  validateSession,
  validateIPWhitelist,
  generateToken,
  generateRefreshToken,
  verifyRefreshToken,
  extractToken,
  verifyToken
};