param(
    [int]$Port = 8000,
    [switch]$NoBrowser,
    [switch]$RebuildWeb
)

$ErrorActionPreference = "Stop"
$RepoRoot = $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$WebDir = Join-Path $RepoRoot "web"
$WebDistIndex = Join-Path $WebDir "dist\index.html"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$VenvUvicorn = Join-Path $BackendDir ".venv\Scripts\uvicorn.exe"
$YoloModel = Join-Path $BackendDir "models\model.pt"
$LandmarkerModel = Join-Path $BackendDir "models\face_landmarker.task"
$EnvFile = Join-Path $BackendDir ".env"
$DataDir = Join-Path $BackendDir "data"
$AppUrl = "http://localhost:$Port"

Write-Host "=== PT Hadi Scada Inovasindo | Employee Attendance Workstation ===" -ForegroundColor Cyan

# 1. Verify Python virtual environment
if (-not (Test-Path $VenvPython) -or -not (Test-Path $VenvUvicorn)) {
    throw "Backend Python venv not found at $BackendDir\.venv. Create venv and install requirements first."
}

# 2. Verify AI model assets
if (-not (Test-Path $YoloModel)) {
    throw "YOLOv8 model missing at $YoloModel. Run backend\scripts\download_model.py."
}
if (-not (Test-Path $LandmarkerModel)) {
    throw "MediaPipe FaceLandmarker missing at $LandmarkerModel. Run backend\scripts\download_model.py."
}

# 3. Verify .env and local data directory (do NOT print secret contents)
if (-not (Test-Path $EnvFile)) {
    Write-Warning "backend\.env not found. Using safe defaults from app\core\config.py."
}
if (-not (Test-Path $DataDir)) {
    New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
}

# 4. Verify or build web frontend
if ($RebuildWeb -or -not (Test-Path $WebDistIndex)) {
    Write-Host "Building web workstation frontend..." -ForegroundColor Yellow
    Push-Location $WebDir
    try {
        if (-not (Test-Path (Join-Path $WebDir "node_modules"))) {
            npm install --no-audit --no-fund
            if ($LASTEXITCODE -ne 0) { throw "npm install failed." }
        }
        npm run build
        if ($LASTEXITCODE -ne 0) { throw "npm run build failed." }
    } finally {
        Pop-Location
    }
}

# 5. Ensure port is free on loopback
$existing = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($existing) {
    throw "Port $Port is already in use (PID: $($existing[0].OwningProcess)). Run .\stop-workstation.ps1 first."
}

# 6. Start single-worker FastAPI on 127.0.0.1 (required for in-memory ChallengeStore)
Write-Host "Starting FastAPI backend at http://127.0.0.1:$Port (single worker)..." -ForegroundColor Green
$proc = Start-Process -FilePath $VenvUvicorn `
    -ArgumentList @("app.main:app", "--host", "127.0.0.1", "--port", "$Port", "--workers", "1") `
    -WorkingDirectory $BackendDir `
    -PassThru

Write-Host "Server PID: $($proc.Id)"
$healthy = $false
for ($i = 0; $i -lt 45; $i++) {
    Start-Sleep -Seconds 1
    if ($proc.HasExited) {
        throw "Backend exited unexpectedly with code $($proc.ExitCode)."
    }
    try {
        $health = Invoke-RestMethod -Uri "$AppUrl/api/v1/health" -TimeoutSec 2
        if ($health.status -eq "ok") {
            $healthy = $true
            Write-Host "Health OK | YOLO=$($health.models.yolo) | Landmarks=$($health.models.landmarks) | FaceNet=$($health.models.facenet)" -ForegroundColor Green
            if ($health.face_verification_release_approved -eq $false) {
                Write-Warning "FACE_VERIFICATION_RELEASE_APPROVED=false: Operational attendance is locked (demo dry-run mode only until FA calibration passes)."
            }
            break
        }
    } catch {
        # Wait for startup model loading
    }
}

if (-not $healthy) {
    throw "Timed out waiting for $AppUrl/api/v1/health"
}

# 7. Open Microsoft Edge or Google Chrome on the stable localhost origin
if (-not $NoBrowser) {
    $edgePath = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
    $chromePath = "C:\Program Files\Google\Chrome\Application\chrome.exe"
    if (Test-Path $chromePath) {
        Start-Process -FilePath $chromePath -ArgumentList @($AppUrl)
    } elseif (Test-Path $edgePath) {
        Start-Process -FilePath $edgePath -ArgumentList @($AppUrl)
    } else {
        Start-Process $AppUrl
    }
}

Write-Host "Workstation ready at $AppUrl (Kiosk) and $AppUrl/admin (Admin)." -ForegroundColor Cyan
Write-Host "Run .\stop-workstation.ps1 to stop the server." -ForegroundColor Cyan
