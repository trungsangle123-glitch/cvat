# Starts CVAT + Nuclio locally.
# Run from anywhere:  powershell -ExecutionPolicy Bypass -File D:\Vinuni\cvat-day2\cvat-start.ps1


Write-Host "== Building CVAT containers..." -ForegroundColor Cyan
Push-Location "D:\Vinuni\cvat-day2"
docker compose -f docker-compose.yml -f docker-compose.dev.yml -f components/serverless/docker-compose.serverless.yml -f docker-compose.serverless.override.yml build
docker compose -f docker-compose.yml -f docker-compose.dev.yml -f components/serverless/docker-compose.serverless.yml -f docker-compose.serverless.override.yml up -d --build --force-recreate
Pop-Location

Write-Host "== Waiting for CVAT web UI..." -ForegroundColor Cyan
$ok = $false
foreach ($i in 1..30) {
    Start-Sleep -Seconds 5
    try {
        $r = Invoke-WebRequest -Uri "http://localhost:8080/" -UseBasicParsing -TimeoutSec 3
        if ($r.StatusCode -eq 200) { $ok = $true; break }
    } catch { }
}
if (-not $ok) {
    Write-Host "CVAT did not come up after 2.5 min. Check:  docker ps" -ForegroundColor Red
    exit 1
}
Write-Host "   CVAT is up locally at http://localhost:8080" -ForegroundColor Green

