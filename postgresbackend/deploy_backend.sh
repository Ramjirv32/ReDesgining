#!/bin/bash
set -e

REGION="ap-south-1"
PROFILE="${PROFILE:-default}"
ACCOUNT_ID="706119322803"
ECR_REPO="${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com/ticpin-backend"
CLUSTER="ticpin-backend"
SERVICE="ticpin-backend-svc"

echo "🚀 Step 1: Logging in to AWS ECR..."
aws ecr get-login-password --region $REGION --profile $PROFILE | docker login --username AWS --password-stdin ${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com

echo "📦 Step 2: Building Docker image..."
docker build -t ${ECR_REPO}:latest .

echo "📤 Step 3: Pushing Docker image to ECR..."
docker push ${ECR_REPO}:latest

echo "🔄 Step 4: Updating ECS Task Definition image URI..."
TASK_DEF=$(aws ecs describe-task-definition --task-definition ticpin-backend --region $REGION --profile $PROFILE | jq '.taskDefinition | del(.taskDefinitionArn, .revision, .status, .requiresAttributes, .compatibilities, .registeredAt, .registeredBy)')
NEW_TASK_DEF=$(echo "$TASK_DEF" | jq --arg IMAGE "${ECR_REPO}:latest" '.containerDefinitions[0].image = $IMAGE')
NEW_REVISION=$(aws ecs register-task-definition --cli-input-json "$NEW_TASK_DEF" --region $REGION --profile $PROFILE | jq -r '.taskDefinition.taskDefinitionArn')

echo "🚀 Step 5: Updating ECS Service with task definition revision..."
aws ecs update-service --cluster $CLUSTER --service $SERVICE --task-definition $NEW_REVISION --force-new-deployment --region $REGION --profile $PROFILE > /dev/null

echo "✅ Deployment triggered successfully!"
echo "The new container version will be live in 30-60 seconds."
