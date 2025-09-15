/**
 * WebSocket Service for STS1 Platform
 * Real-time communication for document status updates and notifications
 */

import { io, Socket } from 'socket.io-client';
import { toast } from 'react-toastify';

// Types
export interface DocumentStatusUpdate {
  documentId: string;
  status: string;
  signerId?: string;
  signerEmail?: string;
  timestamp: string;
  message?: string;
}

export interface NotificationData {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  actionUrl?: string;
}

export interface SigningSessionUpdate {
  sessionId: string;
  documentId: string;
  status: 'started' | 'completed' | 'failed' | 'expired';
  signerEmail: string;
  timestamp: string;
}

// Event types
export type SocketEventMap = {
  // Document events
  'document:status_updated': (data: DocumentStatusUpdate) => void;
  'document:signed': (data: DocumentStatusUpdate) => void;
  'document:rejected': (data: DocumentStatusUpdate) => void;
  'document:expired': (data: DocumentStatusUpdate) => void;
  
  // Signing session events
  'signing:session_started': (data: SigningSessionUpdate) => void;
  'signing:session_completed': (data: SigningSessionUpdate) => void;
  'signing:session_failed': (data: SigningSessionUpdate) => void;
  
  // Notification events
  'notification:new': (data: NotificationData) => void;
  'notification:updated': (data: NotificationData) => void;
  
  // System events
  'system:maintenance': (data: { message: string; scheduledAt: string }) => void;
  'system:announcement': (data: { message: string; type: string }) => void;
  
  // Connection events
  'connect': () => void;
  'disconnect': () => void;
  'connect_error': (error: Error) => void;
  'reconnect': (attemptNumber: number) => void;
  'reconnect_error': (error: Error) => void;
};

class SocketService {
  private socket: Socket | null = null;
  private isConnected = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private eventListeners: Map<string, Set<Function>> = new Map();

  constructor() {
    this.setupEventListeners();
  }

  // Connect to WebSocket server
  connect(token?: string): void {
    if (this.socket?.connected) {
      return;
    }

    const serverUrl = process.env.REACT_APP_WS_URL || 'http://localhost:3000';
    
    this.socket = io(serverUrl, {
      auth: {
        token: token || localStorage.getItem('sts1_access_token'),
      },
      transports: ['websocket', 'polling'],
      timeout: 20000,
      reconnection: true,
      reconnectionAttempts: this.maxReconnectAttempts,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    this.setupSocketEventHandlers();
  }

  // Disconnect from WebSocket server
  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.isConnected = false;
    }
  }

  // Setup socket event handlers
  private setupSocketEventHandlers(): void {
    if (!this.socket) return;

    // Connection events
    this.socket.on('connect', () => {
      console.log('Connected to WebSocket server');
      this.isConnected = true;
      this.reconnectAttempts = 0;
      this.emit('connect');
    });

    this.socket.on('disconnect', (reason) => {
      console.log('Disconnected from WebSocket server:', reason);
      this.isConnected = false;
      this.emit('disconnect');
    });

    this.socket.on('connect_error', (error) => {
      console.error('WebSocket connection error:', error);
      this.emit('connect_error', error);
    });

    this.socket.on('reconnect', (attemptNumber) => {
      console.log('Reconnected to WebSocket server, attempt:', attemptNumber);
      this.reconnectAttempts = attemptNumber;
      this.emit('reconnect', attemptNumber);
    });

    this.socket.on('reconnect_error', (error) => {
      console.error('WebSocket reconnection error:', error);
      this.emit('reconnect_error', error);
    });

    // Document events
    this.socket.on('document:status_updated', (data: DocumentStatusUpdate) => {
      console.log('Document status updated:', data);
      this.emit('document:status_updated', data);
      
      // Show toast notification
      toast.info(`Document "${data.documentId}" status updated to ${data.status}`);
    });

    this.socket.on('document:signed', (data: DocumentStatusUpdate) => {
      console.log('Document signed:', data);
      this.emit('document:signed', data);
      
      toast.success(`Document signed by ${data.signerEmail}`);
    });

    this.socket.on('document:rejected', (data: DocumentStatusUpdate) => {
      console.log('Document rejected:', data);
      this.emit('document:rejected', data);
      
      toast.warning(`Document rejected by ${data.signerEmail}`);
    });

    this.socket.on('document:expired', (data: DocumentStatusUpdate) => {
      console.log('Document expired:', data);
      this.emit('document:expired', data);
      
      toast.error(`Document "${data.documentId}" has expired`);
    });

    // Signing session events
    this.socket.on('signing:session_started', (data: SigningSessionUpdate) => {
      console.log('Signing session started:', data);
      this.emit('signing:session_started', data);
    });

    this.socket.on('signing:session_completed', (data: SigningSessionUpdate) => {
      console.log('Signing session completed:', data);
      this.emit('signing:session_completed', data);
    });

    this.socket.on('signing:session_failed', (data: SigningSessionUpdate) => {
      console.log('Signing session failed:', data);
      this.emit('signing:session_failed', data);
      
      toast.error('Signing session failed. Please try again.');
    });

    // Notification events
    this.socket.on('notification:new', (data: NotificationData) => {
      console.log('New notification:', data);
      this.emit('notification:new', data);
      
      // Show toast based on notification type
      const toastMethod = toast[data.type] || toast.info;
      toastMethod(data.message);
    });

    this.socket.on('notification:updated', (data: NotificationData) => {
      console.log('Notification updated:', data);
      this.emit('notification:updated', data);
    });

    // System events
    this.socket.on('system:maintenance', (data) => {
      console.log('System maintenance notification:', data);
      this.emit('system:maintenance', data);
      
      toast.warning(`System maintenance scheduled: ${data.message}`);
    });

    this.socket.on('system:announcement', (data) => {
      console.log('System announcement:', data);
      this.emit('system:announcement', data);
      
      toast.info(data.message);
    });
  }

  // Setup event listener management
  private setupEventListeners(): void {
    // Initialize event listener map
    Object.keys({} as SocketEventMap).forEach(event => {
      this.eventListeners.set(event, new Set());
    });
  }

  // Add event listener
  on<K extends keyof SocketEventMap>(event: K, listener: SocketEventMap[K]): void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }
    this.eventListeners.get(event)!.add(listener);
  }

  // Remove event listener
  off<K extends keyof SocketEventMap>(event: K, listener: SocketEventMap[K]): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.delete(listener);
    }
  }

  // Emit event to listeners
  private emit<K extends keyof SocketEventMap>(event: K, ...args: Parameters<SocketEventMap[K]>): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.forEach(listener => {
        try {
          (listener as any)(...args);
        } catch (error) {
          console.error(`Error in socket event listener for ${event}:`, error);
        }
      });
    }
  }

  // Join user-specific room
  joinUserRoom(userId: string): void {
    if (this.socket?.connected) {
      this.socket.emit('join_user_room', userId);
      console.log('Joined user room:', userId);
    }
  }

  // Leave user-specific room
  leaveUserRoom(userId: string): void {
    if (this.socket?.connected) {
      this.socket.emit('leave_user_room', userId);
      console.log('Left user room:', userId);
    }
  }

  // Join document-specific room
  joinDocumentRoom(documentId: string): void {
    if (this.socket?.connected) {
      this.socket.emit('join_document_room', documentId);
      console.log('Joined document room:', documentId);
    }
  }

  // Leave document-specific room
  leaveDocumentRoom(documentId: string): void {
    if (this.socket?.connected) {
      this.socket.emit('leave_document_room', documentId);
      console.log('Left document room:', documentId);
    }
  }

  // Join organization-specific room
  joinOrganizationRoom(organizationId: string): void {
    if (this.socket?.connected) {
      this.socket.emit('join_organization_room', organizationId);
      console.log('Joined organization room:', organizationId);
    }
  }

  // Leave organization-specific room
  leaveOrganizationRoom(organizationId: string): void {
    if (this.socket?.connected) {
      this.socket.emit('leave_organization_room', organizationId);
      console.log('Left organization room:', organizationId);
    }
  }

  // Send custom event
  emit(event: string, data?: any): void {
    if (this.socket?.connected) {
      this.socket.emit(event, data);
    }
  }

  // Get connection status
  isSocketConnected(): boolean {
    return this.isConnected && !!this.socket?.connected;
  }

  // Get socket instance (for advanced usage)
  getSocket(): Socket | null {
    return this.socket;
  }

  // Manually trigger reconnection
  reconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket.connect();
    }
  }
}

// Create and export singleton instance
export const socketService = new SocketService();
export default socketService;