/**
 * WebSocket Service for STS1 Platform
 * Real-time communication for document status updates
 */

const logger = require('../utils/logger');

function initializeWebSockets(io) {
  logger.info('WebSocket service initialized');
  
  io.on('connection', (socket) => {
    logger.info('Client connected to WebSocket', { socketId: socket.id });
    
    // Join user-specific room
    socket.on('join_user_room', (userId) => {
      socket.join(`user_${userId}`);
      logger.info('User joined room', { userId, socketId: socket.id });
    });
    
    // Join document-specific room
    socket.on('join_document_room', (documentId) => {
      socket.join(`document_${documentId}`);
      logger.info('Joined document room', { documentId, socketId: socket.id });
    });
    
    socket.on('disconnect', () => {
      logger.info('Client disconnected from WebSocket', { socketId: socket.id });
    });
  });
}

module.exports = { initializeWebSockets };