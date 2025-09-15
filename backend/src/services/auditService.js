/**
 * Audit Service for STS1 Platform
 * Handles tamper-evident audit logging and compliance tracking
 */

const crypto = require('crypto');
const { Pool } = require('pg');
const config = require('../config');
const logger = require('../utils/logger');

class AuditService {
  constructor() {
    this.pool = new Pool(config.database);
  }

  /**
   * Create audit log entry with cryptographic integrity
   */
  async createAuditLog({
    userId,
    action,
    resource,
    resourceId,
    ipAddress,
    userAgent,
    details = {},
    timestamp = new Date()
  }) {
    try {
      // Create audit entry data
      const auditData = {
        userId,
        action,
        resource,
        resourceId,
        ipAddress,
        userAgent,
        details: JSON.stringify(details),
        timestamp: timestamp.toISOString()
      };

      // Generate hash for integrity
      const dataString = JSON.stringify(auditData);
      const hash = crypto.createHash('sha256').update(dataString).digest('hex');

      // Get previous hash for chaining
      const previousHash = await this.getLastAuditHash();
      const chainHash = crypto.createHash('sha256')
        .update(previousHash + hash)
        .digest('hex');

      const query = `
        INSERT INTO audit_logs (
          user_id, action, resource, resource_id, ip_address, user_agent,
          details, timestamp, data_hash, chain_hash, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
        RETURNING id, timestamp, data_hash
      `;

      const values = [
        userId,
        action,
        resource,
        resourceId,
        ipAddress,
        userAgent,
        JSON.stringify(details),
        timestamp,
        hash,
        chainHash
      ];

      const result = await this.pool.query(query, values);
      
      logger.info('Audit log created', {
        auditId: result.rows[0].id,
        userId,
        action,
        resource
      });

      return result.rows[0];
    } catch (error) {
      logger.error('Failed to create audit log:', error);
      throw error;
    }
  }

  /**
   * Get last audit hash for chain integrity
   */
  async getLastAuditHash() {
    try {
      const query = `
        SELECT chain_hash 
        FROM audit_logs 
        ORDER BY created_at DESC, id DESC 
        LIMIT 1
      `;

      const result = await this.pool.query(query);
      return result.rows[0]?.chain_hash || 'genesis';
    } catch (error) {
      logger.error('Failed to get last audit hash:', error);
      return 'genesis';
    }
  }

  /**
   * Verify audit log integrity
   */
  async verifyAuditIntegrity(auditId) {
    try {
      const query = `
        SELECT * FROM audit_logs WHERE id = $1
      `;

      const result = await this.pool.query(query, [auditId]);
      const auditLog = result.rows[0];

      if (!auditLog) {
        return { valid: false, error: 'Audit log not found' };
      }

      // Recreate hash from data
      const auditData = {
        userId: auditLog.user_id,
        action: auditLog.action,
        resource: auditLog.resource,
        resourceId: auditLog.resource_id,
        ipAddress: auditLog.ip_address,
        userAgent: auditLog.user_agent,
        details: auditLog.details,
        timestamp: auditLog.timestamp.toISOString()
      };

      const dataString = JSON.stringify(auditData);
      const expectedHash = crypto.createHash('sha256').update(dataString).digest('hex');

      const isValid = expectedHash === auditLog.data_hash;

      return {
        valid: isValid,
        auditId: auditLog.id,
        expectedHash,
        actualHash: auditLog.data_hash
      };
    } catch (error) {
      logger.error('Failed to verify audit integrity:', error);
      return { valid: false, error: error.message };
    }
  }

  /**
   * Get audit logs for a user
   */
  async getUserAuditLogs(userId, options = {}) {
    try {
      const {
        limit = 50,
        offset = 0,
        startDate,
        endDate,
        actions,
        resources
      } = options;

      let whereConditions = ['user_id = $1'];
      let values = [userId];
      let paramCount = 2;

      if (startDate) {
        whereConditions.push(`timestamp >= $${paramCount}`);
        values.push(startDate);
        paramCount++;
      }

      if (endDate) {
        whereConditions.push(`timestamp <= $${paramCount}`);
        values.push(endDate);
        paramCount++;
      }

      if (actions && actions.length > 0) {
        whereConditions.push(`action = ANY($${paramCount})`);
        values.push(actions);
        paramCount++;
      }

      if (resources && resources.length > 0) {
        whereConditions.push(`resource = ANY($${paramCount})`);
        values.push(resources);
        paramCount++;
      }

      const query = `
        SELECT 
          id, action, resource, resource_id, ip_address, user_agent,
          details, timestamp, created_at
        FROM audit_logs
        WHERE ${whereConditions.join(' AND ')}
        ORDER BY timestamp DESC, id DESC
        LIMIT $${paramCount} OFFSET $${paramCount + 1}
      `;

      values.push(limit, offset);

      const result = await this.pool.query(query, values);
      return result.rows;
    } catch (error) {
      logger.error('Failed to get user audit logs:', error);
      throw error;
    }
  }

  /**
   * Get audit logs for a document
   */
  async getDocumentAuditLogs(documentId, options = {}) {
    try {
      const { limit = 100, offset = 0 } = options;

      const query = `
        SELECT 
          al.id, al.user_id, al.action, al.resource, al.resource_id,
          al.ip_address, al.user_agent, al.details, al.timestamp, al.created_at,
          u.first_name, u.last_name, u.email
        FROM audit_logs al
        LEFT JOIN users u ON al.user_id = u.id
        WHERE al.resource = 'document' AND al.resource_id = $1
        ORDER BY al.timestamp DESC, al.id DESC
        LIMIT $2 OFFSET $3
      `;

      const result = await this.pool.query(query, [documentId, limit, offset]);
      return result.rows;
    } catch (error) {
      logger.error('Failed to get document audit logs:', error);
      throw error;
    }
  }

  /**
   * Get audit logs for organization
   */
  async getOrganizationAuditLogs(organizationId, options = {}) {
    try {
      const {
        limit = 100,
        offset = 0,
        startDate,
        endDate,
        actions,
        resources
      } = options;

      let whereConditions = ['u.organization_id = $1'];
      let values = [organizationId];
      let paramCount = 2;

      if (startDate) {
        whereConditions.push(`al.timestamp >= $${paramCount}`);
        values.push(startDate);
        paramCount++;
      }

      if (endDate) {
        whereConditions.push(`al.timestamp <= $${paramCount}`);
        values.push(endDate);
        paramCount++;
      }

      if (actions && actions.length > 0) {
        whereConditions.push(`al.action = ANY($${paramCount})`);
        values.push(actions);
        paramCount++;
      }

      if (resources && resources.length > 0) {
        whereConditions.push(`al.resource = ANY($${paramCount})`);
        values.push(resources);
        paramCount++;
      }

      const query = `
        SELECT 
          al.id, al.user_id, al.action, al.resource, al.resource_id,
          al.ip_address, al.user_agent, al.details, al.timestamp, al.created_at,
          u.first_name, u.last_name, u.email
        FROM audit_logs al
        INNER JOIN users u ON al.user_id = u.id
        WHERE ${whereConditions.join(' AND ')}
        ORDER BY al.timestamp DESC, al.id DESC
        LIMIT $${paramCount} OFFSET $${paramCount + 1}
      `;

      values.push(limit, offset);

      const result = await this.pool.query(query, values);
      return result.rows;
    } catch (error) {
      logger.error('Failed to get organization audit logs:', error);
      throw error;
    }
  }

  /**
   * Generate compliance report
   */
  async generateComplianceReport(options = {}) {
    try {
      const {
        startDate,
        endDate,
        organizationId,
        userId,
        documentId,
        includeDetails = false
      } = options;

      let whereConditions = [];
      let values = [];
      let paramCount = 1;

      if (startDate) {
        whereConditions.push(`al.timestamp >= $${paramCount}`);
        values.push(startDate);
        paramCount++;
      }

      if (endDate) {
        whereConditions.push(`al.timestamp <= $${paramCount}`);
        values.push(endDate);
        paramCount++;
      }

      if (organizationId) {
        whereConditions.push(`u.organization_id = $${paramCount}`);
        values.push(organizationId);
        paramCount++;
      }

      if (userId) {
        whereConditions.push(`al.user_id = $${paramCount}`);
        values.push(userId);
        paramCount++;
      }

      if (documentId) {
        whereConditions.push(`al.resource = 'document' AND al.resource_id = $${paramCount}`);
        values.push(documentId);
        paramCount++;
      }

      const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';

      const query = `
        SELECT 
          al.id, al.user_id, al.action, al.resource, al.resource_id,
          al.ip_address, al.user_agent, al.timestamp, al.created_at,
          ${includeDetails ? 'al.details,' : ''}
          al.data_hash, al.chain_hash,
          u.first_name, u.last_name, u.email, u.role,
          o.name as organization_name
        FROM audit_logs al
        LEFT JOIN users u ON al.user_id = u.id
        LEFT JOIN organizations o ON u.organization_id = o.id
        ${whereClause}
        ORDER BY al.timestamp DESC, al.id DESC
      `;

      const result = await this.pool.query(query, values);

      // Generate report metadata
      const reportMetadata = {
        generatedAt: new Date().toISOString(),
        totalEntries: result.rows.length,
        dateRange: {
          start: startDate,
          end: endDate
        },
        filters: {
          organizationId,
          userId,
          documentId
        }
      };

      return {
        metadata: reportMetadata,
        entries: result.rows
      };
    } catch (error) {
      logger.error('Failed to generate compliance report:', error);
      throw error;
    }
  }

  /**
   * Create document signature audit log
   */
  async createSignatureAuditLog({
    userId,
    documentId,
    signatureType,
    signatureMethod,
    ipAddress,
    userAgent,
    certificateInfo = {},
    aadhaarInfo = {},
    timestamp = new Date()
  }) {
    const details = {
      signatureType,
      signatureMethod,
      certificateInfo,
      aadhaarInfo,
      signedAt: timestamp.toISOString()
    };

    return this.createAuditLog({
      userId,
      action: 'DOCUMENT_SIGNED',
      resource: 'document',
      resourceId: documentId,
      ipAddress,
      userAgent,
      details,
      timestamp
    });
  }

  /**
   * Create compliance verification audit log
   */
  async createComplianceAuditLog({
    userId,
    documentId,
    complianceType,
    verificationResult,
    certificateDetails,
    ipAddress,
    userAgent
  }) {
    const details = {
      complianceType,
      verificationResult,
      certificateDetails,
      verifiedAt: new Date().toISOString()
    };

    return this.createAuditLog({
      userId,
      action: 'COMPLIANCE_VERIFIED',
      resource: 'document',
      resourceId: documentId,
      ipAddress,
      userAgent,
      details
    });
  }

  /**
   * Verify audit chain integrity
   */
  async verifyAuditChain(startId = null, endId = null) {
    try {
      let query = `
        SELECT id, data_hash, chain_hash, created_at
        FROM audit_logs
      `;

      const conditions = [];
      const values = [];

      if (startId) {
        conditions.push('id >= $1');
        values.push(startId);
      }

      if (endId) {
        conditions.push(`id <= $${values.length + 1}`);
        values.push(endId);
      }

      if (conditions.length > 0) {
        query += ` WHERE ${conditions.join(' AND ')}`;
      }

      query += ' ORDER BY created_at ASC, id ASC';

      const result = await this.pool.query(query, values);
      const logs = result.rows;

      if (logs.length === 0) {
        return { valid: true, message: 'No logs to verify' };
      }

      let previousHash = 'genesis';
      const invalidLogs = [];

      for (const log of logs) {
        const expectedChainHash = crypto.createHash('sha256')
          .update(previousHash + log.data_hash)
          .digest('hex');

        if (expectedChainHash !== log.chain_hash) {
          invalidLogs.push({
            id: log.id,
            expected: expectedChainHash,
            actual: log.chain_hash
          });
        }

        previousHash = log.chain_hash;
      }

      return {
        valid: invalidLogs.length === 0,
        totalLogs: logs.length,
        invalidLogs,
        message: invalidLogs.length === 0 ? 'Audit chain is valid' : 'Audit chain integrity compromised'
      };
    } catch (error) {
      logger.error('Failed to verify audit chain:', error);
      throw error;
    }
  }
}

// Export singleton instance
module.exports = new AuditService();

// Export the class for testing
module.exports.AuditService = AuditService;