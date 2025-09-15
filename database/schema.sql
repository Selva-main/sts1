-- Secure Digital Signature Platform Database Schema
-- PostgreSQL 14+ with advanced features for compliance and security

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Create custom types
CREATE TYPE user_role AS ENUM ('admin', 'manager', 'member');
CREATE TYPE user_status AS ENUM ('active', 'inactive', 'suspended', 'pending_verification');
CREATE TYPE document_status AS ENUM ('draft', 'pending', 'in_progress', 'completed', 'cancelled', 'expired');
CREATE TYPE signature_type AS ENUM ('drawn', 'typed', 'image', 'pki_certificate', 'aadhaar_esign', 'emudhra_ekyc');
CREATE TYPE signature_status AS ENUM ('pending', 'signed', 'declined', 'expired');
CREATE TYPE field_type AS ENUM ('signature', 'initial', 'date', 'text', 'checkbox', 'radio', 'dropdown');
CREATE TYPE workflow_type AS ENUM ('sequential', 'parallel');
CREATE TYPE notification_type AS ENUM ('email', 'sms', 'push');
CREATE TYPE audit_action AS ENUM ('create', 'view', 'edit', 'sign', 'decline', 'cancel', 'download', 'share');
CREATE TYPE kyc_method AS ENUM ('bank_account', 'aadhaar_offline', 'passport', 'driving_license', 'voter_id');
CREATE TYPE estamp_state AS ENUM ('tamil_nadu', 'maharashtra', 'delhi', 'karnataka', 'gujarat', 'rajasthan', 'uttar_pradesh');

-- Organizations table
CREATE TABLE organizations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    domain VARCHAR(255) UNIQUE,
    logo_url TEXT,
    branding_config JSONB DEFAULT '{}',
    subscription_plan VARCHAR(50) DEFAULT 'basic',
    max_users INTEGER DEFAULT 10,
    max_documents_per_month INTEGER DEFAULT 100,
    white_label_enabled BOOLEAN DEFAULT FALSE,
    custom_domain VARCHAR(255),
    settings JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP WITH TIME ZONE
);

-- Users table with comprehensive authentication and profile data
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255),
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20),
    role user_role DEFAULT 'member',
    status user_status DEFAULT 'pending_verification',
    
    -- Authentication settings
    two_factor_enabled BOOLEAN DEFAULT FALSE,
    two_factor_secret VARCHAR(32),
    backup_codes TEXT[],
    last_login_at TIMESTAMP WITH TIME ZONE,
    login_attempts INTEGER DEFAULT 0,
    locked_until TIMESTAMP WITH TIME ZONE,
    
    -- Social login integration
    google_id VARCHAR(255),
    microsoft_id VARCHAR(255),
    
    -- Indian compliance flags
    aadhaar_verified BOOLEAN DEFAULT FALSE,
    aadhaar_masked VARCHAR(12), -- Only store masked Aadhaar (XXXX-XXXX-1234)
    emudhra_verified BOOLEAN DEFAULT FALSE,
    emudhra_certificate_id VARCHAR(255),
    emudhra_kyc_method kyc_method,
    emudhra_kyc_expires_at TIMESTAMP WITH TIME ZONE,
    
    -- Profile and preferences
    profile_picture_url TEXT,
    timezone VARCHAR(50) DEFAULT 'Asia/Kolkata',
    language VARCHAR(10) DEFAULT 'en',
    notification_preferences JSONB DEFAULT '{"email": true, "sms": false, "push": true}',
    
    -- Metadata
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP WITH TIME ZONE
);

-- User permissions table for granular access control
CREATE TABLE user_permissions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    permission VARCHAR(100) NOT NULL,
    resource_type VARCHAR(50),
    resource_id UUID,
    granted_by UUID REFERENCES users(id),
    granted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP WITH TIME ZONE,
    UNIQUE(user_id, permission, resource_type, resource_id)
);

-- Document templates for reusability
CREATE TABLE templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(100),
    template_data JSONB NOT NULL, -- Stores field positions and configurations
    is_public BOOLEAN DEFAULT FALSE,
    usage_count INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Main documents table
CREATE TABLE documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    owner_id UUID REFERENCES users(id) NOT NULL,
    template_id UUID REFERENCES templates(id),
    
    -- Document metadata
    title VARCHAR(255) NOT NULL,
    description TEXT,
    file_name VARCHAR(255) NOT NULL,
    file_url TEXT NOT NULL,
    file_size BIGINT NOT NULL,
    file_hash VARCHAR(64) NOT NULL, -- SHA-256 hash for integrity
    mime_type VARCHAR(100) NOT NULL,
    page_count INTEGER,
    
    -- Workflow configuration
    workflow_type workflow_type DEFAULT 'sequential',
    signing_order INTEGER[],
    deadline TIMESTAMP WITH TIME ZONE,
    reminder_frequency INTEGER DEFAULT 24, -- hours
    
    -- Status and tracking
    status document_status DEFAULT 'draft',
    current_signer_index INTEGER DEFAULT 0,
    completion_percentage DECIMAL(5,2) DEFAULT 0.00,
    
    -- eStamping integration
    requires_estamp BOOLEAN DEFAULT FALSE,
    estamp_state estamp_state,
    estamp_document_type VARCHAR(100),
    estamp_value DECIMAL(10,2),
    estamp_duty_amount DECIMAL(10,2),
    estamp_certificate_id VARCHAR(255),
    estamp_payment_status VARCHAR(50),
    
    -- Security and compliance
    encryption_key_id VARCHAR(255),
    legal_validity_required BOOLEAN DEFAULT TRUE,
    compliance_level VARCHAR(50) DEFAULT 'standard',
    
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    sent_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    expires_at TIMESTAMP WITH TIME ZONE,
    deleted_at TIMESTAMP WITH TIME ZONE
);

-- Document signers - people who need to sign the document
CREATE TABLE document_signers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id), -- NULL for external signers
    
    -- Signer information
    email VARCHAR(255) NOT NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20),
    
    -- Signing configuration
    signing_order INTEGER NOT NULL,
    is_required BOOLEAN DEFAULT TRUE,
    can_delegate BOOLEAN DEFAULT FALSE,
    
    -- Status tracking
    status signature_status DEFAULT 'pending',
    signed_at TIMESTAMP WITH TIME ZONE,
    declined_at TIMESTAMP WITH TIME ZONE,
    decline_reason TEXT,
    
    -- Access control
    access_token VARCHAR(255) UNIQUE,
    access_expires_at TIMESTAMP WITH TIME ZONE,
    ip_restrictions TEXT[], -- Array of allowed IP addresses/ranges
    
    -- Notifications
    last_reminder_sent_at TIMESTAMP WITH TIME ZONE,
    reminder_count INTEGER DEFAULT 0,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Signature fields - interactive elements on documents
CREATE TABLE signature_fields (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    signer_id UUID REFERENCES document_signers(id) ON DELETE CASCADE,
    
    -- Field configuration
    field_type field_type NOT NULL,
    field_name VARCHAR(100) NOT NULL,
    is_required BOOLEAN DEFAULT TRUE,
    
    -- Position and dimensions (in PDF coordinates)
    page_number INTEGER NOT NULL,
    x_position DECIMAL(10,4) NOT NULL,
    y_position DECIMAL(10,4) NOT NULL,
    width DECIMAL(10,4) NOT NULL,
    height DECIMAL(10,4) NOT NULL,
    
    -- Field-specific settings
    field_settings JSONB DEFAULT '{}', -- Font, color, validation rules, etc.
    placeholder_text VARCHAR(255),
    validation_rules JSONB DEFAULT '{}',
    
    -- Signature data
    signature_type signature_type,
    signature_data TEXT, -- Base64 encoded signature image or certificate
    signature_metadata JSONB DEFAULT '{}',
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Aadhaar eSign specific data (compliance with privacy requirements)
CREATE TABLE aadhaar_signatures (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    signature_field_id UUID REFERENCES signature_fields(id) ON DELETE CASCADE,
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    signer_id UUID REFERENCES document_signers(id) ON DELETE CASCADE,
    
    -- Aadhaar eSign process data (no actual Aadhaar number stored)
    masked_aadhaar VARCHAR(12), -- XXXX-XXXX-1234 format
    transaction_id VARCHAR(255) NOT NULL,
    challenge_response VARCHAR(255),
    otp_verified_at TIMESTAMP WITH TIME ZONE,
    
    -- eMudhra API integration
    emudhra_transaction_id VARCHAR(255),
    emudhra_certificate_id VARCHAR(255),
    certificate_data TEXT, -- Base64 encoded certificate
    
    -- Legal compliance
    consent_given BOOLEAN DEFAULT FALSE,
    consent_timestamp TIMESTAMP WITH TIME ZONE,
    ip_address INET,
    user_agent TEXT,
    
    -- Signature verification
    signature_hash VARCHAR(64), -- SHA-256 of signed document
    timestamp_token TEXT, -- RFC 3161 timestamp
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- eStamping records for legal document stamping
CREATE TABLE estamp_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    
    -- eStamp details
    state estamp_state NOT NULL,
    document_type VARCHAR(100) NOT NULL,
    stamp_duty_amount DECIMAL(10,2) NOT NULL,
    
    -- SignDesk integration
    signdesk_transaction_id VARCHAR(255),
    signdesk_certificate_id VARCHAR(255),
    payment_reference VARCHAR(255),
    payment_status VARCHAR(50) DEFAULT 'pending',
    payment_gateway_response JSONB,
    
    -- eStamp certificate
    certificate_number VARCHAR(255),
    certificate_url TEXT,
    certificate_hash VARCHAR(64),
    
    -- Timestamps
    initiated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    paid_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    expires_at TIMESTAMP WITH TIME ZONE
);

-- eMudhra eKYC signatures for cloud-based signing
CREATE TABLE emudhra_signatures (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    signature_field_id UUID REFERENCES signature_fields(id) ON DELETE CASCADE,
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    signer_id UUID REFERENCES document_signers(id) ON DELETE CASCADE,
    
    -- eKYC verification details
    kyc_method kyc_method NOT NULL,
    kyc_reference_id VARCHAR(255),
    kyc_verified_at TIMESTAMP WITH TIME ZONE,
    kyc_expires_at TIMESTAMP WITH TIME ZONE,
    
    -- eMudhra certificate details
    certificate_id VARCHAR(255) NOT NULL,
    certificate_serial_number VARCHAR(255),
    certificate_data TEXT, -- Base64 encoded certificate
    certificate_issued_at TIMESTAMP WITH TIME ZONE,
    certificate_expires_at TIMESTAMP WITH TIME ZONE,
    
    -- Biometric verification (if applicable)
    biometric_verified BOOLEAN DEFAULT FALSE,
    face_match_score DECIMAL(5,2),
    liveness_check_passed BOOLEAN DEFAULT FALSE,
    
    -- Signature data
    signature_hash VARCHAR(64),
    signature_algorithm VARCHAR(50) DEFAULT 'SHA256withRSA',
    timestamp_token TEXT,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Comprehensive audit trail for all system activities
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    
    -- Actor information
    user_id UUID REFERENCES users(id),
    organization_id UUID REFERENCES organizations(id),
    session_id VARCHAR(255),
    
    -- Action details
    action audit_action NOT NULL,
    resource_type VARCHAR(50) NOT NULL,
    resource_id UUID,
    
    -- Context and metadata
    ip_address INET,
    user_agent TEXT,
    request_id VARCHAR(255),
    api_endpoint VARCHAR(255),
    http_method VARCHAR(10),
    
    -- Detailed information
    description TEXT,
    old_values JSONB,
    new_values JSONB,
    metadata JSONB DEFAULT '{}',
    
    -- Security and compliance
    risk_score INTEGER DEFAULT 0,
    compliance_flags TEXT[],
    
    -- Immutable timestamp (cannot be modified)
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    
    -- Cryptographic signature for tamper evidence
    log_signature VARCHAR(255) -- HMAC signature of log entry
);

-- Notifications queue for email, SMS, and push notifications
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    
    -- Recipient information
    user_id UUID REFERENCES users(id),
    email VARCHAR(255),
    phone VARCHAR(20),
    
    -- Notification details
    type notification_type NOT NULL,
    subject VARCHAR(255),
    message TEXT NOT NULL,
    template_name VARCHAR(100),
    template_data JSONB DEFAULT '{}',
    
    -- Related resources
    document_id UUID REFERENCES documents(id),
    organization_id UUID REFERENCES organizations(id),
    
    -- Delivery tracking
    status VARCHAR(50) DEFAULT 'pending',
    sent_at TIMESTAMP WITH TIME ZONE,
    delivered_at TIMESTAMP WITH TIME ZONE,
    opened_at TIMESTAMP WITH TIME ZONE,
    clicked_at TIMESTAMP WITH TIME ZONE,
    
    -- Retry logic
    retry_count INTEGER DEFAULT 0,
    max_retries INTEGER DEFAULT 3,
    next_retry_at TIMESTAMP WITH TIME ZONE,
    
    -- External service integration
    external_id VARCHAR(255), -- SendGrid/Twilio message ID
    external_response JSONB,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- API keys and integrations
CREATE TABLE api_keys (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id),
    
    -- Key details
    name VARCHAR(255) NOT NULL,
    key_hash VARCHAR(255) NOT NULL UNIQUE, -- Hashed API key
    key_prefix VARCHAR(20) NOT NULL, -- First few characters for identification
    
    -- Permissions and restrictions
    permissions TEXT[] DEFAULT '{}',
    ip_whitelist TEXT[],
    rate_limit_per_hour INTEGER DEFAULT 1000,
    
    -- Usage tracking
    last_used_at TIMESTAMP WITH TIME ZONE,
    usage_count BIGINT DEFAULT 0,
    
    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    expires_at TIMESTAMP WITH TIME ZONE,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Webhook endpoints for real-time notifications
CREATE TABLE webhooks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id),
    
    -- Webhook configuration
    name VARCHAR(255) NOT NULL,
    url TEXT NOT NULL,
    secret VARCHAR(255), -- For HMAC signature verification
    
    -- Event subscriptions
    events TEXT[] NOT NULL, -- Array of event types to subscribe to
    is_active BOOLEAN DEFAULT TRUE,
    
    -- Retry configuration
    max_retries INTEGER DEFAULT 3,
    retry_delay_seconds INTEGER DEFAULT 60,
    timeout_seconds INTEGER DEFAULT 30,
    
    -- Statistics
    total_deliveries BIGINT DEFAULT 0,
    successful_deliveries BIGINT DEFAULT 0,
    failed_deliveries BIGINT DEFAULT 0,
    last_delivery_at TIMESTAMP WITH TIME ZONE,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Webhook delivery attempts log
CREATE TABLE webhook_deliveries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    webhook_id UUID REFERENCES webhooks(id) ON DELETE CASCADE,
    
    -- Event details
    event_type VARCHAR(100) NOT NULL,
    event_data JSONB NOT NULL,
    
    -- Delivery attempt
    attempt_number INTEGER NOT NULL,
    http_status_code INTEGER,
    response_body TEXT,
    response_headers JSONB,
    
    -- Timing
    delivered_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    duration_ms INTEGER,
    
    -- Status
    success BOOLEAN DEFAULT FALSE,
    error_message TEXT
);

-- Create indexes for performance optimization
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_organization_id ON users(organization_id);
CREATE INDEX idx_users_aadhaar_verified ON users(aadhaar_verified);
CREATE INDEX idx_users_emudhra_verified ON users(emudhra_verified);

CREATE INDEX idx_documents_owner_id ON documents(owner_id);
CREATE INDEX idx_documents_organization_id ON documents(organization_id);
CREATE INDEX idx_documents_status ON documents(status);
CREATE INDEX idx_documents_created_at ON documents(created_at);
CREATE INDEX idx_documents_file_hash ON documents(file_hash);

CREATE INDEX idx_document_signers_document_id ON document_signers(document_id);
CREATE INDEX idx_document_signers_email ON document_signers(email);
CREATE INDEX idx_document_signers_status ON document_signers(status);
CREATE INDEX idx_document_signers_access_token ON document_signers(access_token);

CREATE INDEX idx_signature_fields_document_id ON signature_fields(document_id);
CREATE INDEX idx_signature_fields_signer_id ON signature_fields(signer_id);

CREATE INDEX idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_resource_type_id ON audit_logs(resource_type, resource_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at);
CREATE INDEX idx_audit_logs_action ON audit_logs(action);

CREATE INDEX idx_notifications_user_id ON notifications(user_id);
CREATE INDEX idx_notifications_status ON notifications(status);
CREATE INDEX idx_notifications_created_at ON notifications(created_at);

-- Full-text search indexes
CREATE INDEX idx_documents_title_search ON documents USING gin(to_tsvector('english', title));
CREATE INDEX idx_documents_description_search ON documents USING gin(to_tsvector('english', description));

-- Partial indexes for active records
CREATE INDEX idx_active_users ON users(id) WHERE deleted_at IS NULL;
CREATE INDEX idx_active_documents ON documents(id) WHERE deleted_at IS NULL;

-- Create triggers for updated_at timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_organizations_updated_at BEFORE UPDATE ON organizations FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_documents_updated_at BEFORE UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_document_signers_updated_at BEFORE UPDATE ON document_signers FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_signature_fields_updated_at BEFORE UPDATE ON signature_fields FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Create function for audit log signature generation
CREATE OR REPLACE FUNCTION generate_audit_signature(log_data JSONB, secret_key TEXT)
RETURNS TEXT AS $$
BEGIN
    RETURN encode(hmac(log_data::text, secret_key, 'sha256'), 'hex');
END;
$$ LANGUAGE plpgsql;

-- Row Level Security (RLS) policies
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_signers ENABLE ROW LEVEL SECURITY;

-- Example RLS policy for documents (users can only see documents in their organization)
CREATE POLICY documents_organization_policy ON documents
    FOR ALL TO authenticated_users
    USING (organization_id IN (
        SELECT organization_id FROM users WHERE id = current_user_id()
    ));

-- Create roles for different access levels
CREATE ROLE app_admin;
CREATE ROLE app_user;
CREATE ROLE app_readonly;

-- Grant appropriate permissions
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO app_admin;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_readonly;

-- Grant sequence permissions
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_admin;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;

-- Comments for documentation
COMMENT ON TABLE users IS 'User accounts with authentication and Indian compliance verification';
COMMENT ON TABLE documents IS 'Main documents table with eStamping and workflow configuration';
COMMENT ON TABLE aadhaar_signatures IS 'Aadhaar eSign data with privacy compliance (no actual Aadhaar numbers)';
COMMENT ON TABLE estamp_records IS 'eStamping integration for legal document stamping';
COMMENT ON TABLE emudhra_signatures IS 'eMudhra eKYC cloud-based digital signatures';
COMMENT ON TABLE audit_logs IS 'Immutable audit trail with cryptographic signatures for tamper evidence';

-- Create views for common queries
CREATE VIEW active_documents AS
SELECT d.*, u.first_name || ' ' || u.last_name as owner_name, o.name as organization_name
FROM documents d
JOIN users u ON d.owner_id = u.id
JOIN organizations o ON d.organization_id = o.id
WHERE d.deleted_at IS NULL;

CREATE VIEW pending_signatures AS
SELECT ds.*, d.title as document_title, d.deadline
FROM document_signers ds
JOIN documents d ON ds.document_id = d.id
WHERE ds.status = 'pending' AND d.status IN ('pending', 'in_progress')
AND (d.expires_at IS NULL OR d.expires_at > CURRENT_TIMESTAMP);

-- Insert default data
INSERT INTO organizations (id, name, domain, subscription_plan) VALUES
('00000000-0000-0000-0000-000000000001', 'System Organization', 'system.local', 'enterprise');

INSERT INTO users (id, organization_id, email, password_hash, first_name, last_name, role, status) VALUES
('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin@system.local', 
 crypt('admin123', gen_salt('bf')), 'System', 'Administrator', 'admin', 'active');

-- Create materialized view for analytics
CREATE MATERIALIZED VIEW document_analytics AS
SELECT 
    DATE_TRUNC('day', created_at) as date,
    organization_id,
    status,
    COUNT(*) as document_count,
    AVG(EXTRACT(EPOCH FROM (completed_at - created_at))/3600) as avg_completion_hours
FROM documents
WHERE deleted_at IS NULL
GROUP BY DATE_TRUNC('day', created_at), organization_id, status;

CREATE UNIQUE INDEX idx_document_analytics_unique ON document_analytics(date, organization_id, status);

-- Refresh materialized view daily
CREATE OR REPLACE FUNCTION refresh_analytics()
RETURNS void AS $$
BEGIN
    REFRESH MATERIALIZED VIEW CONCURRENTLY document_analytics;
END;
$$ LANGUAGE plpgsql;