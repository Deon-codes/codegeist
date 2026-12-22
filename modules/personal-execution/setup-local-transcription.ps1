param(
  [string]$WhisperPath,
  [string]$FFmpegPath,
  [string]$ModelPath = (Join-Path $PSScriptRoot 'models\ggml-base.bin')
)

$ErrorActionPreference = 'Stop'

function Resolve-Executable([string]$Path, [string]$Name, [string]$ParameterName) {
  if ($Path) {
    if (Test-Path -LiteralPath $Path -PathType Leaf) {
      return (Resolve-Path -LiteralPath $Path).Path
    }
    $command = Get-Command $Path -ErrorAction SilentlyContinue
  } else {
    $command = Get-Command $Name -ErrorAction SilentlyContinue
  }
  if (-not $command) {
    throw "Cannot find $Name. Install/build it locally, then rerun with -$ParameterName <executable path>."
  }
  return $command.Source
}

$whisper = Resolve-Executable $WhisperPath 'whisper-cli' 'WhisperPath'
$ffmpeg = Resolve-Executable $FFmpegPath 'ffmpeg' 'FFmpegPath'
$model = [System.IO.Path]::GetFullPath($ModelPath)
$modelDirectory = Split-Path -Parent $model
New-Item -ItemType Directory -Force -Path $modelDirectory | Out-Null

if (-not (Test-Path -LiteralPath $model -PathType Leaf)) {
  $download = "$model.download"
  try {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin' -OutFile $download
    $actual = (Get-FileHash -LiteralPath $download -Algorithm SHA1).Hash.ToLowerInvariant()
    if ($actual -ne '465707469ff3a37a2b9b8d8f89f2f99de7299dac') {
      throw 'The downloaded multilingual base model failed its SHA-1 integrity check.'
    }
    Move-Item -LiteralPath $download -Destination $model
  } finally {
    if (Test-Path -LiteralPath $download) {
      Remove-Item -LiteralPath $download
    }
  }
}

$env:WHISPER_CPP_PATH = $whisper
$env:FFMPEG_PATH = $ffmpeg
$env:WHISPER_MODEL_PATH = $model
Write-Host 'Local transcription is configured for this PowerShell process.'
Write-Host "WHISPER_CPP_PATH=$env:WHISPER_CPP_PATH"
Write-Host "FFMPEG_PATH=$env:FFMPEG_PATH"
Write-Host "WHISPER_MODEL_PATH=$env:WHISPER_MODEL_PATH"
Write-Host 'Run npm start in this same PowerShell session. Audio stays on this machine.'
