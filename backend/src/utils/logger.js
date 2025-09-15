/**
 * Winston Logger Configuration for STS1 Platform
 * Comprehensive logging with security and compliance considerations
 */

const winston = require('winston');
const DailyRotateFile = require('winston-daily-rotate-file');
const path = require('path');
const fs = require('fs');

// Ensure logs directory exists
const logsDir = path.join(__dirname, '../../logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// Custom format for structured logging
const customFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss.SSS'
  }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.printf(({ timestamp, level, message, stack, ...meta }) => {
    const logEntry = {
      timestamp,
      level,
      message,
      ...meta
    };

    if (stack) {
      logEntry.stack = stack;
    }

    return JSON.stringify(logEntry);
  })
);

// Security-focused format that masks sensitive data
const securityFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    // Mask sensitive information
    const sanitizedMeta = sanitizeSensitiveData(meta);
    const sanitizedMessage = sanitizeSensitiveData({ message }).message;

    return JSON.stringify({
      timestamp,
      level,
      message: sanitizedMessage,
      ...sanitizedMeta
    });
  })
);

// Function to sanitize sensitive data from logs
function sanitizeSensitiveData(obj) {
  const sensitiveFields = [
    'password', 'token', 'secret', 'key', 'authorization',
    'aadhaar', 'pan', 'ssn', 'credit_card', 'cvv', 'pin',
    'otp', 'private_key', 'certificate', 'signature_data'
  ];

  const sanitized = JSON.parse(JSON.stringify(obj));

  function maskValue(value) {
    if (typeof value === 'string') {
      if (value.length <= 4) return '***';
      return value.substring(0, 2) + '*'.repeat(value.length - 4) + value.substring(value.length - 2);
    }
    return '[MASKED]';
  }

  function recursiveSanitize(obj) {
    if (typeof obj !== 'object' || obj === null) return obj;

    for (const key in obj) {
      if (obj.hasOwnProperty(key)) {
        const lowerKey = key.toLowerCase();
        
        // Check if key contains sensitive information
        if (sensitiveFields.some(field => lowerKey.includes(field))) {
          obj[key] = maskValue(obj[key]);
        } else if (typeof obj[key] === 'object' && obj[key] !== null) {
          recursiveSanitize(obj[key]);
        }
      }
    }
    return obj;
  }

  return recursiveSanitize(sanitized);
}

// Create logger instance
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: securityFormat,
  defaultMeta: {
    service: 'sts1-platform',
    environment: process.env.NODE_ENV || 'development'
  },
  transports: [
    // Console transport for development
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple(),
        winston.format.printf(({ timestamp, level, message, ...meta }) => {
          const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
          return `${timestamp} [${level}]: ${message} ${metaStr}`;
        })
      ),
      silent: process.env.NODE_ENV === 'test'
    }),

    // Application logs
    new DailyRotateFile({
      filename: path.join(logsDir, 'application-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      maxSize: '20m',
      maxFiles: '14d',
      format: customFormat
    }),

    // Error logs
    new DailyRotateFile({
      filename: path.join(logsDir, 'error-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      level: 'error',
      maxSize: '20m',
      maxFiles: '30d',
      format: customFormat
    }),

    // Security audit logs
    new DailyRotateFile({
      filename: path.join(logsDir, 'security-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      maxSize: '50m',
      maxFiles: '2555d', // 7 years retention for compliance
      format: customFormat,
      level: 'warn'
    }),

    // Compliance logs (separate for regulatory requirements)
    new DailyRotateFile({
      filename: path.join(logsDir, 'compliance-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      maxSize: '100m',
      maxFiles: '2555d', // 7 years retention
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
      )
    })
  ],

  // Handle uncaught exceptions and rejections
  exceptionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'exceptions.log'),
      format: customFormat
    })
  ],

  rejectionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'rejections.log'),
      format: customFormat
    })
  ]
});

// Add custom logging methods for specific use cases
logger.security = (message, meta = {}) => {
  logger.warn(message, { 
    ...meta, 
    category: 'security',
    timestamp: new Date().toISOString()
  });
};

logger.compliance = (message, meta = {}) => {
  logger.info(message, { 
    ...meta, 
    category: 'compliance',
    timestamp: new Date().toISOString(),
    retention: 'long-term'
  });
};

logger.audit = (action, userId, resourceType, resourceId, meta = {}) => {
  logger.info('Audit Log Entry', {
    category: 'audit',
    action,
    userId,
    resourceType,
    resourceId,
    timestamp: new Date().toISOString(),
    ...meta
  });
};

logger.performance = (operation, duration, meta = {}) => {
  logger.info('Performance Metric', {
    category: 'performance',
    operation,
    duration,
    timestamp: new Date().toISOString(),
    ...meta
  });
};

logger.apiRequest = (req, res, duration) => {
  const logData = {
    category: 'api',
    method: req.method,
    url: req.originalUrl,
    statusCode: res.statusCode,
    duration,
    userAgent: req.get('User-Agent'),
    ip: req.ip,
    userId: req.user?.id,
    timestamp: new Date().toISOString()
  };

  // Log different levels based on status code
  if (res.statusCode >= 500) {
    logger.error('API Request Error', logData);
  } else if (res.statusCode >= 400) {
    logger.warn('API Request Warning', logData);
  } else {
    logger.info('API Request', logData);
  }
};

logger.digitalSignature = (action, documentId, signerId, meta = {}) => {
  logger.compliance('Digital Signature Event', {
    action,
    documentId,
    signerId,
    timestamp: new Date().toISOString(),
    ...meta
  });
};

logger.indianCompliance = (service, action, transactionId, meta = {}) => {
  logger.compliance('Indian Compliance Event', {
    service, // 'aadhaar_esign', 'estamping', 'emudhra_ekyc'
    action,
    transactionId,
    timestamp: new Date().toISOString(),
    ...meta
  });
};

// Error logging with context
logger.logError = (error, context = {}) => {
  logger.error('Application Error', {
    message: error.message,
    stack: error.stack,
    name: error.name,
    code: error.code,
    ...context
  });
};

// Database operation logging
logger.database = (operation, table, duration, meta = {}) => {
  logger.debug('Database Operation', {
    category: 'database',
    operation,
    table,
    duration,
    timestamp: new Date().toISOString(),
    ...meta
  });
};

// External API call logging
logger.externalApi = (service, endpoint, method, statusCode, duration, meta = {}) => {
  logger.info('External API Call', {
    category: 'external_api',
    service,
    endpoint,
    method,
    statusCode,
    duration,
    timestamp: new Date().toISOString(),
    ...meta
  });
};

// File operation logging
logger.fileOperation = (operation, fileName, fileSize, meta = {}) => {
  logger.info('File Operation', {
    category: 'file',
    operation,
    fileName,
    fileSize,
    timestamp: new Date().toISOString(),
    ...meta
  });
};

// Authentication logging
logger.auth = (event, userId, ip, userAgent, meta = {}) => {
  logger.security('Authentication Event', {
    event,
    userId,
    ip,
    userAgent,
    timestamp: new Date().toISOString(),
    ...meta
  });
};

// Rate limiting logging
logger.rateLimit = (ip, endpoint, limit, current, meta = {}) => {
  logger.warn('Rate Limit Event', {
    category: 'rate_limit',
    ip,
    endpoint,
    limit,
    current,
    timestamp: new Date().toISOString(),
    ...meta
  });
};

// Webhook logging
logger.webhook = (event, url, statusCode, duration, attempt, meta = {}) => {
  logger.info('Webhook Delivery', {
    category: 'webhook',
    event,
    url,
    statusCode,
    duration,
    attempt,
    timestamp: new Date().toISOString(),
    ...meta
  });
};

// Job queue logging
logger.job = (jobName, status, duration, meta = {}) => {
  logger.info('Background Job', {
    category: 'job',
    jobName,
    status,
    duration,
    timestamp: new Date().toISOString(),
    ...meta
  });
};

// Create a child logger for specific modules
logger.child = (defaultMeta) => {
  return logger.child(defaultMeta);
};

// Export logger instance
module.exports = logger;