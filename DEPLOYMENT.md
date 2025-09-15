# STS1 Platform Deployment Guide

This guide provides comprehensive instructions for deploying the STS1 Digital Signature Platform with Indian compliance integrations.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Environment Setup](#environment-setup)
3. [Configuration](#configuration)
4. [Deployment Methods](#deployment-methods)
5. [Monitoring and Logging](#monitoring-and-logging)
6. [Security Considerations](#security-considerations)
7. [Troubleshooting](#troubleshooting)
8. [Maintenance](#maintenance)

## Prerequisites

### System Requirements

- **Kubernetes Cluster**: v1.24+ with at least 3 nodes
- **Docker**: v20.10+ for container runtime
- **kubectl**: v1.24+ for cluster management
- **Helm**: v3.8+ (optional, for package management)
- **Node.js**: v18+ for local development
- **PostgreSQL**: v15+ for database
- **Redis**: v7+ for caching and job queues

### Resource Requirements

#### Minimum (Development)
- **CPU**: 4 cores
- **Memory**: 8GB RAM
- **Storage**: 50GB SSD
- **Network**: 100 Mbps

#### Recommended (Production)
- **CPU**: 16 cores
- **Memory**: 32GB RAM
- **Storage**: 500GB SSD with backup
- **Network**: 1 Gbps with redundancy

### External Services

1. **AWS S3** (or compatible object storage)
2. **Email Service** (SMTP or AWS SES)
3. **Indian Compliance APIs**:
   - eMudhra API for Aadhaar eSign
   - SignDesk API for eStamping
   - eMudhra eKYC API
4. **Monitoring** (optional):
   - Sentry for error tracking
   - Prometheus for metrics
   - Grafana for dashboards

## Environment Setup

### 1. Clone Repository

```bash
git clone https://github.com/your-org/sts1.git
cd sts1
```

### 2. Environment Configuration

Create environment-specific configuration files:

```bash
# Development
cp .env.example .env.development

# Staging
cp .env.example .env.staging

# Production
cp .env.example .env.production
```

### 3. Kubernetes Cluster Setup

#### Using KIND (Local Development)

```bash
# Install KIND
curl -Lo ./kind https://kind.sigs.k8s.io/dl/v0.22.0/kind-linux-amd64
chmod +x ./kind
sudo mv ./kind /usr/local/bin/

# Create cluster
kind create cluster --config=k8s/kind-config.yaml
```

#### Using Cloud Providers

**AWS EKS:**
```bash
eksctl create cluster --name sts1-cluster --region ap-south-1 --nodes 3
```

**Google GKE:**
```bash
gcloud container clusters create sts1-cluster --zone asia-south1-a --num-nodes 3
```

**Azure AKS:**
```bash
az aks create --resource-group sts1-rg --name sts1-cluster --node-count 3
```

## Configuration

### 1. Secrets Management

#### Development (Kubernetes Secrets)

```bash
# Create secrets from files
kubectl create secret generic sts1-secrets \
  --from-env-file=.env.development \
  --namespace=sts1
```

#### Production (External Secret Management)

**AWS Secrets Manager:**
```bash
# Store secrets in AWS Secrets Manager
aws secretsmanager create-secret \
  --name sts1/production/database \
  --secret-string '{"username":"sts1_user","password":"secure_password"}'
```

**HashiCorp Vault:**
```bash
# Store secrets in Vault
vault kv put secret/sts1/production/database \
  username=sts1_user \
  password=secure_password
```

### 2. Database Configuration

#### PostgreSQL Setup

```sql
-- Create database and user
CREATE DATABASE sts1_db;
CREATE USER sts1_user WITH ENCRYPTED PASSWORD 'secure_password';
GRANT ALL PRIVILEGES ON DATABASE sts1_db TO sts1_user;

-- Enable required extensions
\c sts1_db;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
```

#### Redis Configuration

```bash
# Redis with authentication
redis-server --requirepass secure_redis_password --appendonly yes
```

### 3. SSL/TLS Certificates

#### Let's Encrypt (Automatic)

```yaml
# cert-manager installation
kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.13.0/cert-manager.yaml

# ClusterIssuer for Let's Encrypt
kubectl apply -f k8s/base/ingress.yaml
```

#### Custom Certificates

```bash
# Create TLS secret with custom certificates
kubectl create secret tls sts1-tls-secret \
  --cert=path/to/tls.crt \
  --key=path/to/tls.key \
  --namespace=sts1
```

## Deployment Methods

### Method 1: Automated Script (Recommended)

```bash
# Development deployment
./scripts/deploy.sh development

# Staging deployment
./scripts/deploy.sh staging

# Production deployment
PRODUCTION_CONFIRM=yes ./scripts/deploy.sh production
```

### Method 2: Manual Kubernetes Deployment

```bash
# 1. Create namespace
kubectl create namespace sts1

# 2. Apply configurations
kubectl apply -f k8s/base/configmap.yaml -n sts1
kubectl apply -f k8s/base/secret.yaml -n sts1

# 3. Deploy database
kubectl apply -f k8s/base/postgres.yaml -n sts1
kubectl apply -f k8s/base/redis.yaml -n sts1

# 4. Wait for database
kubectl wait --for=condition=ready pod -l app=postgres -n sts1 --timeout=300s

# 5. Deploy application
kubectl apply -f k8s/base/backend.yaml -n sts1
kubectl apply -f k8s/base/frontend.yaml -n sts1

# 6. Deploy ingress
kubectl apply -f k8s/base/ingress.yaml -n sts1
```

### Method 3: Docker Compose (Development Only)

```bash
# Start all services
docker-compose up -d

# View logs
docker-compose logs -f

# Stop services
docker-compose down
```

### Method 4: Helm Chart (Advanced)

```bash
# Install Helm chart
helm install sts1 ./helm/sts1 \
  --namespace sts1 \
  --create-namespace \
  --values values-production.yaml
```

## CI/CD Pipeline

### GitHub Actions Setup

1. **Repository Secrets**: Configure the following secrets in GitHub:
   ```
   KUBE_CONFIG_DEV      # Base64 encoded kubeconfig for development
   KUBE_CONFIG_STAGING  # Base64 encoded kubeconfig for staging
   KUBE_CONFIG_PROD     # Base64 encoded kubeconfig for production
   SNYK_TOKEN          # Snyk security scanning token
   SLACK_WEBHOOK       # Slack notification webhook
   ```

2. **Workflow Triggers**:
   - Push to `develop` → Deploy to development
   - Push to `main` → Deploy to staging
   - Release creation → Deploy to production

3. **Pipeline Stages**:
   - Code quality checks (ESLint, Prettier, TypeScript)
   - Security audits (npm audit, Snyk, Trivy)
   - Unit and integration tests
   - Docker image building and pushing
   - Kubernetes deployment
   - Health checks and notifications

## Monitoring and Logging

### 1. Prometheus Metrics

```bash
# Deploy Prometheus
kubectl apply -f monitoring/prometheus.yml

# Access Prometheus UI
kubectl port-forward service/prometheus 9090:9090
```

### 2. Grafana Dashboards

```bash
# Deploy Grafana
helm repo add grafana https://grafana.github.io/helm-charts
helm install grafana grafana/grafana --namespace monitoring

# Get admin password
kubectl get secret --namespace monitoring grafana -o jsonpath="{.data.admin-password}" | base64 --decode
```

### 3. Centralized Logging

```bash
# Deploy ELK Stack
kubectl apply -f monitoring/elasticsearch.yaml
kubectl apply -f monitoring/logstash.yaml
kubectl apply -f monitoring/kibana.yaml
```

### 4. Application Monitoring

```bash
# Sentry for error tracking
# Configure SENTRY_DSN in environment variables

# Health check endpoints
curl https://api.yourdomain.com/api/health
curl https://api.yourdomain.com/api/health/ready
```

## Security Considerations

### 1. Network Security

- **Ingress Controller**: NGINX with rate limiting and DDoS protection
- **Network Policies**: Restrict pod-to-pod communication
- **TLS Termination**: All traffic encrypted with TLS 1.2+
- **Firewall Rules**: Restrict access to management ports

### 2. Container Security

- **Non-root Users**: All containers run as non-root
- **Read-only Filesystems**: Where possible
- **Security Contexts**: Proper security contexts applied
- **Image Scanning**: Trivy and Snyk for vulnerability scanning

### 3. Data Security

- **Encryption at Rest**: AES-256 for database and file storage
- **Encryption in Transit**: TLS 1.2+ for all communications
- **Key Management**: External key management systems
- **Backup Encryption**: All backups encrypted

### 4. Access Control

- **RBAC**: Kubernetes Role-Based Access Control
- **Service Accounts**: Dedicated service accounts with minimal permissions
- **API Authentication**: JWT with short expiration times
- **Audit Logging**: Comprehensive audit trails

## Troubleshooting

### Common Issues

#### 1. Pod Startup Failures

```bash
# Check pod status
kubectl get pods -n sts1

# View pod logs
kubectl logs <pod-name> -n sts1

# Describe pod for events
kubectl describe pod <pod-name> -n sts1
```

#### 2. Database Connection Issues

```bash
# Test database connectivity
kubectl run postgres-test --rm -i --restart=Never --image=postgres:15 -- \
  psql -h postgres -U sts1_user -d sts1_db -c "SELECT 1"

# Check database logs
kubectl logs -l app=postgres -n sts1
```

#### 3. SSL Certificate Issues

```bash
# Check certificate status
kubectl describe certificate sts1-tls-secret -n sts1

# Check cert-manager logs
kubectl logs -n cert-manager deployment/cert-manager
```

#### 4. Performance Issues

```bash
# Check resource usage
kubectl top pods -n sts1
kubectl top nodes

# Check HPA status
kubectl get hpa -n sts1
```

### Debug Commands

```bash
# Port forward for local debugging
kubectl port-forward service/sts1-backend 3000:3000 -n sts1
kubectl port-forward service/sts1-frontend 8080:8080 -n sts1

# Execute commands in pods
kubectl exec -it <pod-name> -n sts1 -- /bin/bash

# View all resources
kubectl get all -n sts1

# Check ingress
kubectl get ingress -n sts1
kubectl describe ingress sts1-ingress -n sts1
```

## Maintenance

### 1. Regular Updates

```bash
# Update Docker images
docker pull postgres:15-alpine
docker pull redis:7-alpine

# Update Kubernetes manifests
kubectl apply -f k8s/base/ -n sts1

# Rolling updates
kubectl rollout restart deployment/sts1-backend -n sts1
kubectl rollout restart deployment/sts1-frontend -n sts1
```

### 2. Backup Procedures

```bash
# Database backup
kubectl exec -it postgres-0 -n sts1 -- pg_dump -U sts1_user sts1_db > backup.sql

# Persistent volume backup
kubectl get pv
# Use cloud provider backup tools
```

### 3. Scaling

```bash
# Manual scaling
kubectl scale deployment sts1-backend --replicas=5 -n sts1

# Update HPA
kubectl patch hpa sts1-backend-hpa -n sts1 -p '{"spec":{"maxReplicas":20}}'
```

### 4. Health Monitoring

```bash
# Automated health checks
curl -f https://api.yourdomain.com/api/health || alert_team

# Resource monitoring
kubectl get events --sort-by=.metadata.creationTimestamp -n sts1
```

## Production Checklist

Before deploying to production, ensure:

- [ ] All secrets are properly configured
- [ ] SSL certificates are valid and auto-renewing
- [ ] Database backups are automated and tested
- [ ] Monitoring and alerting are configured
- [ ] Security scanning is passing
- [ ] Load testing has been performed
- [ ] Disaster recovery plan is in place
- [ ] Team has access to monitoring dashboards
- [ ] Documentation is up to date
- [ ] Rollback procedures are tested

## Support

For deployment issues:

1. Check the troubleshooting section above
2. Review application logs and metrics
3. Consult the team documentation
4. Contact the development team

## License

This deployment guide is part of the STS1 Platform project. See LICENSE file for details.