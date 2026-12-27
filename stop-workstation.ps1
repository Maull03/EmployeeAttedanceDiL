param(
    [int]$Port = 8000
)

$ErrorActionPreference = "Continue"
$listeners = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if (-not $listeners) {
    Write-Host "No workstation server listening on port $Port."
    exit 0
}

$pids = $listeners | Select-Object -ExpandProperty OwningProcess -Unique
foreach ($procId in $pids) {
    try {
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $procId"
        $cmd = "$($proc.CommandLine)"
        if ($cmd -match "uvicorn|app\.main:app") {
            Stop-Process -Id $procId -Force -ErrorAction Stop
            Write-Host "Stopped workstation server (PID: $procId)." -ForegroundColor Green
        } else {
            Write-Warning "Skipping PID $procId (does not match uvicorn app.main:app)."
        }
    } catch {
        Write-Warning "Could not stop PID ${procId}: $_"
    }
}
