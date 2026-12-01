# Loop

Loop is a YouTube-style live video app. Creators can go live from a webcam, share a screen, or upload a video. Viewers can join the live chat and send highlighted Super Chats from an INR wallet. Every new account starts with ₹500.

The product UI stays focused on watching and creating. The distributed-systems concepts live in the backend: three independently deployable services, asynchronous realtime messaging, WebRTC signalling, logical ordering, fault detection, idempotent money movement, load balancing, and automated recovery.

## Features

- Responsive live viewer with chat, reactions, sharing, wallet balance, and Super Chat.
- Registration and login with JWT; ₹500 is credited on registration.
- Creator Studio for webcam, screen sharing, and MP4/WebM/MOV uploads.
- WebRTC media with Socket.IO signalling and an authenticated TURN relay when direct browser connections fail.
- Cloudinary video storage and delivery.
- MongoDB-backed users, wallets, transactions, streams, chat, and outbox events.
- Retry-safe Super Chat transfers using integer rupees, idempotency keys, a lease, and a MongoDB transaction.
- Docker Compose for local development.
- Terraform and Ansible deployment with no manual EC2 configuration and no local AWS CLI requirement.

## Runtime architecture

The baseline AWS deployment creates exactly three EC2 instances through three Auto Scaling Groups:

1. `identity-wallet-service` on EC2 #1 — accounts, JWTs, wallet balance, ledger, and Super Chat transfer.
2. `media-service` on EC2 #2 — live-session metadata, uploads, Cloudinary, and stream lifecycle.
3. `realtime-service` on EC2 #3 — live chat, presence, WebRTC signalling, event ordering, and failure detection.

The frontend container is hosted alongside the media service on EC2 #2, so the app still uses three EC2 instances. Database storage is backed by a distributed MongoDB replica set — either via a managed **MongoDB Atlas** cluster (recommended for permanent persistence across deployments, configured in `.env`), or an internal 3-node replica set distributed across the three EC2 instances as an offline fallback. CloudFront provides the HTTPS URL required by browser camera and screen-capture APIs. The Application Load Balancer serves the frontend at `/` and routes each API path to the correct backend target group. Cloudinary stores uploaded media.

```mermaid
flowchart LR
  B[Browser] --> CF[CloudFront HTTPS]
  CF --> ALB[Application Load Balancer]
  ALB --> F[Frontend on EC2 #2]
  ALB --> I[Identity + Wallet on EC2 #1]
  ALB --> M[Media on EC2 #2]
  ALB --> R[Realtime on EC2 #3]
  B <-->|WebRTC media| P[Creator/viewer browser]
  I --> DB[(MongoDB Atlas / Replica Set)]
  M --> DB
  R --> DB
  M --> C[Cloudinary]
  R -->|JSON-RPC| I
```

## Run locally

Prerequisites: Node.js 22+, Docker Desktop, and Docker Compose.

From the project root in PowerShell:

```powershell
Copy-Item .env.example .env
# Put your existing values in .env
docker compose up --build
```

Open `http://localhost:3000`. The services are also directly available at:

- Identity/wallet: `http://localhost:4001`
- Media: `http://localhost:4002`
- Realtime: `http://localhost:4003`

Cloudinary values are required for uploaded videos. Webcam and screen broadcasts use WebRTC and do not upload their live media to Cloudinary.

For frontend-only work:

```powershell
npm install
npm run dev
```

For a realistic local check, open two browser profiles. Register one account as the creator, start a stream from `/studio`, then open the generated share URL in the second profile and join the chat.

## Deploy everything with Terraform

The only local requirements are Terraform and a running Docker Desktop. You do **not** need AWS CLI, an EC2 key, MongoDB Atlas, WSL, Python, or Ansible.

Copy the example once:

```powershell
Copy-Item .\infra\terraform\terraform.tfvars.example .\infra\terraform\terraform.tfvars
```

Put only your AWS, instance-type, and Cloudinary values in `terraform.tfvars`:

```hcl
aws_region     = "ap-south-1"
aws_access_key = "..."
aws_secret_key = "..."

instance_type = "t3.small"

cloudinary_cloud_name = "..."
cloudinary_api_key    = "..."
cloudinary_api_secret = "..."

dockerhub_username = "..."
dockerhub_token    = "..."
```

Then run exactly:

```powershell
cd .\infra\terraform
terraform init
terraform apply -auto-approve
cd ..\..
.\scripts\deploy.ps1
```

Terraform creates the VPC, subnets, security groups, application secrets, IAM roles, Systems Manager access, three ASGs/EC2 instances, ALB, and CloudFront. The `deploy.ps1` script automatically picks up your `MONGODB_URI` from `.env` (pointing to MongoDB Atlas), configures container memory limits, and deploys the frontend and microservices via Systems Manager.

When the apply finishes, it prints `app_url`. You can print it again with:

```powershell
terraform output -raw app_url
```

Remove everything to stop all AWS charges with:

```powershell
cd .\infra\terraform
terraform destroy
```

## Project map

```text
app/                         Viewer, account, and Creator Studio
lib/                         Frontend API and realtime client
services/identity-wallet-*   Accounts, wallet, and Super Chat service
services/media-service       Stream and Cloudinary service
services/realtime-service    Chat and WebRTC signalling service
infra/terraform              VPC, ALB, ASGs, EC2, ECR, IAM, and SSM
infra/ansible                Host setup and container deployment
docs/                        API, architecture, and deployment notes
scripts/                     End-to-end deployment commands
```

Implementation details are documented in [architecture](docs/ARCHITECTURE.md), [API contracts](docs/API.md), and [deployment](docs/DEPLOYMENT.md). These notes describe the running system and are not exposed in the application UI.

## Production notes

- For production, add a custom domain and ACM certificate, encrypt the CloudFront-to-ALB hop, and restrict direct ALB access.
- AWS deployment runs an authenticated TURN relay on the realtime node. For networks that permit only HTTPS, add TURN over TLS on port 443 with a valid certificate.
- Keep Terraform state encrypted and private; it contains application secrets and a short-lived ECR token.
- For larger broadcasts, replace the small-room WebRTC mesh with an SFU while retaining the signalling contract.
- For realtime horizontal scaling beyond one active node, add a shared Socket.IO adapter.
