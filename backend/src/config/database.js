/**
 * Database Configuration for STS1 Platform
 * PostgreSQL connection with Knex.js
 */

const knex = require('knex');
const config = require('./index');
const logger = require('../utils/logger');

// Database configuration
const dbConfig = {
  client: 'postgresql',
  connection: {
    host: config.database.host,
    port: config.database.port,
    database: config.database.database,
    user: config.database.username,
    password: config.database.password,
    ssl: config.database.ssl ? { rejectUnauthorized: false } : false,
  },
  pool: {
    min: config.database.pool.min,
    max: config.database.pool.max,
    acquireTimeoutMillis: 30000,
    createTimeoutMillis: 30000,
    destroyTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    reapIntervalMillis: 1000,
    createRetryIntervalMillis: 200,
  },
  migrations: config.database.migrations,
  seeds: config.database.seeds,
  debug: config.env === 'development',
};

// Create database instance
const database = knex(dbConfig);

// Database connection event handlers
database.on('query', (query) => {
  if (config.env === 'development') {
    logger.database('query', query.sql, 0, { bindings: query.bindings });
  }
});

database.on('query-response', (response, query) => {
  const duration = query.duration || 0;
  logger.database('query_response', query.sql, duration, { 
    rowCount: response?.rowCount || 0 
  });
});

database.on('query-error', (error, query) => {
  logger.error('Database Query Error', {
    error: error.message,
    sql: query.sql,
    bindings: query.bindings
  });
});

// Test database connection
async function testConnection() {
  try {
    await database.raw('SELECT 1');
    logger.info('Database connection established successfully');
    return true;
  } catch (error) {
    logger.error('Database connection failed:', error);
    return false;
  }
}

// Graceful shutdown
async function closeConnection() {
  try {
    await database.destroy();
    logger.info('Database connection closed');
  } catch (error) {
    logger.error('Error closing database connection:', error);
  }
}

module.exports = database;
module.exports.testConnection = testConnection;
module.exports.closeConnection = closeConnection;