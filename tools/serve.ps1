# Serves the ready-made app in ..\dist on this computer only. Nothing is installed or changed.
# Used by start-dojo.bat when Node is not installed. Works with the PowerShell built into Windows.
$ErrorActionPreference = 'Stop'

# The port must not change: the browser keeps the training data per address.
$port = 4180
$url = 'http://localhost:' + $port + '/'
$root = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($PSScriptRoot, '..', 'dist'))
$index = [System.IO.Path]::Combine($root, 'index.html')

$types = @{
  '.html' = 'text/html; charset=utf-8'
  '.js' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.webmanifest' = 'application/manifest+json; charset=utf-8'
  '.wasm' = 'application/wasm'
  '.png' = 'image/png'
  '.svg' = 'image/svg+xml'
  '.mp3' = 'audio/mpeg'
  '.woff2' = 'font/woff2'
  '.txt' = 'text/plain; charset=utf-8'
}

if (-not [System.IO.File]::Exists($index)) {
  Write-Host 'The "dist" folder is missing. Run: npm install, then: npm run build'
  exit 1
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($url)
try {
  $listener.Start()
}
catch {
  # Already running in another window? Then just open it.
  $running = $false
  try {
    $answer = Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 -Uri ($url + 'manifest.webmanifest')
    $running = ($answer.StatusCode -eq 200)
  }
  catch { }
  if ($running) {
    Start-Process $url
    exit 0
  }
  Write-Host ('Could not start on port ' + $port + ': ' + $_.Exception.Message)
  exit 1
}

Write-Host ''
Write-Host ('  Luffy Chess is running:  ' + $url)
Write-Host ''
Write-Host '  Keep this window open while you train.'
Write-Host '  After installing the app from the browser, you can close it.'
Write-Host ''
Start-Process $url

while ($listener.IsListening) {
  $context = $listener.GetContext()
  $response = $context.Response
  try {
    $path = [System.Uri]::UnescapeDataString($context.Request.Url.AbsolutePath).TrimStart('/')
    $file = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($root, $path))
    $inside = $file.StartsWith($root + '\', [System.StringComparison]::OrdinalIgnoreCase)
    $found = $inside -and [System.IO.File]::Exists($file)

    # Pages such as /play live inside the app; a missing real file is an error.
    if ((-not $found) -and ([System.IO.Path]::GetExtension($path) -eq '')) {
      $file = $index
      $found = $true
    }

    if ($found) {
      $type = $types[[System.IO.Path]::GetExtension($file).ToLowerInvariant()]
      if (-not $type) { $type = 'application/octet-stream' }
      $bytes = [System.IO.File]::ReadAllBytes($file)
      $response.ContentType = $type
      $response.AddHeader('Cache-Control', 'no-cache')
      $response.ContentLength64 = $bytes.Length
      if ($context.Request.HttpMethod -ne 'HEAD') {
        $response.OutputStream.Write($bytes, 0, $bytes.Length)
      }
    }
    else {
      $response.StatusCode = 404
    }
  }
  catch {
    # The browser closed the connection early. The next request is served as usual.
  }
  finally {
    try { $response.Close() } catch { }
  }
}
