[CmdletBinding()]
param(
  [string]$DockerHubUsername = "",
  [string]$ImageTag = "latest",
  [string]$AppUrl = ""
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Split-Path -Parent $scriptDir
$terraformDir = Join-Path $projectRoot "infra\terraform"
$tfvarsPath = Join-Path $terraformDir "terraform.tfvars"

# Resolve Docker Hub username
if (-not $DockerHubUsername) {
  if (Test-Path $tfvarsPath) {
    $tfvarsContent = Get-Content $tfvarsPath -Raw
    if ($tfvarsContent -match 'dockerhub_username\s*=\s*"([^"]+)"') {
      $DockerHubUsername = $matches[1]
    }
  }
}

if (-not $DockerHubUsername) {
  throw "Docker Hub username is required. Pass -DockerHubUsername <name> or define it in terraform.tfvars."
}

# Resolve AppUrl if not specified
if (-not $AppUrl) {
  if (Test-Path (Join-Path $terraformDir "terraform.tfstate")) {
    try {
      $tfOutputs = terraform -chdir="$terraformDir" output -json | ConvertFrom-Json
      if ($tfOutputs.app_url) {
        $AppUrl = $tfOutputs.app_url.value
      }
    } catch {
      Write-Host "Warning: Could not fetch app_url from terraform output." -ForegroundColor Yellow
    }
  }
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host " Building & Pushing Loop to Docker Hub" -ForegroundColor Cyan
Write-Host " Username: $DockerHubUsername" -ForegroundColor Cyan
Write-Host " Tag:      $ImageTag" -ForegroundColor Cyan
Write-Host " App URL:  $AppUrl" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

# 1. Microservices
$services = [ordered]@{
  "identity-wallet" = "identity-wallet-service"
  "media"           = "media-service"
  "realtime"        = "realtime-service"
}

foreach ($entry in $services.GetEnumerator()) {
  $serviceName = $entry.Key
  $folderName  = $entry.Value
  $imageName   = "${DockerHubUsername}/loop-${serviceName}:${ImageTag}"

  Write-Host ""
  Write-Host "--> Building ${serviceName} -> ${imageName}..." -ForegroundColor Green
  docker build -t $imageName (Join-Path $projectRoot "services\$folderName")
  if ($LASTEXITCODE -ne 0) { throw "Docker build failed for $serviceName." }

  Write-Host "--> Pushing ${imageName}..." -ForegroundColor Green
  docker push $imageName
  if ($LASTEXITCODE -ne 0) { throw "Docker push failed for $serviceName." }
}

# 2. Frontend
$frontendImage = "${DockerHubUsername}/loop-frontend:${ImageTag}"
Write-Host ""
Write-Host "--> Building frontend -> ${frontendImage}..." -ForegroundColor Green

$buildArgs = @()
if ($AppUrl) {
  $buildArgs += @(
    "--build-arg", "NEXT_PUBLIC_IDENTITY_API_URL=$AppUrl",
    "--build-arg", "NEXT_PUBLIC_MEDIA_API_URL=$AppUrl",
    "--build-arg", "NEXT_PUBLIC_REALTIME_URL=$AppUrl",
    "--build-arg", "NEXT_PUBLIC_SITE_URL=$AppUrl"
  )
}

$frontendCmd = @("build") + $buildArgs + @("-t", $frontendImage, $projectRoot)
docker @frontendCmd
if ($LASTEXITCODE -ne 0) { throw "Docker build failed for frontend." }

Write-Host "--> Pushing ${frontendImage}..." -ForegroundColor Green
docker push $frontendImage
if ($LASTEXITCODE -ne 0) { throw "Docker push failed for frontend." }

Write-Host ""
Write-Host "All 4 Docker images successfully built and pushed to Docker Hub!" -ForegroundColor Green
