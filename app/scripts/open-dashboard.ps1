param(
    [int]$Port = 7100,
    [switch]$SmokeTest
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$appDir = Split-Path -Parent $PSScriptRoot
$url = "http://127.0.0.1:$Port/"
$server = $null

function Test-Dashboard {
    try {
        $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
        return $response.StatusCode -eq 200 -and $response.Content -match '<div id="root"></div>'
    }
    catch {
        return $false
    }
}

function Open-DashboardBrowser {
    $browserInfo = New-Object System.Diagnostics.ProcessStartInfo
    $browserInfo.FileName = $url
    $browserInfo.UseShellExecute = $true
    [void][System.Diagnostics.Process]::Start($browserInfo)
}

try {
    if (Test-Dashboard) {
        Write-Host 'The dividend dashboard is already running.'
        if (-not $SmokeTest) {
            Open-DashboardBrowser
        }
        exit 0
    }

    $node = (Get-Command node -ErrorAction Stop).Source
    $vite = Join-Path $appDir 'node_modules\vite\bin\vite.js'
    if (-not (Test-Path $vite)) {
        throw 'Web dependencies are missing. Keep the app and node_modules folders intact.'
    }

    $serverInfo = New-Object System.Diagnostics.ProcessStartInfo
    $serverInfo.FileName = $node
    $serverInfo.Arguments = "`"$vite`" --host 127.0.0.1 --port $Port --strictPort"
    $serverInfo.WorkingDirectory = $appDir
    $serverInfo.UseShellExecute = $false
    $serverInfo.CreateNoWindow = $true
    $server = [System.Diagnostics.Process]::Start($serverInfo)

    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        if ($server.HasExited) {
            throw "The local server exited with code $($server.ExitCode). Port $Port may be occupied."
        }
        if (Test-Dashboard) {
            $ready = $true
            break
        }
        Start-Sleep -Milliseconds 500
    }
    if (-not $ready) {
        throw 'The local server did not start in time. Close the conflicting program and retry.'
    }

    if ($SmokeTest) {
        Write-Host "SMOKE_TEST_OK $url"
        exit 0
    }

    Open-DashboardBrowser
    Write-Host ''
    Write-Host 'The dividend dashboard is open in your browser.'
    Write-Host 'Keep this window open to keep the live data service running.'
    Write-Host 'Close this window or press Ctrl+C to stop the service.'
    Write-Host ''

    while (-not $server.HasExited) {
        Start-Sleep -Seconds 2
    }
}
finally {
    if ($server -and -not $server.HasExited) {
        $server.Kill()
        $server.WaitForExit()
    }
}
