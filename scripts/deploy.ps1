[CmdletBinding()]
param(
  [switch]$SkipBuild,
  [switch]$OnlyAnsible,
  [string]$ImageTag = "latest",
  [string]$MongoUri = ""
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Split-Path -Parent $scriptDir
$terraformDir = Join-Path $projectRoot "infra\terraform"
$ansibleDir = Join-Path $projectRoot "infra\ansible"
$tfvarsPath = Join-Path $terraformDir "terraform.tfvars"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "       Loop Application Deployment      " -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

# 1. Parse credentials and settings from terraform.tfvars
$awsRegion = $env:AWS_REGION
if (-not $awsRegion) { $awsRegion = $env:AWS_DEFAULT_REGION }
$awsAccessKey = $env:AWS_ACCESS_KEY_ID
$awsSecretKey = $env:AWS_SECRET_ACCESS_KEY
$awsSessionToken = $env:AWS_SESSION_TOKEN
$dockerhubUsername = $env:DOCKERHUB_USERNAME

if (Test-Path $tfvarsPath) {
  $tfvarsContent = Get-Content $tfvarsPath -Raw
  if (-not $awsRegion -and $tfvarsContent -match 'aws_region\s*=\s*"([^"]+)"') { $awsRegion = $matches[1] }
  if (-not $awsAccessKey -and $tfvarsContent -match 'aws_access_key\s*=\s*"([^"]+)"') { $awsAccessKey = $matches[1] }
  if (-not $awsSecretKey -and $tfvarsContent -match 'aws_secret_key\s*=\s*"([^"]+)"') { $awsSecretKey = $matches[1] }
  if (-not $dockerhubUsername -and $tfvarsContent -match 'dockerhub_username\s*=\s*"([^"]+)"') { $dockerhubUsername = $matches[1] }
}

if (-not $awsRegion) { $awsRegion = "ap-south-1" }
if (-not $awsAccessKey -or -not $awsSecretKey) {
  throw "AWS credentials not found in environment or terraform.tfvars."
}
if (-not $dockerhubUsername) {
  throw "Docker Hub username not found in environment or terraform.tfvars."
}

# 2. Read Terraform infrastructure outputs
Write-Host "`n--> Reading Terraform outputs..." -ForegroundColor Yellow
$tfOutputRaw = terraform -chdir="$terraformDir" output -json
if ($LASTEXITCODE -ne 0 -or -not $tfOutputRaw) {
  throw "Failed to read Terraform outputs. Ensure 'terraform apply' has run successfully."
}
$tfOutputs = $tfOutputRaw | ConvertFrom-Json

$appUrl = $tfOutputs.app_url.value
$apiBaseUrl = $tfOutputs.api_base_url.value
$ansibleS3Bucket = $tfOutputs.ansible_s3_bucket.value
$paramPrefix = if ($tfOutputs.parameter_prefix) { $tfOutputs.parameter_prefix.value } else { "/loop/prod" }

Write-Host "App URL:            $appUrl"
Write-Host "API Base URL:       $apiBaseUrl"
Write-Host "Ansible S3 Bucket:  $ansibleS3Bucket"
Write-Host "Region:             $awsRegion"

# 3. Microservice Docker Hub repository mapping
$repositories = [ordered]@{
  "identity-wallet" = "${dockerhubUsername}/loop-identity-wallet"
  "media"           = "${dockerhubUsername}/loop-media"
  "realtime"        = "${dockerhubUsername}/loop-realtime"
  "frontend"        = "${dockerhubUsername}/loop-frontend"
}

# 4. Optional Build & Push stage
if (-not $SkipBuild -and -not $OnlyAnsible) {
  Write-Host "`n--> Building and pushing Docker images..." -ForegroundColor Yellow
  & (Join-Path $scriptDir "build-and-push.ps1") `
    -DockerHubUsername $dockerhubUsername `
    -ImageTag $ImageTag `
    -AppUrl $appUrl
  if ($LASTEXITCODE -ne 0) { throw "Image build and push failed." }
} else {
  Write-Host "`n--> Skipping image build/push (-SkipBuild / -OnlyAnsible specified)." -ForegroundColor Gray
}

# 5. Build/ensure Ansible runner image
$runnerImage = "loop-ansible-runner:local"
Write-Host "`n--> Checking Ansible runner image ($runnerImage)..." -ForegroundColor Yellow
docker build -t $runnerImage $ansibleDir
if ($LASTEXITCODE -ne 0) { throw "Docker build failed for Ansible runner." }

# 6. Discover live EC2 instances from AWS (with retry wait loop for ASG scaling)
Write-Host "`n--> Discovering live EC2 instances from AWS..." -ForegroundColor Yellow
$pyScript = @"
import boto3, json, sys, os
ec2 = boto3.client('ec2', region_name=os.environ['AWS_REGION'])
res = ec2.describe_instances(Filters=[
    {'Name': 'tag:Service', 'Values': ['identity-wallet', 'media', 'realtime']},
    {'Name': 'instance-state-name', 'Values': ['running']}
])
instances = {}
for r in res['Reservations']:
    for inst in r['Instances']:
        for t in inst.get('Tags', []):
            if t['Key'] == 'Service':
                instances[t['Value']] = {
                    'id': inst['InstanceId'],
                    'private_ip': inst.get('PrivateIpAddress'),
                    'public_ip': inst.get('PublicIpAddress')
                }
print(json.dumps(instances))
"@

$maxAttempts = 36 # Up to 3 minutes (36 x 5s)
$services = @("identity-wallet", "media", "realtime")
$liveInstances = $null

for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
  $runnerArgs = @(
    "run", "--rm",
    "-e", "AWS_ACCESS_KEY_ID=$awsAccessKey",
    "-e", "AWS_SECRET_ACCESS_KEY=$awsSecretKey",
    "-e", "AWS_REGION=$awsRegion"
  )
  if ($awsSessionToken) { $runnerArgs += @("-e", "AWS_SESSION_TOKEN=$awsSessionToken") }
  $runnerArgs += @($runnerImage, "python", "-c", $pyScript)

  $rawJson = docker @runnerArgs
  if ($LASTEXITCODE -eq 0 -and $rawJson) {
    try {
      $liveInstances = $rawJson | ConvertFrom-Json
      $allFound = $true
      foreach ($svc in $services) {
        if (-not $liveInstances.PSObject.Properties[$svc] -or -not $liveInstances.$svc.id) {
          $allFound = $false
          break
        }
      }
      if ($allFound) {
        Write-Host "All 3 service instances are running!" -ForegroundColor Green
        break
      }
    } catch {}
  }

  Write-Host "Waiting for service instances to be in 'running' state (attempt $attempt/$maxAttempts)..." -ForegroundColor Gray
  Start-Sleep -Seconds 5
}

foreach ($svc in $services) {
  if (-not $liveInstances.PSObject.Properties[$svc] -or -not $liveInstances.$svc.id) {
    throw "Timed out waiting for running instance for service: $svc."
  }
}

$identityInstance = $liveInstances."identity-wallet".id
$identityPrivate  = $liveInstances."identity-wallet".private_ip

$mediaInstance    = $liveInstances."media".id
$mediaPrivate     = $liveInstances."media".private_ip

$realtimeInstance = $liveInstances."realtime".id
$realtimePrivate  = $liveInstances."realtime".private_ip
$realtimePublic   = $liveInstances."realtime".public_ip
if (-not $realtimePublic) { throw "The realtime instance needs a public IP for its WebRTC relay." }

Write-Host "  identity-wallet: $identityInstance ($identityPrivate)"
Write-Host "  media:           $mediaInstance ($mediaPrivate)"
Write-Host "  realtime:        $realtimeInstance ($realtimePrivate)"

# 7. Generate Ansible inventory
$inventoryPath = Join-Path $ansibleDir "inventory\generated.ini"
$inventoryLines = @(
  "[identity_wallet]",
  "$identityInstance ansible_connection=amazon.aws.aws_ssm ansible_aws_ssm_region=$awsRegion ansible_aws_ssm_bucket_name=$ansibleS3Bucket private_ip=$identityPrivate",
  "",
  "[media]",
  "$mediaInstance ansible_connection=amazon.aws.aws_ssm ansible_aws_ssm_region=$awsRegion ansible_aws_ssm_bucket_name=$ansibleS3Bucket private_ip=$mediaPrivate",
  "",
  "[realtime]",
  "$realtimeInstance ansible_connection=amazon.aws.aws_ssm ansible_aws_ssm_region=$awsRegion ansible_aws_ssm_bucket_name=$ansibleS3Bucket private_ip=$realtimePrivate public_ip=$realtimePublic",
  "",
  "[mongodb:children]",
  "identity_wallet",
  "media",
  "realtime",
  ""
)
$utf8WithoutBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.Directory]::CreateDirectory((Split-Path -Parent $inventoryPath)) | Out-Null
[System.IO.File]::WriteAllLines($inventoryPath, $inventoryLines, $utf8WithoutBom)

# 8. Determine MongoDB URI and configuration
$selectedMongoUri = $MongoUri
if (-not $selectedMongoUri) { $selectedMongoUri = $env:MONGODB_URI }
if (-not $selectedMongoUri) {
  $envFilePath = Join-Path $projectRoot ".env"
  if (Test-Path $envFilePath) {
    $envRaw = Get-Content $envFilePath -Raw
    if ($envRaw -match '(?m)^\s*MONGODB_URI\s*=\s*(.+)$') {
      $selectedMongoUri = $matches[1].Trim().Trim('"').Trim("'")
    }
  }
}

$deployLocalMongodb = $true
if ($selectedMongoUri -and $selectedMongoUri -match '^mongodb(\+srv)?://') {
  Write-Host "MongoDB:            External cluster ($($selectedMongoUri -replace ':[^:@]+@', ':***@'))" -ForegroundColor Green
  $mongodbUri = $selectedMongoUri
  $deployLocalMongodb = $false
} else {
  Write-Host "MongoDB:            Local EC2 replica set" -ForegroundColor Gray
  $mongodbUri = "mongodb://${identityPrivate}:27017,${mediaPrivate}:27017,${realtimePrivate}:27017/loop?replicaSet=rs0"
  $deployLocalMongodb = $true
}

$mongodbMembers = @(
  @{ id = 0; host = "${identityPrivate}:27017" },
  @{ id = 1; host = "${mediaPrivate}:27017" },
  @{ id = 2; host = "${realtimePrivate}:27017" }
)
$extraVarsFile = Join-Path $ansibleDir "extra_vars.json"
$extraVarsJson = @{
  image_repositories    = $repositories
  api_base_url          = $apiBaseUrl
  app_url               = $appUrl
  aws_region            = $awsRegion
  loop_image_tag        = $ImageTag
  loop_parameter_prefix = $paramPrefix
  frontend_origin       = "http://localhost:3000,$appUrl"
  mongodb_uri           = $mongodbUri
  mongodb_members       = $mongodbMembers
  deploy_local_mongodb  = $deployLocalMongodb
} | ConvertTo-Json -Depth 8

[System.IO.File]::WriteAllText($extraVarsFile, $extraVarsJson, $utf8WithoutBom)

# 9. Execute Ansible Playbook
Write-Host "`n--> Executing Ansible deployment playbook via Systems Manager..." -ForegroundColor Yellow
$runnerArguments = @(
  "run", "--rm",
  "-e", "ANSIBLE_CONFIG=/runner/ansible/ansible.cfg",
  "-e", "AWS_ACCESS_KEY_ID=$awsAccessKey",
  "-e", "AWS_SECRET_ACCESS_KEY=$awsSecretKey",
  "-e", "AWS_REGION=$awsRegion",
  "--mount", "type=bind,source=$ansibleDir,target=/runner/ansible",
  "--workdir", "/runner/ansible"
)
if ($awsSessionToken) {
  $runnerArguments += @("-e", "AWS_SESSION_TOKEN=$awsSessionToken")
}
$runnerArguments += @($runnerImage, "ansible-playbook", "playbook.yml", "--extra-vars", "@/runner/ansible/extra_vars.json")
docker @runnerArguments
if ($LASTEXITCODE -ne 0) { throw "Ansible deployment failed." }

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host " Loop Deployment Complete!" -ForegroundColor Green
Write-Host " App URL: $appUrl" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
