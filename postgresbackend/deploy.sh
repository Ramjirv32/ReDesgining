#!/bin/bash
# ============================================
# Ticpin Backend — AWS ECS Deploy Script
# Auto-increments Docker Hub tag version
# Usage: ./deploy.sh
# ============================================

set -e

DOCKER_HUB_USER="kprcloud0"
IMAGE_NAME="ticpin-backend"
AWS_REGION="ap-south-1"
AWS_PROFILE="default"
ECS_CLUSTER="ticpin-backend"
ECS_SERVICE="ticpin-backend-service"
TASK_FAMILY="ticpin-backend"

echo ""
echo "============================================"
echo "  Ticpin Backend — AWS ECS Deployer"
echo "============================================"

# STEP 1: Get current tag from running ECS task and auto-increment
echo ""
echo "🔍 Step 1: Detecting current deployed version..."

CURRENT_IMAGE=$(aws ecs describe-task-definition \
  --profile "${AWS_PROFILE}" \
  --region "${AWS_REGION}" \
  --task-definition "${TASK_FAMILY}" \
  --query 'taskDefinition.containerDefinitions[0].image' \
  --output text)

echo "   Current image: ${CURRENT_IMAGE}"

# Extract numeric tag (e.g., kprcloud0/ticpin-backend:40 → 40)
CURRENT_TAG=$(echo "${CURRENT_IMAGE}" | grep -oP ':\K[0-9]+$')

if [ -z "${CURRENT_TAG}" ]; then
  echo "   Could not detect numeric tag, defaulting to 1"
  CURRENT_TAG=0
fi

NEW_TAG=$((CURRENT_TAG + 1))
FULL_IMAGE="${DOCKER_HUB_USER}/${IMAGE_NAME}:${NEW_TAG}"

echo "   Current tag: ${CURRENT_TAG}"
echo "   ✅ New tag will be: ${NEW_TAG}"

# STEP 2: Build Docker image
echo ""
echo "📦 Step 2: Building Docker image → ${FULL_IMAGE}..."
docker build -t "${FULL_IMAGE}" .
echo "✅ Build done!"

# STEP 3: Push to Docker Hub
echo ""
echo "📤 Step 3: Pushing to Docker Hub..."
docker push "${FULL_IMAGE}"
echo "✅ Push done!"

# STEP 4: Register new ECS Task Definition with updated image
echo ""
echo "📝 Step 4: Registering new ECS Task Definition..."

CURRENT_TASK_DEF=$(aws ecs describe-task-definition \
  --profile "${AWS_PROFILE}" \
  --region "${AWS_REGION}" \
  --task-definition "${TASK_FAMILY}" \
  --query 'taskDefinition' \
  --output json)

NEW_TASK_DEF=$(echo "${CURRENT_TASK_DEF}" | \
  python3 -c "
import json, sys
td = json.load(sys.stdin)
for c in td['containerDefinitions']:
    if c['name'] == '${IMAGE_NAME}':
        c['image'] = '${FULL_IMAGE}'
for field in ['taskDefinitionArn','revision','status','requiresAttributes','compatibilities','registeredAt','registeredBy']:
    td.pop(field, None)
print(json.dumps(td))
")

NEW_REVISION=$(aws ecs register-task-definition \
  --profile "${AWS_PROFILE}" \
  --region "${AWS_REGION}" \
  --cli-input-json "${NEW_TASK_DEF}" \
  --query 'taskDefinition.revision' \
  --output text)

echo "✅ New Task Definition: ${TASK_FAMILY}:${NEW_REVISION}"

# STEP 5: Rolling deploy to ECS
echo ""
echo "🔄 Step 5: Deploying to ECS (zero-downtime rolling update)..."
aws ecs update-service \
  --profile "${AWS_PROFILE}" \
  --region "${AWS_REGION}" \
  --cluster "${ECS_CLUSTER}" \
  --service "${ECS_SERVICE}" \
  --task-definition "${TASK_FAMILY}:${NEW_REVISION}" \
  --force-new-deployment \
  --query 'service.{Status:status,Running:runningCount}' \
  --output json

# STEP 6: Wait for stable
echo ""
echo "⏳ Step 6: Waiting for deployment to be stable (~2 min)..."
aws ecs wait services-stable \
  --profile "${AWS_PROFILE}" \
  --region "${AWS_REGION}" \
  --cluster "${ECS_CLUSTER}" \
  --services "${ECS_SERVICE}"

# STEP 7: Health check
echo ""
echo "🏥 Step 7: Checking health..."
HEALTH=$(curl -sf http://ticpin-backend-alb-187284391.ap-south-1.elb.amazonaws.com/api/health || echo "FAILED")
echo "   Response: ${HEALTH}"

echo ""
echo "============================================"
if echo "${HEALTH}" | grep -q "ok"; then
  echo "✅ Deployment SUCCESSFUL!"
else
  echo "⚠️  Deployed but health check failed. Check CloudWatch logs."
fi
echo "🐳 Deployed Image : ${FULL_IMAGE}"
echo "📋 Task Definition: ${TASK_FAMILY}:${NEW_REVISION}"
echo "🌐 Backend URL    : http://ticpin-backend-alb-187284391.ap-south-1.elb.amazonaws.com"
echo "============================================"
