# Deploying to Google Cloud

> Corrected to match the current app, but **not tried on Google Cloud yet**. Try it on a test project first.
>
> Run one backend instance (`--max-instances 1`) for now: live updates only reach people connected to the same server.

Deploy Workera to Google Cloud Platform with Cloud Run and Cloud SQL.

## Prerequisites

- **GCP Account** with billing enabled
- **gcloud CLI** installed ([Install guide](https://cloud.google.com/sdk/docs/install))
- **Docker** installed

## Architecture

```
┌─────────────────┐      ┌─────────────────┐
│   Cloud Run     │      │   Cloud Run     │
│   (Frontend)    │─────▶│   (Backend)     │
└─────────────────┘      └────────┬────────┘
                                  │
                         ┌────────▼────────┐
                         │   Cloud SQL     │
                         │  (PostgreSQL)   │
                         └─────────────────┘
```

## Step 1: Set Up GCP Project

```bash
# Login to GCP
gcloud auth login

# Create new project
gcloud projects create workera-prod --name="Workera Production"

# Set project
gcloud config set project workera-prod

# Enable required APIs
gcloud services enable run.googleapis.com
gcloud services enable sqladmin.googleapis.com
gcloud services enable cloudbuild.googleapis.com
gcloud services enable secretmanager.googleapis.com
```

## Step 2: Create Cloud SQL Database

```bash
# Create PostgreSQL instance
gcloud sql instances create workera-db \
  --database-version=POSTGRES_14 \
  --tier=db-f1-micro \
  --region=us-central1 \
  --root-password=YOUR_SECURE_PASSWORD

# Create database
gcloud sql databases create workera --instance=workera-db

# Get connection name (save this)
gcloud sql instances describe workera-db --format="value(connectionName)"
```

## Step 3: Store Secrets

```bash
# Store database password
echo -n "YOUR_DB_PASSWORD" | gcloud secrets create db-password --data-file=-

# Store the key that signs logins
openssl rand -hex 64 | tr -d '\n' | gcloud secrets create jwt-secret --data-file=-

# Grant Cloud Run access to secrets
PROJECT_NUMBER=$(gcloud projects describe workera-prod --format="value(projectNumber)")
gcloud secrets add-iam-policy-binding db-password \
  --member="serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"

gcloud secrets add-iam-policy-binding jwt-secret \
  --member="serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"
```

## Step 4: Deploy Backend

Create `backend.Dockerfile` in the repository root. The lock file lives there, so build from the root:

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace=backend --include-workspace-root
COPY backend backend
RUN npm run build --workspace=backend
EXPOSE 8080
CMD ["npm", "start", "--workspace=backend"]
```

The port comes from `PORT`, which Cloud Run sets. With `NODE_ENV=production` the server creates and updates its tables itself on start (migrations), and it refuses to start without `JWT_SECRET`.

Deploy to Cloud Run:

```bash
# Build and push the image first (Step 7 shows the build commands), then deploy
gcloud run deploy workera-backend \
  --image gcr.io/YOUR_PROJECT_ID/workera-backend \
  --memory 1Gi \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars NODE_ENV=production,FRONTEND_URL=https://YOUR_FRONTEND_URL,PUBLIC_API_URL=https://YOUR_BACKEND_URL,DB_HOST=/cloudsql/YOUR_CONNECTION_NAME,DB_PORT=5432,DB_USERNAME=postgres,DB_NAME=workera \
  --set-secrets DB_PASSWORD=db-password:latest,JWT_SECRET=jwt-secret:latest \
  --add-cloudsql-instances YOUR_CONNECTION_NAME

# Get backend URL
gcloud run services describe workera-backend --region us-central1 --format="value(status.url)"
```

## Step 5: Deploy Frontend

Create `frontend.Dockerfile` in the repository root. `NEXT_PUBLIC_API_URL` is built into the pages, so it has to be known while building; setting it on the running service has no effect:

```dockerfile
FROM node:22-alpine
WORKDIR /app
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
# The address of this website itself, which search engines need.
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
COPY package*.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace=frontend --include-workspace-root
COPY frontend frontend
RUN npm run build --workspace=frontend
EXPOSE 8080
CMD ["npm", "start", "--workspace=frontend", "--", "-p", "8080"]
```

Deploy:

```bash
# Build and push the image first (Step 7 shows the build commands), then deploy
gcloud run deploy workera-frontend \
  --image gcr.io/YOUR_PROJECT_ID/workera-frontend \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated

# Get frontend URL
gcloud run services describe workera-frontend --region us-central1 --format="value(status.url)"
```

## Step 6: Configure Custom Domain (Optional)

```bash
# Map custom domain
gcloud run domain-mappings create \
  --service workera-frontend \
  --domain workera.yourdomain.com \
  --region us-central1

# Follow DNS instructions provided by GCP
```

## Step 7: Set Up CI/CD with Cloud Build

Create `cloudbuild.yaml`:

```yaml
steps:
  # Build backend
  - name: 'gcr.io/cloud-builders/docker'
    args: ['build', '-t', 'gcr.io/$PROJECT_ID/workera-backend', '-f', 'backend.Dockerfile', '.']

  # Deploy backend
  - name: 'gcr.io/google.com/cloudsdktool/cloud-sdk'
    entrypoint: gcloud
    args:
      - 'run'
      - 'deploy'
      - 'workera-backend'
      - '--image=gcr.io/$PROJECT_ID/workera-backend'
      - '--region=us-central1'
      - '--platform=managed'

  # Build frontend
  - name: 'gcr.io/cloud-builders/docker'
    args: ['build', '-t', 'gcr.io/$PROJECT_ID/workera-frontend', '-f', 'frontend.Dockerfile', '--build-arg', 'NEXT_PUBLIC_API_URL=https://YOUR_BACKEND_URL', '--build-arg', 'NEXT_PUBLIC_SITE_URL=https://YOUR_FRONTEND_URL', '.']

  # Deploy frontend
  - name: 'gcr.io/google.com/cloudsdktool/cloud-sdk'
    entrypoint: gcloud
    args:
      - 'run'
      - 'deploy'
      - 'workera-frontend'
      - '--image=gcr.io/$PROJECT_ID/workera-frontend'
      - '--region=us-central1'
      - '--platform=managed'

images:
  - 'gcr.io/$PROJECT_ID/workera-backend'
  - 'gcr.io/$PROJECT_ID/workera-frontend'
```

## Monitoring & Logs

```bash
# View backend logs
gcloud run logs read workera-backend --region us-central1

# View frontend logs
gcloud run logs read workera-frontend --region us-central1

# Monitor database
gcloud sql operations list --instance=workera-db
```

## Cost Optimization

- **Cloud Run**: Pay only for requests (free tier: 2M requests/month)
- **Cloud SQL**: Use `db-f1-micro` for dev ($7/month) or `db-g1-small` for production
- **Storage**: Enable automatic backups and set retention policy
- **Scaling**: Configure min/max instances based on traffic
