#!/bin/bash

# STS1 Platform Deployment Script
# Automated deployment for development, staging, and production environments

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
ENVIRONMENT=${1:-development}
NAMESPACE="sts1-${ENVIRONMENT}"

# Functions
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

check_prerequisites() {
    log_info "Checking prerequisites..."
    
    # Check if kubectl is installed
    if ! command -v kubectl &> /dev/null; then
        log_error "kubectl is not installed. Please install kubectl first."
        exit 1
    fi
    
    # Check if docker is installed
    if ! command -v docker &> /dev/null; then
        log_error "Docker is not installed. Please install Docker first."
        exit 1
    fi
    
    # Check if helm is installed (optional)
    if ! command -v helm &> /dev/null; then
        log_warning "Helm is not installed. Some features may not be available."
    fi
    
    log_success "Prerequisites check completed"
}

setup_environment() {
    log_info "Setting up environment: $ENVIRONMENT"
    
    # Create namespace if it doesn't exist
    if ! kubectl get namespace "$NAMESPACE" &> /dev/null; then
        log_info "Creating namespace: $NAMESPACE"
        kubectl create namespace "$NAMESPACE"
    fi
    
    # Apply environment-specific configurations
    case $ENVIRONMENT in
        development)
            log_info "Configuring development environment"
            ;;
        staging)
            log_info "Configuring staging environment"
            ;;
        production)
            log_info "Configuring production environment"
            # Additional production-specific checks
            if [[ -z "${PRODUCTION_CONFIRM}" ]]; then
                read -p "Are you sure you want to deploy to production? (yes/no): " confirm
                if [[ $confirm != "yes" ]]; then
                    log_error "Production deployment cancelled"
                    exit 1
                fi
            fi
            ;;
        *)
            log_error "Invalid environment: $ENVIRONMENT"
            log_info "Valid environments: development, staging, production"
            exit 1
            ;;
    esac
}

build_images() {
    log_info "Building Docker images..."
    
    # Build backend image
    log_info "Building backend image"
    cd "$PROJECT_ROOT/backend"
    docker build -t "sts1/backend:${ENVIRONMENT}" .
    
    # Build frontend image
    log_info "Building frontend image"
    cd "$PROJECT_ROOT/frontend"
    docker build -t "sts1/frontend:${ENVIRONMENT}" .
    
    cd "$PROJECT_ROOT"
    log_success "Docker images built successfully"
}

deploy_database() {
    log_info "Deploying database components..."
    
    # Deploy PostgreSQL
    kubectl apply -f "$PROJECT_ROOT/k8s/base/postgres.yaml" -n "$NAMESPACE"
    
    # Deploy Redis
    kubectl apply -f "$PROJECT_ROOT/k8s/base/redis.yaml" -n "$NAMESPACE"
    
    # Wait for database to be ready
    log_info "Waiting for database to be ready..."
    kubectl wait --for=condition=ready pod -l app=postgres -n "$NAMESPACE" --timeout=300s
    kubectl wait --for=condition=ready pod -l app=redis -n "$NAMESPACE" --timeout=300s
    
    log_success "Database components deployed successfully"
}

deploy_application() {
    log_info "Deploying application components..."
    
    # Apply ConfigMaps and Secrets
    kubectl apply -f "$PROJECT_ROOT/k8s/base/configmap.yaml" -n "$NAMESPACE"
    kubectl apply -f "$PROJECT_ROOT/k8s/base/secret.yaml" -n "$NAMESPACE"
    
    # Deploy backend
    kubectl apply -f "$PROJECT_ROOT/k8s/base/backend.yaml" -n "$NAMESPACE"
    
    # Deploy frontend
    kubectl apply -f "$PROJECT_ROOT/k8s/base/frontend.yaml" -n "$NAMESPACE"
    
    # Wait for deployments to be ready
    log_info "Waiting for application to be ready..."
    kubectl wait --for=condition=available deployment/sts1-backend -n "$NAMESPACE" --timeout=300s
    kubectl wait --for=condition=available deployment/sts1-frontend -n "$NAMESPACE" --timeout=300s
    
    log_success "Application components deployed successfully"
}

deploy_ingress() {
    log_info "Deploying ingress..."
    
    # Apply ingress configuration
    kubectl apply -f "$PROJECT_ROOT/k8s/base/ingress.yaml" -n "$NAMESPACE"
    
    log_success "Ingress deployed successfully"
}

run_health_checks() {
    log_info "Running health checks..."
    
    # Get service endpoints
    BACKEND_SERVICE=$(kubectl get service sts1-backend -n "$NAMESPACE" -o jsonpath='{.spec.clusterIP}')
    FRONTEND_SERVICE=$(kubectl get service sts1-frontend -n "$NAMESPACE" -o jsonpath='{.spec.clusterIP}')
    
    # Check backend health
    if kubectl run health-check-backend --rm -i --restart=Never --image=curlimages/curl -- curl -f "http://$BACKEND_SERVICE:3000/api/health" &> /dev/null; then
        log_success "Backend health check passed"
    else
        log_error "Backend health check failed"
        exit 1
    fi
    
    # Check frontend health
    if kubectl run health-check-frontend --rm -i --restart=Never --image=curlimages/curl -- curl -f "http://$FRONTEND_SERVICE:8080/health" &> /dev/null; then
        log_success "Frontend health check passed"
    else
        log_error "Frontend health check failed"
        exit 1
    fi
    
    log_success "All health checks passed"
}

show_deployment_info() {
    log_info "Deployment Information:"
    echo "=========================="
    echo "Environment: $ENVIRONMENT"
    echo "Namespace: $NAMESPACE"
    echo ""
    
    log_info "Services:"
    kubectl get services -n "$NAMESPACE"
    echo ""
    
    log_info "Pods:"
    kubectl get pods -n "$NAMESPACE"
    echo ""
    
    log_info "Ingress:"
    kubectl get ingress -n "$NAMESPACE"
    echo ""
    
    if [[ $ENVIRONMENT == "development" ]]; then
        log_info "Port forwarding commands for local access:"
        echo "Backend API: kubectl port-forward service/sts1-backend 3000:3000 -n $NAMESPACE"
        echo "Frontend: kubectl port-forward service/sts1-frontend 8080:8080 -n $NAMESPACE"
    fi
}

cleanup() {
    if [[ "${2:-}" == "--cleanup" ]]; then
        log_warning "Cleaning up deployment..."
        kubectl delete namespace "$NAMESPACE" --ignore-not-found=true
        log_success "Cleanup completed"
        exit 0
    fi
}

main() {
    log_info "Starting STS1 Platform deployment"
    log_info "Environment: $ENVIRONMENT"
    
    # Handle cleanup option
    cleanup "$@"
    
    # Run deployment steps
    check_prerequisites
    setup_environment
    build_images
    deploy_database
    deploy_application
    deploy_ingress
    run_health_checks
    show_deployment_info
    
    log_success "STS1 Platform deployed successfully!"
    log_info "Access the application at the ingress endpoints shown above"
}

# Show usage if no arguments provided
if [[ $# -eq 0 ]]; then
    echo "Usage: $0 <environment> [options]"
    echo ""
    echo "Environments:"
    echo "  development  - Deploy to development environment"
    echo "  staging      - Deploy to staging environment"
    echo "  production   - Deploy to production environment"
    echo ""
    echo "Options:"
    echo "  --cleanup    - Remove the deployment"
    echo ""
    echo "Examples:"
    echo "  $0 development"
    echo "  $0 production"
    echo "  $0 development --cleanup"
    exit 1
fi

# Run main function
main "$@"