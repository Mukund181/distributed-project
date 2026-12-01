# AWS deployment

## Inputs

The deployment accepts only:

- AWS region, access key, and secret key.
- EC2 instance type.
- Cloudinary cloud name, API key, and API secret.
- An optional AWS session token when temporary credentials are used.

Terraform derives separate JWT, internal-service, and TURN secrets and stores them in encrypted SSM parameters. Database connectivity supports two modes:
1. **MongoDB Atlas (Recommended)**: Set `MONGODB_URI` in `.env`. The deployment script will inject this URI into the microservices and skip local EC2 database containers, freeing RAM and ensuring persistent data across deployments.
2. **Local EC2 Replica Set (Fallback)**: If no external URI is provided, Ansible provisions a three-member MongoDB replica set across the three EC2 instances.

EC2 access uses AWS Systems Manager; no SSH key is created or required.

## Commands

### 1. Prepare your laptop

Install Terraform 1.6+ and start Docker Desktop in Linux-container mode. Keep Docker Desktop running throughout deployment. AWS CLI, SSH keys and a local Ansible installation are not needed.

Leave several GB of free disk space for Terraform's provider and Docker's image builds. If an install reports `not enough space on the disk`, free space before retrying `terraform init`.

### 2. Fill in one file

Create `infra/terraform/terraform.tfvars` from `terraform.tfvars.example` if you have not already done so. Do not overwrite a file you have already filled in.

```hcl
aws_region     = "ap-south-1"
aws_access_key = "YOUR_AWS_ACCESS_KEY"
aws_secret_key = "YOUR_AWS_SECRET_KEY"
instance_type  = "t3.small"

cloudinary_cloud_name = "YOUR_CLOUDINARY_CLOUD_NAME"
cloudinary_api_key    = "YOUR_CLOUDINARY_API_KEY"
cloudinary_api_secret = "YOUR_CLOUDINARY_API_SECRET"

dockerhub_username = "YOUR_DOCKERHUB_USERNAME"
dockerhub_token    = "YOUR_DOCKERHUB_TOKEN"
```

Use credentials permitted to create the resources listed below, including IAM roles. Temporary AWS credentials also need `aws_session_token`. Do not use the older `key_pair_name` or `ssh_cidr` variables. Your local `.env` is only for local development; AWS deployment reads Cloudinary values from this Terraform file and generates its own application secrets and MongoDB connection.

### 3. Deploy

Open PowerShell in the project root and run:

```powershell
cd .\infra\terraform
terraform init
terraform apply -auto-approve
cd ..\..
.\scripts\deploy.ps1
```

Terraform provisions the AWS infrastructure (VPC, ALB, CloudFront, ASGs, SSM parameters). Then `deploy.ps1` dynamically discovers live instances via AWS tags, builds the Ansible runner container, passes your MongoDB Atlas URI (from `.env`), and orchestrates container deployment over AWS Systems Manager.

Keep the terminal open until the script reports `Loop Deployment Complete!`. Open the HTTPS `app_url` printed at the end.

### 4. Deploy future changes or retry a failed deployment

From the same `infra/terraform` directory:

```powershell
terraform apply -auto-approve
```

After applying infrastructure changes, return to the project root and run `.\scripts\deploy.ps1`. This builds and pushes the current application images, regenerates inventory (including the relay's public IP), and runs Ansible. Use `-SkipBuild` only if those exact updated images have already been pushed. Terraform alone does not deploy application-source changes. Do not delete Terraform state or destroy the environment as a retry step.

The Windows deployment launcher uses `C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe` directly, so PowerShell does not need to be on your terminal's PATH. If your previous apply failed with `exec: "PowerShell": executable file not found`, rerun apply with the updated configuration. The infrastructure already created remains managed by Terraform; the failed application deployment will be retried. Keep Docker Desktop running. Resources can incur charges even while application deployment is incomplete.

ECR login sends the Terraform-provided password directly to Docker's standard input, without PowerShell pipeline line endings or putting the password in command arguments. If an older checkout failed at `docker login` with `400 Bad Request`, use the updated deployment scripts and rerun apply; no manual Docker Hub upload or AWS CLI installation is needed. This addresses the [reported PowerShell/ECR piping issue](https://github.com/aws/aws-tools-for-powershell/issues/270); other authentication errors may still require checking token expiry, permissions or Docker networking.

## Resources created

- One VPC, internet gateway, route table, and two public subnets.
- Systems Manager access, an encrypted temporary S3 transfer bucket, and the IAM permissions needed for keyless Ansible connections.
- Security groups for the ALB, service nodes, and TURN. Only the realtime node receives TURN ingress: TCP/UDP 3478 and UDP 49160–49200. There is no SSH ingress; application ports are reachable only from the ALB, and MongoDB is reachable only between the three nodes.
- Three launch templates and three Auto Scaling Groups, each fixed at one running instance.
- Four ALB target groups: frontend, identity/wallet, media, and realtime.
- One CloudFront distribution for an HTTPS application URL.
- Four application images built and pushed to Docker Hub by the deployment script, and the required IAM roles and instance profile.
- Terraform-derived JWT, internal-service, and TURN secrets stored in SSM Parameter Store.
- Three MongoDB containers configured as one replica set by Ansible.
- The frontend and the three application service containers.
- An authenticated Coturn container on the existing realtime EC2 instance, with no additional EC2 instance required.

The frontend shares the media EC2 instance. The backend services still have one separate EC2 instance each, and every instance also hosts one MongoDB member.

## Outputs and cleanup

After apply:

```powershell
terraform output -raw app_url
```

To completely delete the environment and stop all AWS billing, run:

```powershell
cd .\infra\terraform
terraform destroy
```

CloudFront commonly makes the first apply and destroy take a few minutes as edge distributions propagate. Keep Terraform state private because it contains application credentials. If using MongoDB Atlas, your database records remain preserved in Atlas even after destroying the AWS compute infrastructure.

## Scope and limitations

This is a student/demo deployment, not a hardened production service. ASGs replace failed EC2 instances, but a replacement needs another `terraform apply` to configure its containers and update MongoDB membership. There is no unattended replacement-configuration worker. Database volumes reside on the EC2 root disks; back up important data separately.

WebRTC attempts direct connections using STUN and can fall back to the authenticated TURN relay. Creator and viewer do not need to share Wi-Fi. Both receive temporary relay credentials from the media service; new viewers receive fresh credentials during long broadcasts. The relay uses the realtime node's public IP directly, because CloudFront and the ALB do not forward TURN traffic. Ansible configures the public/private IP mapping and reads the shared secret from SSM. Rerun the deployment script after replacing the realtime instance so the relay address is updated.

The included relay supports UDP and TCP on port 3478. Networks restricted to HTTPS on port 443 still need a TURN-over-TLS endpoint and valid certificate; this configuration does not guarantee access through every firewall. Uploaded-video playback and chat do not depend on the live-video route. Traffic is HTTPS between the browser and CloudFront; the CloudFront-to-ALB hop is HTTP.

The private MongoDB replica set uses EC2 IP addresses with MongoDB's [split-horizon IP check compatibility setting](https://www.mongodb.com/docs/v8.0/reference/parameters/#mongodb-parameter-param.disableSplitHorizonIPCheck). It is not publicly accessible through the service security group. For a production deployment, use stable private DNS names, database authentication, backups and encrypted internal traffic.
