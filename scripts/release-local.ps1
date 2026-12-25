param(
  [string]$Tag,
  [string]$Repo = "956zs/vrc-asset-manager",
  [string]$PrivateKeyPath = "$env:USERPROFILE\.tauri\vrc-asset-manager.key",
  [string]$PrivateKeyPassword,
  [string]$Notes,
  [switch]$SkipBuild,
  [switch]$Clobber
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Fail($Message) {
  throw "[release-local] $Message"
}

function Invoke-Step($Command, $Arguments) {
  Write-Host ">> $Command $($Arguments -join ' ')" -ForegroundColor Cyan
  & $Command @Arguments
  if ($LASTEXITCODE -ne 0) {
    Fail "Command failed: $Command $($Arguments -join ' ')"
  }
}

function Resolve-Gh {
  $cmd = Get-Command gh -ErrorAction SilentlyContinue
  if ($cmd) {
    return $cmd.Source
  }

  $candidates = @(
    "C:\Program Files\GitHub CLI\gh.exe",
    "C:\Program Files (x86)\GitHub CLI\gh.exe",
    "$env:LOCALAPPDATA\GitHub CLI\gh.exe",
    "$env:LOCALAPPDATA\Programs\GitHub CLI\gh.exe"
  )

  foreach ($candidate in $candidates) {
    if (Test-Path $candidate) {
      return $candidate
    }
  }

  Fail "GitHub CLI was not found. Install gh or add it to PATH."
}

function Read-Json($Path) {
  # Windows PowerShell reads a file without a BOM in the code page of the system.
  return Get-Content $Path -Raw -Encoding UTF8 | ConvertFrom-Json
}

function Write-JsonNoBom($Path, $Value) {
  $json = $Value | ConvertTo-Json -Depth 10
  $encoding = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $json, $encoding)
}

function Get-GitHubReleaseAssetName($Name) {
  # ponytail: GitHub release assets in this repo normalize spaces to dots; query release assets if naming changes.
  return $Name -replace '\s+', '.'
}

function Get-RemoteTagCommit($Tag) {
  # An annotated tag has a second line, "^{}", with the commit it stands for.
  $lines = @(git ls-remote origin "refs/tags/$Tag" "refs/tags/$Tag^{}")
  if ($LASTEXITCODE -ne 0) {
    Fail "Could not read the tags of origin."
  }

  if ($lines.Count -eq 0) {
    return $null
  }

  return ($lines[-1] -split '\s+')[0]
}

function Assert-TagIsHead($Name, $Commit, $Head) {
  if ($Commit -ne $Head) {
    Fail "$Name points to $Commit, but this folder is at $Head. Check out the tag, or release a new version."
  }
}

function Test-ReleaseExists($Gh, $Tag, $Repo) {
  $previousErrorActionPreference = $ErrorActionPreference

  try {
    $ErrorActionPreference = "Continue"
    & $Gh release view $Tag --repo $Repo *> $null
    return $LASTEXITCODE -eq 0
  } finally {
    $ErrorActionPreference = $previousErrorActionPreference
  }
}

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

$gh = Resolve-Gh
Invoke-Step $gh @("auth", "status")

$package = Read-Json (Join-Path $RepoRoot "package.json")
$tauri = Read-Json (Join-Path $RepoRoot "src-tauri\tauri.conf.json")

$version = [string]$package.version
if (-not $Tag) {
  $Tag = "v$version"
}

Invoke-Step "powershell" @("-ExecutionPolicy", "Bypass", "-File", (Join-Path $RepoRoot "scripts\check-release-version.ps1"), "-Tag", $Tag)

$dirty = git status --porcelain
if ($dirty) {
  Fail "Working tree is not clean. Commit or stash changes before creating a release."
}

if ([string]::IsNullOrWhiteSpace($Notes)) {
  $notesPath = [System.IO.Path]::GetTempFileName()
  try {
    Invoke-Step "node" @((Join-Path $RepoRoot "scripts\release-notes.mjs"), $version, $notesPath)
    $Notes = [System.IO.File]::ReadAllText($notesPath)
  } finally {
    Remove-Item $notesPath
  }
}

$head = [string](git rev-parse HEAD)
$remoteTagCommit = Get-RemoteTagCommit $Tag
if ($remoteTagCommit) {
  Assert-TagIsHead "Tag $Tag on origin" $remoteTagCommit $head
}

$localTag = git tag --list $Tag
if ($localTag) {
  Assert-TagIsHead "Local tag $Tag" ([string](git rev-parse "$Tag^{commit}")) $head
}

if (-not $env:TAURI_SIGNING_PRIVATE_KEY) {
  $resolvedPrivateKeyPath = $null

  if ($env:TAURI_SIGNING_PRIVATE_KEY_PATH) {
    $resolvedPrivateKeyPath = $env:TAURI_SIGNING_PRIVATE_KEY_PATH
  } else {
    if (-not (Test-Path $PrivateKeyPath)) {
      Fail "Signing key was not found: $PrivateKeyPath"
    }

    $resolvedPrivateKeyPath = (Resolve-Path $PrivateKeyPath).Path
    $env:TAURI_SIGNING_PRIVATE_KEY_PATH = $resolvedPrivateKeyPath
  }

  if (-not (Test-Path $resolvedPrivateKeyPath)) {
    Fail "Signing key path was set but the file was not found: $resolvedPrivateKeyPath"
  }

  $env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content $resolvedPrivateKeyPath -Raw).Trim()
  if ([string]::IsNullOrWhiteSpace($env:TAURI_SIGNING_PRIVATE_KEY)) {
    Fail "Signing key file is empty: $resolvedPrivateKeyPath"
  }
}

if ($PSBoundParameters.ContainsKey("PrivateKeyPassword")) {
  $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = $PrivateKeyPassword
} elseif ($null -eq $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD) {
  $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""
}

$releaseExists = Test-ReleaseExists $gh $Tag $Repo
if ($releaseExists -and -not $Clobber) {
  Fail "Release $Tag already exists. Re-run with -Clobber to replace matching assets, or delete the draft release and re-run. Use -SkipBuild if the local installer is already built."
}

if (-not $SkipBuild) {
  Invoke-Step "npm" @("run", "tauri", "build", "--", "--bundles", "nsis")
}

$bundleDir = Join-Path $RepoRoot "src-tauri\target\release\bundle\nsis"
if (-not (Test-Path $bundleDir)) {
  Fail "NSIS bundle directory was not found: $bundleDir"
}

$installer = Get-ChildItem -Path $bundleDir -Filter "*.exe" |
  Where-Object { $_.Name -like "*$version*" -and $_.Name -like "*setup.exe" } |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1

if (-not $installer) {
  Fail "Could not find an NSIS installer for version $version in $bundleDir."
}

$signaturePath = "$($installer.FullName).sig"
if (-not (Test-Path $signaturePath)) {
  Fail "Could not find installer signature: $signaturePath"
}

$signature = (Get-Content $signaturePath -Raw).Trim()
$encodedInstallerName = [System.Uri]::EscapeDataString((Get-GitHubReleaseAssetName $installer.Name))
$downloadUrl = "https://github.com/$Repo/releases/download/$Tag/$encodedInstallerName"
$latestJsonPath = Join-Path $bundleDir "latest.json"

$latest = [ordered]@{
  version = $version
  notes = $Notes
  pub_date = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  platforms = [ordered]@{
    "windows-x86_64" = [ordered]@{
      signature = $signature
      url = $downloadUrl
    }
  }
}

Write-JsonNoBom $latestJsonPath $latest

$isPrerelease = $Tag -match '^v\d+\.\d+\.\d+-'
$assetPaths = @($installer.FullName, $signaturePath, $latestJsonPath)

Invoke-Step "powershell" @(
  "-ExecutionPolicy",
  "Bypass",
  "-File",
  (Join-Path $RepoRoot "scripts\check-release-version.ps1"),
  "-Tag",
  $Tag,
  "-Artifacts",
  "-Repo",
  $Repo,
  "-BundleDir",
  $bundleDir,
  "-InstallerPath",
  $installer.FullName,
  "-LatestJsonPath",
  $latestJsonPath
)

if (-not $remoteTagCommit) {
  if (-not $localTag) {
    Invoke-Step "git" @("tag", $Tag)
  }

  Invoke-Step "git" @("push", "origin", "refs/tags/$Tag")
}

if ($releaseExists) {
  if (-not $Clobber) {
    Fail "Release $Tag already exists. Re-run with -Clobber to replace assets."
  }

  Invoke-Step $gh (@("release", "upload", $Tag) + $assetPaths + @("--repo", $Repo, "--clobber"))
} else {
  $notesPath = Join-Path $bundleDir "release-notes.txt"
  [System.IO.File]::WriteAllText($notesPath, $Notes, (New-Object System.Text.UTF8Encoding $false))

  $args = @(
    "release", "create", $Tag
  ) + $assetPaths + @(
    "--repo", $Repo,
    "--draft",
    "--verify-tag",
    "--title", "$($tauri.productName) $Tag",
    "--notes-file", $notesPath
  )

  if ($isPrerelease) {
    $args += @("--prerelease", "--latest=false")
  }

  Invoke-Step $gh $args
}

Write-Host ""
Write-Host "Local draft release is ready:" -ForegroundColor Green
Write-Host "  Tag: $Tag"
Write-Host "  Installer: $($installer.FullName)"
Write-Host "  Updater JSON: $latestJsonPath"
Write-Host "  Release: https://github.com/$Repo/releases/tag/$Tag"
