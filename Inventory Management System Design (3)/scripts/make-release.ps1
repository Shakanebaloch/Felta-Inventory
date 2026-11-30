# scripts/make-release.ps1
# Builds a clean copy of Felta Inventory that is ready to hand to a client:
#
#   npm run release
#
# Result:  release\Felta-Inventory-<version>\   and   release\Felta-Inventory-<version>.zip
#
# It contains only what is needed to RUN Felta: the built app, the server, the launcher files and the guides.
# It deliberately leaves out this computer's database, its sign-in key, any backups, the source code and
# node_modules, so the client starts with an empty system and a key of their own (both are created on first run).

param(
  [string]$OutDir = (Join-Path (Split-Path -Parent $PSScriptRoot) 'release'),
  [switch]$NoZip
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$package = Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
$version = $package.version
$name = "Felta-Inventory-$version"
$target = Join-Path $OutDir $name

if (-not (Test-Path (Join-Path $root 'dist\index.html'))) {
  throw 'The app has not been built yet. Run "npm run release" (which builds first) or "npm run build".'
}

if (Test-Path $target) { Remove-Item $target -Recurse -Force }
New-Item -ItemType Directory -Force -Path $target | Out-Null

function Copy-Into([string]$Relative, [string]$To = $Relative) {
  $source = Join-Path $root $Relative
  if (-not (Test-Path $source)) { throw "Missing file: $Relative" }
  $dest = Join-Path $target $To
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dest) | Out-Null
  Copy-Item $source $dest -Recurse -Force
}

# The built app and the server (the test script stays behind)
Copy-Into 'dist'
Copy-Into 'server'
Remove-Item (Join-Path $target 'server\test_api.js') -Force -ErrorAction SilentlyContinue

# Database: only the layout and the tools. The data file and the sign-in key are created on the first start.
foreach ($f in 'schema.sql', 'seed.js', 'init_db.js', 'reset_password.js') { Copy-Into "database\$f" }

# Launcher, shortcuts, settings example and guides
foreach ($f in 'start-felta.bat', 'stop-felta.bat', 'install-shortcut.bat', 'remove-shortcuts.bat', '.env.example') { Copy-Into $f }
Copy-Into 'scripts\install-shortcuts.ps1'
Copy-Into 'scripts\felta.ico'
Copy-Into 'docs\USER-GUIDE.md'

# The client's README is the user-facing part only: the developer section and its links (to files that are not
# shipped, about tools the client does not have) are cut out.
$readme = [System.IO.File]::ReadAllText((Join-Path $root 'README.md'))
$readme = $readme -replace ' · \[Developer Notes\][^\r\n]*', ''
$readme = $readme -replace '(?m)^- \[For developers\]\(#for-developers\)\r?\n', ''
$readme = $readme -replace '(?s)\r?\n## For developers.*$', "`r`n"
if ($readme -match 'DEVELOPER\.md|npm run') { throw 'The developer section could not be removed from the README for the release.' }
[System.IO.File]::WriteAllText((Join-Path $target 'README.md'), $readme, (New-Object System.Text.UTF8Encoding($false)))

# The server's files are "ES modules", which Node only understands because package.json says so,
# so a (small) package.json is required. It lists no dependencies: the server needs none.
$minimal = [ordered]@{
  name    = $package.name
  version = $version
  private = $true
  type    = 'module'
  engines = [ordered]@{ node = '>=22.13' }
  scripts = [ordered]@{
    start                = 'node --disable-warning=ExperimentalWarning server/index.js'
    'db:reset-password'  = 'node database/reset_password.js'
  }
}
[System.IO.File]::WriteAllText((Join-Path $target 'package.json'), (($minimal | ConvertTo-Json -Depth 5) + "`r`n"), (New-Object System.Text.UTF8Encoding($false)))

# Safety check: nothing private may have slipped in
$forbidden = Get-ChildItem $target -Recurse -Force | Where-Object {
  $_.Name -like '*.db' -or $_.Name -like '*.db-wal' -or $_.Name -like '*.db-shm' -or $_.Name -eq '.jwt_secret' -or
  $_.Name -eq '.env' -or $_.Name -eq 'node_modules' -or $_.Name -eq 'backups' -or $_.Name -eq 'src' -or $_.Name -like '*.partial'
}
if ($forbidden) { throw "The release contains files that must not be shipped: $(($forbidden | ForEach-Object { $_.FullName }) -join ', ')" }

$fileCount = (Get-ChildItem $target -Recurse -File).Count
$sizeMB = [math]::Round(((Get-ChildItem $target -Recurse -File | Measure-Object Length -Sum).Sum) / 1MB, 1)
Write-Host "Release folder: $target  ($fileCount files, $sizeMB MB)"

if (-not $NoZip) {
  $zip = "$target.zip"
  if (Test-Path $zip) { Remove-Item $zip -Force }
  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem

  # Windows PowerShell's built-in zipping stores paths with backslashes, which breaks the zip format: Windows
  # Explorer copes, but unzip tools on other systems create oddly named files. So write each entry ourselves
  # with forward slashes, all inside one top-level folder.
  $stream = [System.IO.File]::Create($zip)
  $archive = New-Object System.IO.Compression.ZipArchive -ArgumentList $stream, ([System.IO.Compression.ZipArchiveMode]::Create)
  try {
    foreach ($file in (Get-ChildItem $target -Recurse -File -Force)) {
      $relative = $file.FullName.Substring($target.Length + 1).Replace('\', '/')
      [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, "$name/$relative", [System.IO.Compression.CompressionLevel]::Optimal)
    }
  } finally {
    $archive.Dispose()
    $stream.Dispose()
  }
  Write-Host "Zip file:       $zip  ($([math]::Round((Get-Item $zip).Length / 1MB, 1)) MB)"
}
Write-Host 'Done. Give the client the zip. They unzip it and double-click start-felta.bat.'
