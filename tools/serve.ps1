# Runs the app on this PC for testing: open http://localhost:8123 in Chrome.
# Run:  powershell -ExecutionPolicy Bypass -File tools\serve.ps1        (stop with Ctrl+C)
# Add -Log to print every file that is asked for.
param([int]$Port = 8123, [switch]$Log)
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$types = @{
    '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'
  '.mjs' = 'text/javascript; charset=utf-8'; '.wasm' = 'application/wasm'
    '.webmanifest' = 'application/manifest+json'; '.json' = 'application/json'; '.png' = 'image/png'
    '.svg' = 'image/svg+xml'; '.ico' = 'image/x-icon'; '.txt' = 'text/plain; charset=utf-8'
}
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Output "HoldOn is running at http://localhost:$Port  (Ctrl+C to stop)"
try {
    while ($listener.IsListening) {
        $ctx = $listener.GetContext()
        $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
        if ($path -eq '') { $path = 'index.html' }
        $file = [System.IO.Path]::GetFullPath((Join-Path $root $path))
        $res = $ctx.Response
        if ($Log) { Write-Output ("{0} {1}" -f (Get-Date -Format 'HH:mm:ss'), $ctx.Request.Url.PathAndQuery) }
        if ($file.StartsWith($root) -and (Test-Path $file -PathType Leaf) -and ($path -notmatch '(^|/)\.')) {
            $bytes = [System.IO.File]::ReadAllBytes($file)
            $ext = [System.IO.Path]::GetExtension($file).ToLower()
            $res.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' }
            $res.Headers.Add('Cache-Control', 'no-cache')
            $res.ContentLength64 = $bytes.Length
            $res.OutputStream.Write($bytes, 0, $bytes.Length)
        } else {
            $res.StatusCode = 404
        }
        $res.Close()
    }
} finally {
    $listener.Stop()
}
