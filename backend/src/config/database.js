/**
 * Database Configuration for STS1 Platform
 * MongoDB connection with Mongoose
 */

const mongoose = require('mongoose');
const config = require('./index');
const logger = require('../utils/logger');

class DatabaseConfig {
  constructor() {
    this.connection = null;
    this.isConnected = false;
  }

  /**
   * Initialize MongoDB connection
   */
  async initialize() {
    try {
      const mongoUri = this.buildConnectionString();
      
      const options = {
        // Connection pool settings
        maxPoolSize: config.database.pool?.max || 20,
        minPoolSize: config.database.pool?.min || 5,
        maxIdleTimeMS: 30000,
        serverSelectionTimeoutMS: 10000,
        
        // Buffering settings
        bufferMaxEntries: 0,
        bufferCommands: false,
        
        // Authentication
        authSource: config.database.authSource || 'admin',
        
        // SSL configuration
        ssl: config.database.ssl || false,
        
        // Application name for monitoring
        appName: 'sts1-platform',
        
        // Write concern
        writeConcern: {
          w: 'majority',
          j: true,
          wtimeout: 10000
        },
        
        // Read preference
        readPreference: 'primary',
        
        // Socket timeout
        socketTimeoutMS: 45000,
        
        // Family preference for IPv4/IPv6
        family: 4
      };

      // Connect to MongoDB
      await mongoose.connect(mongoUri, options);

      this.connection = mongoose.connection;
      this.isConnected = true;

      // Handle connection events
      this.connection.on('error', (err) => {
        logger.error('MongoDB connection error:', err);
        this.isConnected = false;
      });

      this.connection.on('disconnected', () => {
        logger.warn('MongoDB disconnected');
        this.isConnected = false;
      });

      this.connection.on('reconnected', () => {
        logger.info('MongoDB reconnected');
        this.isConnected = true;
      });

      // Graceful shutdown
      process.on('SIGINT', async () => {
        await this.close();
        process.exit(0);
      });

      logger.info('MongoDB connection established successfully', {
        host: config.database.host,
        database: config.database.database,
        readyState: this.connection.readyState
      });

      return this.connection;
    } catch (error) {
      logger.error('Failed to initialize MongoDB connection:', error);
      throw error;
    }
  }

  /**
   * Build MongoDB connection string
   */
  buildConnectionString() {
    const {
      host = 'localhost',
      port = 27017,
      database = 'sts1',
      username,
      password,
      ssl
    } = config.database;

    let uri = 'mongodb://';
    
    // Add authentication if provided
    if (username && password) {
      uri += `${encodeURIComponent(username)}:${encodeURIComponent(password)}@`;
    }
    
    // Add host and port
    uri += `${host}:${port}`;
    
    // Add database name
    uri += `/${database}`;
    
    // Add query parameters
    const params = [];
    
    if (ssl) {
      params.push('ssl=true');
    }
    
    if (params.length > 0) {
      uri += `?${params.join('&')}`;
    }
    
    return uri;
  }

  /**
   * Get MongoDB connection
   */
  getConnection() {
    if (!this.connection) {
      throw new Error('Database not initialized. Call initialize() first.');
    }
    return this.connection;
  }

  /**
   * Get Mongoose instance
   */
  getMongoose() {
    return mongoose;
  }

  /**
   * Execute transaction
   */
  async transaction(callback) {
    const session = await mongoose.startSession();
    
    try {
      session.startTransaction();
      const result = await callback(session);
      await session.commitTransaction();
      return result;
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      await session.endSession();
    }
  }

  /**
   * Health check
   */
  async healthCheck() {
    try {
      const adminDb = this.connection.db.admin();
      const result = await adminDb.ping();
      
      return {
        status: 'healthy',
        connected: this.isConnected,
        timestamp: new Date().toISOString(),
        readyState: this.connection.readyState,
        host: this.connection.host,
        port: this.connection.port,
        name: this.connection.name,
        ping: result
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        connected: false,
        error: error.message,
        timestamp: new Date().toISOString()
      };
    }
  }

  /**
   * Close database connections
   */
  async close() {
    if (this.connection) {
      await mongoose.connection.close();
      this.isConnected = false;
      logger.info('MongoDB connections closed');
    }
  }

  /**
   * Get connection statistics
   */
  getStats() {
    if (!this.connection) {
      return null;
    }

    return {
      readyState: this.connection.readyState,
      host: this.connection.host,
      port: this.connection.port,
      name: this.connection.name,
      connected: this.isConnected,
      collections: Object.keys(this.connection.collections)
    };
  }
}

// Create database instance
const database = new DatabaseConfig();

// Test database connection
async function testConnection() {
  try {
    await database.initialize();
    return true;
  } catch (error) {
    logger.error('Database connection failed:', error);
    return false;
  }
}

// Graceful shutdown
async function closeConnection() {
  try {
    await database.close();
  } catch (error) {
    logger.error('Error closing database connection:', error);
  }
}

module.exports = database;
module.exports.testConnection = testConnection;
module.exports.closeConnection = closeConnection;