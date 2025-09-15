/**
 * Security Middleware for STS1 Platform
 * Additional security headers and protection mechanisms
 */

const logger = require('../utils/logger');
const config = require('../config');

// Security headers middleware
function securityHeaders(req, res, next) {
  // Set security headers
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': config.security.xFrameOptions,
    'X-XSS-Protection': '1; mode=block',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
    'X-Permitted-Cross-Domain-Policies': 'none',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin'
  });

  // Remove server information
  res.removeHeader('X-Powered-By');
  res.removeHeader('Server');

  next();
}

// Request ID middleware
function requestId(req, res, next) {
  const requestId = req.headers['x-request-id'] || 
                   `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  
  req.id = requestId;
  res.set('X-Request-ID', requestId);
  
  next();
}

// Request logger middleware
function requestLogger(req, res, next) {
  const start = Date.now();
  
  // Log request
  logger.info('Request Started', {
    requestId: req.id,
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    userId: req.user?.id
  });

  // Override res.end to log response
  const originalEnd = res.end;
  res.end = function(...args) {
    const duration = Date.now() - start;
    
    logger.apiRequest(req, res, duration);
    
    originalEnd.apply(this, args);
  };

  next();
}

// Health check middleware
function healthCheck(req, res) {
  const healthStatus = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: '1.0.0',
    environment: config.env,
    services: {
      database: 'healthy', // TODO: Add actual health checks
      redis: 'healthy',
      elasticsearch: 'healthy'
    }
  };

  res.json(healthStatus);
}

// Metrics middleware (basic implementation)
function metricsMiddleware(req, res) {
  const metrics = {
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    cpu: process.cpuUsage(),
    // TODO: Add application-specific metrics
  };

  res.json(metrics);
}

module.exports = {
  securityHeaders,
  requestId,
  requestLogger,
  healthCheck,
  metricsMiddleware
};