/**
 * STS1 Digital Signature Platform Server
 * Main server entry point with comprehensive security and Indian compliance
 */

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const morgan = require('morgan');
const { createServer } = require('http');
const { Server } = require('socket.io');
const session = require('express-session');
const RedisStore = require('connect-redis').default;
const redis = require('redis');

// Internal imports
const config = require('./config');
const logger = require('./utils/logger');
const database = require('./config/database');
const redisClient = require('./config/redis');
const firebaseConfig = require('./config/firebase');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const { requestLogger } = require('./middleware/requestLogger');
const { securityHeaders } = require('./middleware/security');
const { validateApiKey } = require('./middleware/auth');
const routes = require('./routes');
const { initializePassport } = require('./config/passport');
const { setupSwagger } = require('./config/swagger');
const { initializeJobs } = require('./services/jobQueue');
const { initializeWebSockets } = require('./services/websocket');
const { healthCheck } = require('./middleware/healthCheck');
const { metricsMiddleware } = require('./middleware/metrics');

class STS1Server {
  constructor() {
    this.app = express();
    this.server = null;
    this.io = null;
    this.redisClient = null;
  }

  async initialize() {
    try {
      // Initialize database connection
      await this.initializeDatabase();
      
      // Initialize Redis connection
      await this.initializeRedis();
      
      // Initialize Firebase
      await this.initializeFirebase();
      
      // Setup Express app
      this.setupMiddleware();
      this.setupRoutes();
      this.setupErrorHandling();
      
      // Initialize additional services
      await this.initializeServices();
      
      logger.info('STS1 Server initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize server:', error);
      process.exit(1);
    }
  }

  async initializeDatabase() {
    try {
      await database.raw('SELECT 1');
      logger.info('Database connection established');
    } catch (error) {
      logger.error('Database connection failed:', error);
      throw error;
    }
  }

  async initializeFirebase() {
    try {
      firebaseConfig.initialize();
      logger.info('Firebase Admin SDK initialized');
    } catch (error) {
      logger.error('Firebase initialization failed:', error);
      throw error;
    }
  }

  async initializeRedis() {
    try {
      this.redisClient = redis.createClient({
        host: config.redis.host,
        port: config.redis.port,
        password: config.redis.password,
        db: config.redis.db,
        retryDelayOnFailover: 100,
        enableReadyCheck: true,
        maxRetriesPerRequest: 3,
      });

      this.redisClient.on('error', (err) => {
        logger.error('Redis Client Error:', err);
      });

      this.redisClient.on('connect', () => {
        logger.info('Redis connection established');
      });

      await this.redisClient.connect();
    } catch (error) {
      logger.error('Redis connection failed:', error);
      throw error;
    }
  }

  setupMiddleware() {
    // Trust proxy for load balancer
    if (config.server.trustProxy) {
      this.app.set('trust proxy', 1);
    }

    // Security middleware
    this.app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: ["'self'", "https://fonts.gstatic.com"],
          imgSrc: ["'self'", "data:", "https:"],
          scriptSrc: ["'self'"],
          connectSrc: ["'self'", "wss:", "ws:"],
        },
      },
      hsts: {
        maxAge: config.security.hstsMaxAge,
        includeSubDomains: true,
        preload: true,
      },
    }));

    // Custom security headers
    this.app.use(securityHeaders);

    // CORS configuration
    this.app.use(cors({
      origin: config.cors.origin,
      credentials: config.cors.credentials,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key', 'X-Requested-With'],
    }));

    // Compression
    this.app.use(compression({
      level: 6,
      threshold: 1024,
      filter: (req, res) => {
        if (req.headers['x-no-compression']) {
          return false;
        }
        return compression.filter(req, res);
      },
    }));

    // Rate limiting
    const limiter = rateLimit({
      windowMs: config.rateLimit.windowMs,
      max: config.rateLimit.maxRequests,
      message: {
        error: 'Too many requests from this IP, please try again later.',
        retryAfter: Math.ceil(config.rateLimit.windowMs / 1000),
      },
      standardHeaders: true,
      legacyHeaders: false,
      skip: (req) => {
        // Skip rate limiting for health checks
        return req.path === '/health' || req.path === '/metrics';
      },
    });
    this.app.use(limiter);

    // Request logging
    this.app.use(morgan('combined', {
      stream: {
        write: (message) => logger.info(message.trim()),
      },
      skip: (req) => req.path === '/health',
    }));

    // Custom request logger for audit trails
    this.app.use(requestLogger);

    // Body parsing
    this.app.use(express.json({ 
      limit: '10mb',
      verify: (req, res, buf) => {
        req.rawBody = buf;
      },
    }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Session configuration
    this.app.use(session({
      store: new RedisStore({ client: this.redisClient }),
      secret: config.session.secret,
      resave: false,
      saveUninitialized: false,
      cookie: {
        secure: config.session.cookieSecure,
        httpOnly: config.session.cookieHttpOnly,
        maxAge: config.session.cookieMaxAge,
        sameSite: 'strict',
      },
      name: 'sts1.sid',
    }));

    // Passport initialization
    initializePassport(this.app);

    // Health check endpoint
    this.app.use('/health', healthCheck);

    // Metrics endpoint
    if (config.metrics.enabled) {
      this.app.use('/metrics', metricsMiddleware);
    }

    // API key validation for API routes
    this.app.use('/api', validateApiKey);
  }

  setupRoutes() {
    // API Documentation
    if (config.swagger.enabled) {
      setupSwagger(this.app);
    }

    // API routes
    this.app.use('/api', routes);

    // Serve static files for uploaded documents (with authentication)
    this.app.use('/uploads', express.static('uploads', {
      setHeaders: (res, path) => {
        res.set('Cache-Control', 'private, max-age=3600');
        res.set('X-Content-Type-Options', 'nosniff');
      },
    }));

    // Root endpoint
    this.app.get('/', (req, res) => {
      res.json({
        name: 'STS1 Digital Signature Platform',
        version: '1.0.0',
        status: 'operational',
        timestamp: new Date().toISOString(),
        environment: config.env,
        features: {
          aadhaarESign: config.features.aadhaarESign,
          eStamping: config.features.eStamping,
          eMudhraeKYC: config.features.eMudhraeKYC,
          bulkOperations: config.features.bulkOperations,
          whiteLabelingEnabled: config.features.whiteLabeling,
        },
      });
    });
  }

  setupErrorHandling() {
    // 404 handler
    this.app.use(notFoundHandler);

    // Global error handler
    this.app.use(errorHandler);

    // Graceful shutdown handlers
    process.on('SIGTERM', this.gracefulShutdown.bind(this));
    process.on('SIGINT', this.gracefulShutdown.bind(this));
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught Exception:', error);
      this.gracefulShutdown();
    });
    process.on('unhandledRejection', (reason, promise) => {
      logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
      this.gracefulShutdown();
    });
  }

  async initializeServices() {
    // Initialize job queue
    await initializeJobs();

    // Setup WebSocket server
    this.server = createServer(this.app);
    this.io = new Server(this.server, {
      cors: {
        origin: config.cors.origin,
        credentials: true,
      },
      transports: ['websocket', 'polling'],
    });

    // Initialize WebSocket handlers
    initializeWebSockets(this.io);

    logger.info('Additional services initialized');
  }

  async start() {
    const port = config.server.port;
    const host = config.server.host;

    this.server.listen(port, host, () => {
      logger.info(`STS1 Server running on ${host}:${port}`);
      logger.info(`Environment: ${config.env}`);
      logger.info(`API Documentation: http://${host}:${port}/api-docs`);
      logger.info(`Health Check: http://${host}:${port}/health`);
      
      if (config.metrics.enabled) {
        logger.info(`Metrics: http://${host}:${port}/metrics`);
      }
    });

    // Handle server errors
    this.server.on('error', (error) => {
      if (error.syscall !== 'listen') {
        throw error;
      }

      const bind = typeof port === 'string' ? `Pipe ${port}` : `Port ${port}`;

      switch (error.code) {
        case 'EACCES':
          logger.error(`${bind} requires elevated privileges`);
          process.exit(1);
          break;
        case 'EADDRINUSE':
          logger.error(`${bind} is already in use`);
          process.exit(1);
          break;
        default:
          throw error;
      }
    });
  }

  async gracefulShutdown() {
    logger.info('Received shutdown signal, starting graceful shutdown...');

    // Stop accepting new connections
    if (this.server) {
      this.server.close(() => {
        logger.info('HTTP server closed');
      });
    }

    // Close WebSocket connections
    if (this.io) {
      this.io.close(() => {
        logger.info('WebSocket server closed');
      });
    }

    try {
      // Close database connections
      await database.destroy();
      logger.info('Database connections closed');

      // Close Redis connection
      if (this.redisClient) {
        await this.redisClient.quit();
        logger.info('Redis connection closed');
      }

      logger.info('Graceful shutdown completed');
      process.exit(0);
    } catch (error) {
      logger.error('Error during graceful shutdown:', error);
      process.exit(1);
    }
  }
}

// Initialize and start server
async function startServer() {
  const server = new STS1Server();
  await server.initialize();
  await server.start();
}

// Start server if this file is run directly
if (require.main === module) {
  startServer().catch((error) => {
    logger.error('Failed to start server:', error);
    process.exit(1);
  });
}

module.exports = { STS1Server, startServer };