/**
 * Authentication Service for STS1 Platform
 * Handles user authentication, token management, and session handling
 */

import axios, { AxiosResponse } from 'axios';
import { toast } from 'react-toastify';

// Types
export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'admin' | 'manager' | 'member';
  organizationId?: string;
  aadhaarVerified: boolean;
  emudhraeKYCVerified: boolean;
  twoFactorEnabled: boolean;
  profilePicture?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface RegisterData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  organizationName?: string;
}

export interface AuthResponse {
  success: boolean;
  data: {
    user: User;
    token: string;
    refreshToken: string;
    expiresIn: number;
  };
}

export interface RefreshTokenResponse {
  success: boolean;
  data: {
    token: string;
    expiresIn: number;
  };
}

// Constants
const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3000/api';
const TOKEN_KEY = 'sts1_access_token';
const REFRESH_TOKEN_KEY = 'sts1_refresh_token';
const USER_KEY = 'sts1_user';

class AuthService {
  private token: string | null = null;
  private refreshToken: string | null = null;
  private user: User | null = null;
  private refreshPromise: Promise<string> | null = null;

  constructor() {
    this.loadFromStorage();
    this.setupAxiosInterceptors();
  }

  // Load authentication data from localStorage
  private loadFromStorage(): void {
    try {
      this.token = localStorage.getItem(TOKEN_KEY);
      this.refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
      const userStr = localStorage.getItem(USER_KEY);
      this.user = userStr ? JSON.parse(userStr) : null;
    } catch (error) {
      console.error('Error loading auth data from storage:', error);
      this.clearStorage();
    }
  }

  // Save authentication data to localStorage
  private saveToStorage(token: string, refreshToken: string, user: User): void {
    try {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      this.token = token;
      this.refreshToken = refreshToken;
      this.user = user;
    } catch (error) {
      console.error('Error saving auth data to storage:', error);
    }
  }

  // Clear authentication data from storage
  private clearStorage(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this.token = null;
    this.refreshToken = null;
    this.user = null;
  }

  // Setup Axios interceptors for automatic token handling
  private setupAxiosInterceptors(): void {
    // Request interceptor to add token
    axios.interceptors.request.use(
      (config) => {
        if (this.token && config.url?.startsWith(API_BASE_URL)) {
          config.headers.Authorization = `Bearer ${this.token}`;
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Response interceptor to handle token refresh
    axios.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config;

        if (
          error.response?.status === 401 &&
          !originalRequest._retry &&
          this.refreshToken
        ) {
          originalRequest._retry = true;

          try {
            const newToken = await this.handleTokenRefresh();
            originalRequest.headers.Authorization = `Bearer ${newToken}`;
            return axios(originalRequest);
          } catch (refreshError) {
            this.logout();
            return Promise.reject(refreshError);
          }
        }

        return Promise.reject(error);
      }
    );
  }

  // Handle token refresh
  private async handleTokenRefresh(): Promise<string> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = this.refreshTokenRequest();
    
    try {
      const newToken = await this.refreshPromise;
      return newToken;
    } finally {
      this.refreshPromise = null;
    }
  }

  // Make refresh token request
  private async refreshTokenRequest(): Promise<string> {
    if (!this.refreshToken) {
      throw new Error('No refresh token available');
    }

    const response: AxiosResponse<RefreshTokenResponse> = await axios.post(
      `${API_BASE_URL}/auth/refresh`,
      { refreshToken: this.refreshToken }
    );

    if (response.data.success) {
      const { token } = response.data.data;
      localStorage.setItem(TOKEN_KEY, token);
      this.token = token;
      return token;
    }

    throw new Error('Token refresh failed');
  }

  // Login user
  async login(credentials: LoginCredentials): Promise<User> {
    try {
      const response: AxiosResponse<AuthResponse> = await axios.post(
        `${API_BASE_URL}/auth/login`,
        credentials
      );

      if (response.data.success) {
        const { user, token, refreshToken } = response.data.data;
        this.saveToStorage(token, refreshToken, user);
        
        toast.success(`Welcome back, ${user.firstName}!`);
        return user;
      }

      throw new Error('Login failed');
    } catch (error: any) {
      const message = error.response?.data?.error?.message || 'Login failed';
      toast.error(message);
      throw error;
    }
  }

  // Register user
  async register(data: RegisterData): Promise<User> {
    try {
      const response: AxiosResponse<AuthResponse> = await axios.post(
        `${API_BASE_URL}/auth/register`,
        data
      );

      if (response.data.success) {
        const { user, token, refreshToken } = response.data.data;
        this.saveToStorage(token, refreshToken, user);
        
        toast.success('Account created successfully!');
        return user;
      }

      throw new Error('Registration failed');
    } catch (error: any) {
      const message = error.response?.data?.error?.message || 'Registration failed';
      toast.error(message);
      throw error;
    }
  }

  // Logout user
  async logout(): Promise<void> {
    try {
      if (this.token) {
        await axios.post(`${API_BASE_URL}/auth/logout`);
      }
    } catch (error) {
      console.error('Logout request failed:', error);
    } finally {
      this.clearStorage();
      toast.info('You have been logged out');
    }
  }

  // Get current user
  getCurrentUser(): User | null {
    return this.user;
  }

  // Check if user is authenticated
  isAuthenticated(): boolean {
    return !!this.token && !!this.user;
  }

  // Get access token
  getToken(): string | null {
    return this.token;
  }

  // Check if user has specific role
  hasRole(role: string): boolean {
    return this.user?.role === role;
  }

  // Check if user has any of the specified roles
  hasAnyRole(roles: string[]): boolean {
    return !!this.user?.role && roles.includes(this.user.role);
  }

  // Update user profile
  async updateProfile(updates: Partial<User>): Promise<User> {
    try {
      const response = await axios.put(`${API_BASE_URL}/profile`, updates);
      
      if (response.data.success) {
        const updatedUser = { ...this.user, ...updates } as User;
        localStorage.setItem(USER_KEY, JSON.stringify(updatedUser));
        this.user = updatedUser;
        
        toast.success('Profile updated successfully');
        return updatedUser;
      }

      throw new Error('Profile update failed');
    } catch (error: any) {
      const message = error.response?.data?.error?.message || 'Profile update failed';
      toast.error(message);
      throw error;
    }
  }

  // Change password
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    try {
      const response = await axios.post(`${API_BASE_URL}/auth/change-password`, {
        currentPassword,
        newPassword,
      });

      if (response.data.success) {
        toast.success('Password changed successfully');
        return;
      }

      throw new Error('Password change failed');
    } catch (error: any) {
      const message = error.response?.data?.error?.message || 'Password change failed';
      toast.error(message);
      throw error;
    }
  }

  // Enable two-factor authentication
  async enableTwoFactor(): Promise<{ qrCode: string; secret: string }> {
    try {
      const response = await axios.post(`${API_BASE_URL}/auth/2fa/enable`);
      
      if (response.data.success) {
        return response.data.data;
      }

      throw new Error('Failed to enable 2FA');
    } catch (error: any) {
      const message = error.response?.data?.error?.message || 'Failed to enable 2FA';
      toast.error(message);
      throw error;
    }
  }

  // Verify two-factor authentication
  async verifyTwoFactor(token: string): Promise<void> {
    try {
      const response = await axios.post(`${API_BASE_URL}/auth/2fa/verify`, { token });
      
      if (response.data.success) {
        if (this.user) {
          this.user.twoFactorEnabled = true;
          localStorage.setItem(USER_KEY, JSON.stringify(this.user));
        }
        toast.success('Two-factor authentication enabled');
        return;
      }

      throw new Error('2FA verification failed');
    } catch (error: any) {
      const message = error.response?.data?.error?.message || '2FA verification failed';
      toast.error(message);
      throw error;
    }
  }

  // Disable two-factor authentication
  async disableTwoFactor(token: string): Promise<void> {
    try {
      const response = await axios.post(`${API_BASE_URL}/auth/2fa/disable`, { token });
      
      if (response.data.success) {
        if (this.user) {
          this.user.twoFactorEnabled = false;
          localStorage.setItem(USER_KEY, JSON.stringify(this.user));
        }
        toast.success('Two-factor authentication disabled');
        return;
      }

      throw new Error('Failed to disable 2FA');
    } catch (error: any) {
      const message = error.response?.data?.error?.message || 'Failed to disable 2FA';
      toast.error(message);
      throw error;
    }
  }

  // Request password reset
  async requestPasswordReset(email: string): Promise<void> {
    try {
      const response = await axios.post(`${API_BASE_URL}/auth/forgot-password`, { email });
      
      if (response.data.success) {
        toast.success('Password reset email sent');
        return;
      }

      throw new Error('Password reset request failed');
    } catch (error: any) {
      const message = error.response?.data?.error?.message || 'Password reset request failed';
      toast.error(message);
      throw error;
    }
  }

  // Reset password with token
  async resetPassword(token: string, newPassword: string): Promise<void> {
    try {
      const response = await axios.post(`${API_BASE_URL}/auth/reset-password`, {
        token,
        newPassword,
      });
      
      if (response.data.success) {
        toast.success('Password reset successfully');
        return;
      }

      throw new Error('Password reset failed');
    } catch (error: any) {
      const message = error.response?.data?.error?.message || 'Password reset failed';
      toast.error(message);
      throw error;
    }
  }
}

// Create and export singleton instance
export const authService = new AuthService();
export default authService;