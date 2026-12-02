# Starts a free Cloudflare quick tunnel to the local app, saves its address to .env.local,
# tests the Africa's Talking webhook through it, and copies the callback URL to the clipboard.
# Usage (from the project folder):  npm run tunnel        (app on port 3000)
#                                   npm run tunnel -- 3001 (app on another port)
param([int]$Port = 3000)
$ErrorActionPreference = "Stop"

if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
  Write-Host "cloudflared is not installed. Run: winget install --id Cloudflare.cloudflared  (then open a new PowerShell window)" -ForegroundColor Red
  exit 1
}
if (-not (Test-Path .env.local)) {
  Write-Host "Run this from the afyapulse folder (where .env.local is)." -ForegroundColor Red
  exit 1
}

# Is the app running on that port?
try { Invoke-WebRequest -UseBasicParsing -Uri "http://localhost:$Port/login" -TimeoutSec 10 | Out-Null }
catch { Write-Host "The app is not answering on port $Port. Start it with 'npm run dev' (check which port it prints) and try again." -ForegroundColor Red; exit 1 }

# Start the tunnel in its own window and read its address from the log.
# Stop any old tunnel first (its address is dead after a restart), then log to a fresh file.
Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2
$log = Join-Path $env:TEMP ("afyapulse-tunnel-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".log")
Start-Process cloudflared -ArgumentList @("tunnel", "--url", "http://localhost:$Port", "--logfile", "`"$log`"") -WindowStyle Minimized | Out-Null

Write-Host "Starting tunnel..."
$url = $null
for ($i = 0; $i -lt 40 -and -not $url; $i++) {
  Start-Sleep -Seconds 1
  if (Test-Path $log) {
    $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -Last 1
    if ($m) { $url = $m.Matches[0].Value }
  }
}
if (-not $url) { Write-Host "The tunnel did not start. Look at $log" -ForegroundColor Red; exit 1 }
Write-Host "Tunnel address: $url" -ForegroundColor Green

# Save PUBLIC_BASE_URL; make sure there is a webhook token.
$lines = @(Get-Content .env.local | Where-Object { $_ -notmatch "^PUBLIC_BASE_URL=" })
$tokenLine = $lines | Where-Object { $_ -match '^AT_CALLBACK_TOKEN=(.{16,})$' } | Select-Object -Last 1
if ($tokenLine) {
  $token = ($tokenLine -split '=', 2)[1].Trim()
} else {
  $token = -join ((48..57) + (97..122) | Get-Random -Count 32 | ForEach-Object { [char]$_ })
  $lines = @($lines | Where-Object { $_ -notmatch "^AT_CALLBACK_TOKEN=" })
  $lines += "AT_CALLBACK_TOKEN=$token"
  Write-Host "Created a new webhook token in .env.local"
}
$lines += "PUBLIC_BASE_URL=$url"
Set-Content .env.local -Value $lines -Encoding UTF8
Write-Host "Saved PUBLIC_BASE_URL in .env.local"

# Test the webhook through the tunnel (may take a few seconds to become reachable).
$ok = $false
for ($i = 0; $i -lt 10 -and -not $ok; $i++) {
  try {
    $r = Invoke-WebRequest -Method Post -UseBasicParsing -TimeoutSec 15 -Uri "$url/api/voice/africastalking?token=$token" -Body @{ sessionId = "tunnel-test"; isActive = "1" }
    if ($r.Content -like "*<Response>*") { $ok = $true }
  } catch {
    $code = $_.Exception.Response.StatusCode.value__
    if ($code -eq 401) { Write-Host "Webhook says 401: restart 'npm run dev' so it reads the token, then run this again." -ForegroundColor Yellow; break }
    Start-Sleep -Seconds 3
  }
}
if ($ok) { Write-Host "Webhook test through the tunnel: OK" -ForegroundColor Green }
else { Write-Host "Webhook test did not pass yet. Restart 'npm run dev', then run this script again." -ForegroundColor Yellow }

$callback = "$url/api/voice/africastalking?token=$token"
Set-Clipboard -Value $callback
Write-Host ""
Write-Host "NEXT:" -ForegroundColor Cyan
Write-Host " 1. Restart the app (Ctrl+C, then npm run dev) so it uses the new address."
Write-Host " 2. The Africa's Talking callback URL is now on your clipboard (it contains your secret token - paste it only into the Africa's Talking dashboard)."
Write-Host " 3. The tunnel keeps running in a minimised window. Closing it stops the address."
