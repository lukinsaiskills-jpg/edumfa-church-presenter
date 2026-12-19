# Church presenter - tiny local web server (Windows fallback when Python is absent).
# Serves this folder at http://localhost:8765 only (never the network), so the
# microphone, output-window sync, camera, OBS and AI features work locally.
# Started by START-WINDOWS.bat; you do not need to run this file yourself.
param([int]$Port = 8765)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
if (-not $root) { $root = (Get-Location).Path }
$rootFull = [System.IO.Path]::GetFullPath($root)
$url = "http://localhost:$Port/"

$mime = @{
    '.html' = 'text/html; charset=utf-8'
    '.htm'  = 'text/html; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.js'   = 'text/javascript; charset=utf-8'
    '.mjs'  = 'text/javascript; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.txt'  = 'text/plain; charset=utf-8'
    '.md'   = 'text/plain; charset=utf-8'
    '.png'  = 'image/png'
    '.jpg'  = 'image/jpeg'
    '.jpeg' = 'image/jpeg'
    '.gif'  = 'image/gif'
    '.webp' = 'image/webp'
    '.svg'  = 'image/svg+xml'
    '.ico'  = 'image/x-icon'
    '.mp4'  = 'video/mp4'
    '.webm' = 'video/webm'
    '.mp3'  = 'audio/mpeg'
    '.wav'  = 'audio/wav'
    '.ogg'  = 'audio/ogg'
    '.woff' = 'font/woff'
    '.woff2'= 'font/woff2'
}

function Resolve-File([string]$urlPath) {
    # Returns the full path of the file to serve, or $null. Blocks ".." escapes
    # and never lists a directory ("/" and folders map to their index.html).
    try { $rel = [System.Uri]::UnescapeDataString($urlPath) } catch { return $null }
    $rel = $rel.Replace('/', [System.IO.Path]::DirectorySeparatorChar).TrimStart('\', '/')
    if (-not $rel) { $rel = 'index.html' }
    $full = [System.IO.Path]::GetFullPath((Join-Path $rootFull $rel))
    if (-not $full.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) { return $null }
    if ([System.IO.Directory]::Exists($full)) {
        $full = Join-Path $full 'index.html'
    }
    if ([System.IO.File]::Exists($full)) { return $full }
    return $null
}

function Get-Mime([string]$path) {
    $ext = [System.IO.Path]::GetExtension($path).ToLowerInvariant()
    if ($mime.ContainsKey($ext)) { return $mime[$ext] }
    return 'application/octet-stream'
}

function Show-Banner {
    Write-Host ''
    Write-Host 'Church presenter is running on this computer at:'
    Write-Host "    $url"
    Write-Host ''
    Write-Host 'Your browser should open there now. If it does not, open Chrome or'
    Write-Host 'Edge and type that address yourself.'
    Write-Host ''
    Write-Host 'Keep this window open while you use the app.'
    Write-Host 'Close this window (or press Ctrl+C) when you are finished.'
    Write-Host ''
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($url)
try {
    $listener.Start()
} catch {
    # Port already in use, or http.sys refused (some Windows setups need a
    # one-time admin reservation for HttpListener). Fall back to a plain
    # TcpListener server bound to 127.0.0.1, which needs no reservation.
    $tcp = $null
    try {
        $tcp = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
        $tcp.Start()
    } catch {
        Write-Host "Could not start: port $Port is already in use on this computer."
        Write-Host 'Another copy of the app (or another program) is probably already'
        Write-Host "running. Try opening $url in your browser - if the Church"
        Write-Host 'presenter appears, just use that tab. Otherwise close the other'
        Write-Host 'program and double-click START-WINDOWS.bat again.'
        exit 1
    }
    Show-Banner
    Start-Process $url
    while ($true) {
        $client = $tcp.AcceptTcpClient()
        try {
            $stream = $client.GetStream()
            $stream.ReadTimeout = 10000
            $reader = New-Object System.IO.StreamReader($stream)
            $requestLine = $reader.ReadLine()
            while ($true) { $h = $reader.ReadLine(); if (-not $h) { break } }
            $path = '/'
            $method = 'GET'
            if ($requestLine -match '^(\S+)\s+(\S+)') { $method = $Matches[1]; $path = ($Matches[2] -split '\?')[0] }
            $file = Resolve-File $path
            if ($file) {
                $bytes = [System.IO.File]::ReadAllBytes($file)
                $head = "HTTP/1.1 200 OK`r`nContent-Type: $(Get-Mime $file)`r`nContent-Length: $($bytes.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
                $headBytes = [System.Text.Encoding]::ASCII.GetBytes($head)
                $stream.Write($headBytes, 0, $headBytes.Length)
                if ($method -ne 'HEAD') { $stream.Write($bytes, 0, $bytes.Length) }
            } else {
                $body = [System.Text.Encoding]::UTF8.GetBytes('Not found')
                $head = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n"
                $headBytes = [System.Text.Encoding]::ASCII.GetBytes($head)
                $stream.Write($headBytes, 0, $headBytes.Length)
                if ($method -ne 'HEAD') { $stream.Write($body, 0, $body.Length) }
            }
            $stream.Flush()
        } catch {
            # A browser closing a connection early is normal; keep serving.
        } finally {
            $client.Close()
        }
    }
}

Show-Banner
Start-Process $url
try {
    while ($listener.IsListening) {
        $ctx = $listener.GetContext()
        try {
            $file = Resolve-File $ctx.Request.Url.AbsolutePath
            if ($file) {
                $bytes = [System.IO.File]::ReadAllBytes($file)
                $ctx.Response.StatusCode = 200
                $ctx.Response.ContentType = Get-Mime $file
                $ctx.Response.Headers['Cache-Control'] = 'no-cache'
                $ctx.Response.ContentLength64 = $bytes.Length
                if ($ctx.Request.HttpMethod -ne 'HEAD') {
                    $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
                }
            } else {
                $body = [System.Text.Encoding]::UTF8.GetBytes('Not found')
                $ctx.Response.StatusCode = 404
                $ctx.Response.ContentType = 'text/plain; charset=utf-8'
                $ctx.Response.ContentLength64 = $body.Length
                $ctx.Response.OutputStream.Write($body, 0, $body.Length)
            }
        } catch {
            # A browser closing a connection early is normal; keep serving.
        } finally {
            try { $ctx.Response.OutputStream.Close() } catch {}
        }
    }
} finally {
    $listener.Stop()
    $listener.Close()
}
