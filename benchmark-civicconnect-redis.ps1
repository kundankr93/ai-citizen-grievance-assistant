# CivicConnect AI Redis dashboard benchmark (local-only)
# Uses login credentials interactively and does not print or save the password/cookie.
$ErrorActionPreference = 'Stop'
$BaseUrl = Read-Host 'API base URL (default http://localhost:4000)'
if ([string]::IsNullOrWhiteSpace($BaseUrl)) { $BaseUrl = 'http://localhost:4000' }
$BaseUrl = $BaseUrl.TrimEnd('/')
$email = Read-Host 'CivicConnect login email'
$securePassword = Read-Host 'Password' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try { $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
try {
  $loginBody = @{ email = $email; password = $password } | ConvertTo-Json
  $null = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method Post -ContentType 'application/json' -Body $loginBody -WebSession $session
} catch {
  Write-Host "Login failed: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
} finally { $password = $null; $loginBody = $null }
$endpoint = "$BaseUrl/api/dashboard/summary"
function Measure-Request {
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  try { $null = Invoke-RestMethod -Uri $endpoint -Method Get -WebSession $session }
  catch { throw "Dashboard request failed: $($_.Exception.Message)" }
  $sw.Stop(); return $sw.Elapsed.TotalMilliseconds
}
Write-Host "`nDashboard summary endpoint: $endpoint" -ForegroundColor Cyan
Write-Host 'Measuring one initial request (cold/possibly miss)...'
$cold = Measure-Request
Write-Host ('Initial request: {0:N2} ms' -f $cold)
$warm = @()
Write-Host 'Measuring 10 subsequent requests...'
for ($i=1; $i -le 10; $i++) {
  $ms = Measure-Request
  $warm += $ms
  Write-Host ('Warm request {0}: {1:N2} ms' -f $i, $ms)
  Start-Sleep -Milliseconds 150
}
$sorted = @($warm | Sort-Object)
$avg = ($warm | Measure-Object -Average).Average
$median = if ($sorted.Count % 2 -eq 1) { $sorted[[int][Math]::Floor($sorted.Count/2)] } else { ($sorted[$sorted.Count/2-1] + $sorted[$sorted.Count/2]) / 2 }
$min = ($warm | Measure-Object -Minimum).Minimum
$max = ($warm | Measure-Object -Maximum).Maximum
$improvement = if ($avg -gt 0) { (($cold - $avg) / $cold) * 100 } else { 0 }
Write-Host "`n===== RESULTS =====" -ForegroundColor Green
Write-Host ('Initial request: {0:N2} ms' -f $cold)
Write-Host ('Warm average (10): {0:N2} ms' -f $avg)
Write-Host ('Warm median: {0:N2} ms' -f $median)
Write-Host ('Warm minimum: {0:N2} ms' -f $min)
Write-Host ('Warm maximum: {0:N2} ms' -f $max)
Write-Host ('Initial vs warm-average difference: {0:N1}% (indicative only)' -f $improvement)
Write-Host 'Note: this is a small local sample, not a rigorous load test. Initial request may itself have been cached.' -ForegroundColor Yellow
