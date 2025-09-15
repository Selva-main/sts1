/**
 * Swagger/OpenAPI Configuration for STS1 Platform
 * API documentation setup
 */

const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');
const config = require('./index');

// Swagger definition
const swaggerDefinition = {
  openapi: '3.0.0',
  info: {
    title: config.swagger.title,
    version: config.swagger.version,
    description: config.swagger.description,
    contact: {
      email: config.swagger.contactEmail,
    },
    license: {
      name: 'MIT',
      url: 'https://opensource.org/licenses/MIT',
    },
  },
  servers: [
    {
      url: `http://localhost:${config.server.port}/api`,
      description: 'Development server',
    },
    {
      url: 'https://api.sts1platform.com/api',
      description: 'Production server',
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      apiKey: {
        type: 'apiKey',
        in: 'header',
        name: 'X-API-Key',
      },
    },
    schemas: {
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', format: 'email' },
          firstName: { type: 'string' },
          lastName: { type: 'string' },
          role: { type: 'string', enum: ['admin', 'manager', 'member'] },
          organizationId: { type: 'string', format: 'uuid' },
          aadhaarVerified: { type: 'boolean' },
          emudhraeKYCVerified: { type: 'boolean' },
          twoFactorEnabled: { type: 'boolean' },
        },
      },
      Document: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          title: { type: 'string' },
          description: { type: 'string' },
          status: { 
            type: 'string', 
            enum: ['draft', 'pending', 'in_progress', 'completed', 'cancelled', 'expired'] 
          },
          fileUrl: { type: 'string', format: 'uri' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      SignatureField: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          fieldType: { 
            type: 'string', 
            enum: ['signature', 'initial', 'date', 'text', 'checkbox'] 
          },
          pageNumber: { type: 'integer', minimum: 1 },
          xPosition: { type: 'number' },
          yPosition: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
          isRequired: { type: 'boolean' },
        },
      },
      Error: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              message: { type: 'string' },
              code: { type: 'string' },
              timestamp: { type: 'string', format: 'date-time' },
              requestId: { type: 'string' },
            },
          },
        },
      },
      Success: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          message: { type: 'string' },
          data: { type: 'object' },
        },
      },
    },
  },
  security: [
    {
      bearerAuth: [],
    },
  ],
  tags: [
    {
      name: 'Authentication',
      description: 'User authentication and authorization',
    },
    {
      name: 'Documents',
      description: 'Document management operations',
    },
    {
      name: 'Signatures',
      description: 'Digital signature workflows',
    },
    {
      name: 'Indian Compliance',
      description: 'Aadhaar eSign, eStamping, and eMudhra eKYC',
    },
    {
      name: 'Admin',
      description: 'Administrative operations',
    },
    {
      name: 'Analytics',
      description: 'Analytics and reporting',
    },
  ],
};

// Options for swagger-jsdoc
const swaggerOptions = {
  definition: swaggerDefinition,
  apis: [
    './src/routes/*.js',
    './src/models/*.js',
  ],
};

// Generate swagger specification
const swaggerSpec = swaggerJsdoc(swaggerOptions);

// Swagger UI options
const swaggerUiOptions = {
  explorer: true,
  swaggerOptions: {
    persistAuthorization: true,
    displayRequestDuration: true,
    filter: true,
    showExtensions: true,
    showCommonExtensions: true,
  },
  customCss: `
    .swagger-ui .topbar { display: none }
    .swagger-ui .info .title { color: #1976d2 }
  `,
  customSiteTitle: 'STS1 API Documentation',
};

// Setup swagger middleware
function setupSwagger(app) {
  if (!config.swagger.enabled) {
    return;
  }

  // Serve swagger documentation
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, swaggerUiOptions));
  
  // Serve swagger JSON
  app.get('/api-docs.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(swaggerSpec);
  });

  console.log(`📚 API Documentation available at http://localhost:${config.server.port}/api-docs`);
}

module.exports = {
  setupSwagger,
  swaggerSpec,
};