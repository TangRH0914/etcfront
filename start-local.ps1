param([switch]$Stop)

$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$runtimeDir = Join-Path $projectRoot '.local-runtime'
$statePath = Join-Path $runtimeDir 'server.json'
$logPath = Join-Path $runtimeDir 'vite.log'
$vitePath = Join-Path $projectRoot 'node_modules\vite\bin\vite.js'

if ($Stop) {
    if (-not (Test-Path -LiteralPath $statePath)) {
        Write-Output 'The local server has no saved process.'
        exit 0
    }
    $savedState = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    $savedProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$($savedState.processId)"
    if ($savedProcess -and $savedProcess.CommandLine.Contains($vitePath)) {
        & taskkill.exe /PID $savedProcess.ProcessId /T /F
        if ($LASTEXITCODE -ne 0) { throw 'Could not stop the local server.' }
    }
    Remove-Item -LiteralPath $statePath
    Write-Output 'Local server stopped.'
    exit 0
}

if (-not (Test-Path -LiteralPath $vitePath)) {
    throw 'Dependencies are missing. Run npm ci in this project first.'
}

$existingServer = Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($vitePath) }
if (-not $existingServer) {
    $nodePath = (Get-Command node.exe -ErrorAction Stop).Source
    New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
    $commandProcessor = Join-Path ([System.Environment]::GetFolderPath('System')) 'cmd.exe'
    $commandLine = '"{0}" /d /s /c ""{1}" "{2}" --host 0.0.0.0 --port 5173 --strictPort > "{3}" 2>&1"' -f $commandProcessor, $nodePath, $vitePath, $logPath
    $startup = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
    $created = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine = $commandLine
        CurrentDirectory = $projectRoot
        ProcessStartupInformation = $startup
    }
    if ($created.ReturnValue -ne 0) {
        throw "Windows could not start the independent server (code $($created.ReturnValue))."
    }
    @{ processId = $created.ProcessId; startedAt = (Get-Date).ToString('o') } |
        ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8
}

$ready = $false
for ($attempt = 0; $attempt -lt 20; $attempt++) {
    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173/src/main.js' -TimeoutSec 2
        if ($response.StatusCode -eq 200) { $ready = $true; break }
    } catch {
        Start-Sleep -Milliseconds 500
    }
}
if (-not $ready) {
    if (Test-Path -LiteralPath $logPath) { Get-Content -LiteralPath $logPath -Tail 25 }
    throw 'Local server did not become ready. See .local-runtime\vite.log.'
}

Write-Output 'Local: http://127.0.0.1:5173/'
[System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) |
    Where-Object { $_.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork -and -not [System.Net.IPAddress]::IsLoopback($_) } |
    ForEach-Object { Write-Output "Network: http://$($_.IPAddressToString):5173/" }
Write-Output 'Running independently. This launcher can be closed.'
Write-Output 'To stop: start-local.cmd -Stop'
