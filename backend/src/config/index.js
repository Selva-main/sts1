/**
 * Configuration Management for STS1 Platform
 * Centralized configuration with environment-specific settings
 */

const path = require('path');
require('dotenv').config();

const config = {
  // Environment
  env: process.env.NODE_ENV || 'development',
  
  // Server Configuration
  server: {
    port: parseInt(process.env.PORT, 10) || 3000,
    host: process.env.HOST || '0.0.0.0',
    trustProxy: process.env.TRUST_PROXY === 'true',
    behindProxy: process.env.BEHIND_PROXY === 'true',
  },

  // Database Configuration
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 5432,
    database: process.env.DB_NAME || 'sts1_dev',
    username: process.env.DB_USER || 'sts1_user',
    password: process.env.DB_PASSWORD || 'password',
    ssl: process.env.DB_SSL === 'true',
    pool: {
      min: parseInt(process.env.DB_POOL_MIN, 10) || 2,
      max: parseInt(process.env.DB_POOL_MAX, 10) || 10,
    },
    migrations: {
      directory: path.join(__dirname, '../migrations'),
      tableName: 'knex_migrations',
    },
    seeds: {
      directory: path.join(__dirname, '../seeds'),
    },
  },

  // Redis Configuration
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT, 10) || 6379,
    password: process.env.REDIS_PASSWORD || '',
    db: parseInt(process.env.REDIS_DB, 10) || 0,
    clusterEnabled: process.env.REDIS_CLUSTER_ENABLED === 'true',
  },

  // JWT Configuration
  jwt: {
    secret: process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-this-in-production-32chars',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'your-refresh-secret-change-this-32chars',
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    issuer: process.env.JWT_ISSUER || 'sts1-platform',
    audience: process.env.JWT_AUDIENCE || 'sts1-users',
    algorithm: 'HS256',
  },

  // Encryption Configuration
  encryption: {
    key: process.env.ENCRYPTION_KEY || 'your-32-character-encryption-key',
    algorithm: 'aes-256-gcm',
    auditLogSecret: process.env.AUDIT_LOG_SECRET || 'audit-secret-key-for-hmac-signatures',
  },

  // Feature Flags
  features: {
    aadhaarESign: process.env.FEATURE_AADHAAR_ESIGN !== 'false',
    eStamping: process.env.FEATURE_ESTAMPING !== 'false',
    eMudhraeKYC: process.env.FEATURE_EMUDHRA_EKYC !== 'false',
    bulkOperations: process.env.FEATURE_BULK_OPERATIONS !== 'false',
    whiteLabeling: process.env.FEATURE_WHITE_LABELING !== 'false',
    apiKeys: process.env.FEATURE_API_KEYS !== 'false',
    webhooks: process.env.FEATURE_WEBHOOKS !== 'false',
  },

  // CORS Configuration
  cors: {
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : ['http://localhost:3001', 'http://localhost:3000'],
    credentials: process.env.CORS_CREDENTIALS !== 'false',
  },

  // Rate Limiting Configuration
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000, // 15 minutes
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS, 10) || 100,
    skipSuccessfulRequests: process.env.RATE_LIMIT_SKIP_SUCCESSFUL_REQUESTS === 'true',
  },

  // Session Configuration
  session: {
    secret: process.env.SESSION_SECRET || 'your-session-secret-change-this-in-production',
    cookieSecure: process.env.SESSION_COOKIE_SECURE === 'true',
    cookieHttpOnly: process.env.SESSION_COOKIE_HTTP_ONLY !== 'false',
    cookieMaxAge: parseInt(process.env.SESSION_COOKIE_MAX_AGE, 10) || 24 * 60 * 60 * 1000, // 24 hours
  },

  // Security Configuration
  security: {
    hstsMaxAge: parseInt(process.env.SECURITY_HSTS_MAX_AGE, 10) || 31536000, // 1 year
    contentSecurityPolicy: process.env.SECURITY_CONTENT_SECURITY_POLICY || "default-src 'self'",
    xFrameOptions: process.env.SECURITY_X_FRAME_OPTIONS || 'DENY',
    xContentTypeOptions: process.env.SECURITY_X_CONTENT_TYPE_OPTIONS || 'nosniff',
  },

  // Swagger Configuration
  swagger: {
    enabled: process.env.SWAGGER_ENABLED !== 'false',
    title: process.env.SWAGGER_TITLE || 'STS1 Digital Signature Platform API',
    description: process.env.SWAGGER_DESCRIPTION || 'Comprehensive API for secure digital signatures with Indian compliance',
    version: process.env.SWAGGER_VERSION || '1.0.0',
    contactEmail: process.env.SWAGGER_CONTACT_EMAIL || 'api@sts1platform.com',
  },

  // Metrics Configuration
  metrics: {
    enabled: process.env.METRICS_ENABLED !== 'false',
    path: process.env.METRICS_PATH || '/metrics',
    prometheusEnabled: process.env.PROMETHEUS_ENABLED !== 'false',
  },

  // API Configuration
  api: {
    version: process.env.API_VERSION || 'v1',
    prefix: process.env.API_PREFIX || '/api',
  },
};

// Environment-specific overrides
if (config.env === 'production') {
  config.swagger.enabled = false;
  config.session.cookieSecure = true;
} else if (config.env === 'test') {
  config.database.database = 'sts1_test';
  config.redis.db = 15;
}

module.exports = config;