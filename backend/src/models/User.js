/**
 * User Model for STS1 Platform
 * MongoDB schema and methods for user management with security and compliance features
 */

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { Schema } = mongoose;

// OAuth Account Schema
const oauthAccountSchema = new Schema({
  provider: {
    type: String,
    required: true,
    enum: ['google', 'microsoft']
  },
  providerId: {
    type: String,
    required: true
  },
  providerEmail: {
    type: String,
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// User Schema
const userSchema = new Schema({
  firebaseUid: {
    type: String,
    unique: true,
    sparse: true,
    index: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    index: true
  },
  passwordHash: {
    type: String,
    required: function() {
      // Password is required only if Firebase UID is not present
      return !this.firebaseUid;
    }
  },
  firstName: {
    type: String,
    required: true,
    trim: true
  },
  lastName: {
    type: String,
    required: true,
    trim: true
  },
  role: {
    type: String,
    enum: ['admin', 'manager', 'member'],
    default: 'member',
    index: true
  },
  organizationId: {
    type: Schema.Types.ObjectId,
    ref: 'Organization',
    index: true
  },
  phoneNumber: {
    type: String,
    trim: true
  },
  
  // Email verification
  emailVerified: {
    type: Boolean,
    default: false
  },
  emailVerificationToken: {
    type: String
  },
  emailVerificationExpires: {
    type: Date
  },
  
  // Password reset
  passwordResetToken: {
    type: String
  },
  passwordResetExpires: {
    type: Date
  },
  
  // Two-factor authentication
  twoFactorEnabled: {
    type: Boolean,
    default: false
  },
  twoFactorSecret: {
    type: String
  },
  
  // OAuth accounts
  oauthAccounts: [oauthAccountSchema],
  
  // Login tracking
  lastLoginAt: {
    type: Date
  },
  lastLoginIp: {
    type: String
  },
  lastLoginUserAgent: {
    type: String
  },
  
  // Indian compliance flags
  aadhaarVerified: {
    type: Boolean,
    default: false
  },
  aadhaarMasked: {
    type: String // Store only masked Aadhaar for compliance
  },
  eMudhraCertified: {
    type: Boolean,
    default: false
  },
  eMudhraCertificateId: {
    type: String
  },
  eMudhraCertificateExpiry: {
    type: Date
  },
  
  // Account status
  isActive: {
    type: Boolean,
    default: true
  },
  deletedAt: {
    type: Date,
    default: null
  },
  
  // Timestamps
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true,
  toJSON: {
    transform: function(doc, ret) {
      // Remove sensitive fields from JSON output
      delete ret.passwordHash;
      delete ret.twoFactorSecret;
      delete ret.emailVerificationToken;
      delete ret.passwordResetToken;
      delete ret.__v;
      return ret;
    }
  }
});

// Indexes for performance
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ firebaseUid: 1 }, { unique: true, sparse: true });
userSchema.index({ organizationId: 1 });
userSchema.index({ role: 1 });
userSchema.index({ createdAt: -1 });
userSchema.index({ emailVerificationToken: 1 });
userSchema.index({ passwordResetToken: 1 });
userSchema.index({ deletedAt: 1 });

// Pre-save middleware to hash password
userSchema.pre('save', async function(next) {
  // Only hash password if it's modified
  if (!this.isModified('passwordHash')) {
    return next();
  }

  try {
    const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
    this.passwordHash = await bcrypt.hash(this.passwordHash, saltRounds);
    next();
  } catch (error) {
    next(error);
  }
});

// Pre-save middleware to update timestamps
userSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

// Instance Methods
userSchema.methods.verifyPassword = async function(password) {
  return await bcrypt.compare(password, this.passwordHash);
};

userSchema.methods.generateEmailVerificationToken = function() {
  const token = crypto.randomBytes(32).toString('hex');
  this.emailVerificationToken = token;
  this.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
  return token;
};

userSchema.methods.generatePasswordResetToken = function() {
  const token = crypto.randomBytes(32).toString('hex');
  this.passwordResetToken = token;
  this.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
  return token;
};

userSchema.methods.updateLastLogin = function(ipAddress, userAgent) {
  this.lastLoginAt = new Date();
  this.lastLoginIp = ipAddress;
  this.lastLoginUserAgent = userAgent;
};

userSchema.methods.addOAuthAccount = function(provider, providerId, providerEmail) {
  // Remove existing account for this provider
  this.oauthAccounts = this.oauthAccounts.filter(account => account.provider !== provider);
  
  // Add new account
  this.oauthAccounts.push({
    provider,
    providerId,
    providerEmail
  });
};

userSchema.methods.softDelete = function() {
  this.deletedAt = new Date();
  this.isActive = false;
};

userSchema.methods.restore = function() {
  this.deletedAt = null;
  this.isActive = true;
};

// Static Methods
userSchema.statics.findByEmail = function(email) {
  return this.findOne({ 
    email: email.toLowerCase(), 
    deletedAt: null 
  }).populate('organizationId', 'name');
};

userSchema.statics.findByEmailVerificationToken = function(token) {
  return this.findOne({
    emailVerificationToken: token,
    emailVerificationExpires: { $gt: new Date() },
    deletedAt: null
  });
};

userSchema.statics.findByPasswordResetToken = function(token) {
  return this.findOne({
    passwordResetToken: token,
    passwordResetExpires: { $gt: new Date() },
    deletedAt: null
  });
};

userSchema.statics.findByOAuth = function(provider, providerId) {
  return this.findOne({
    'oauthAccounts.provider': provider,
    'oauthAccounts.providerId': providerId,
    deletedAt: null
  }).populate('organizationId', 'name');
};

userSchema.statics.findByFirebaseUid = function(firebaseUid) {
  return this.findOne({ 
    firebaseUid, 
    deletedAt: null 
  }).populate('organizationId', 'name');
};

userSchema.statics.findByEmailOrFirebaseUid = function(email, firebaseUid) {
  return this.findOne({
    $or: [
      { email: email.toLowerCase() },
      { firebaseUid }
    ],
    deletedAt: null
  }).populate('organizationId', 'name');
};

userSchema.statics.createUser = async function(userData) {
  const {
    email,
    password,
    firstName,
    lastName,
    role = 'member',
    organizationId = null,
    phoneNumber = null
  } = userData;

  // Check if user already exists
  const existingUser = await this.findByEmail(email);
  if (existingUser) {
    throw new Error('User with this email already exists');
  }

  // Create user
  const user = new this({
    email: email.toLowerCase(),
    passwordHash: password, // Will be hashed by pre-save middleware
    firstName,
    lastName,
    role,
    organizationId,
    phoneNumber
  });

  // Generate email verification token
  user.generateEmailVerificationToken();

  await user.save();
  return user;
};

userSchema.statics.createOAuthUser = async function(oauthData) {
  const { provider, providerId, email, firstName, lastName, avatar } = oauthData;

  // Check if user exists with this email
  let user = await this.findByEmail(email);

  if (user) {
    // Link OAuth account to existing user
    user.addOAuthAccount(provider, providerId, email);
    await user.save();
  } else {
    // Create new user
    user = new this({
      email: email.toLowerCase(),
      passwordHash: crypto.randomBytes(32).toString('hex'), // Random password for OAuth users
      firstName,
      lastName,
      role: 'member',
      emailVerified: true // OAuth users are pre-verified
    });

    // Add OAuth account
    user.addOAuthAccount(provider, providerId, email);
    await user.save();
  }

  return user;
};

userSchema.statics.getUserPermissions = async function(userId) {
  const user = await this.findById(userId).populate('organizationId', 'name');
  if (!user) {
    return null;
  }

  // Define role-based permissions
  const rolePermissions = {
    admin: [
      { resource: 'users', actions: ['create', 'read', 'update', 'delete'] },
      { resource: 'organizations', actions: ['create', 'read', 'update', 'delete'] },
      { resource: 'documents', actions: ['create', 'read', 'update', 'delete'] },
      { resource: 'signatures', actions: ['create', 'read', 'update', 'delete'] },
      { resource: 'compliance', actions: ['create', 'read', 'update', 'delete'] },
      { resource: 'audit', actions: ['read'] },
      { resource: 'analytics', actions: ['read'] }
    ],
    manager: [
      { resource: 'users', actions: ['read', 'update'] },
      { resource: 'documents', actions: ['create', 'read', 'update', 'delete'] },
      { resource: 'signatures', actions: ['create', 'read', 'update'] },
      { resource: 'compliance', actions: ['create', 'read', 'update'] },
      { resource: 'analytics', actions: ['read'] }
    ],
    member: [
      { resource: 'documents', actions: ['create', 'read', 'update'] },
      { resource: 'signatures', actions: ['create', 'read'] },
      { resource: 'compliance', actions: ['create', 'read'] }
    ]
  };

  return {
    role: user.role,
    organizationId: user.organizationId?._id,
    organizationName: user.organizationId?.name,
    permissions: rolePermissions[user.role] || []
  };
};

// Virtual for full name
userSchema.virtual('fullName').get(function() {
  return `${this.firstName} ${this.lastName}`;
});

// Create and export model
const User = mongoose.model('User', userSchema);

module.exports = User;