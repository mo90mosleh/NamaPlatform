# Compatible with Windows PowerShell 5.1. Password entry is handled by Python getpass.
param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]] $ToolkitArguments
)
$ErrorActionPreference = 'Stop'
$toolkitFile = Join-Path $PSScriptRoot 'toolkit.py'
if (Get-Command py.exe -ErrorAction SilentlyContinue) {
    & py.exe -3 $toolkitFile @ToolkitArguments
} elseif (Get-Command python.exe -ErrorAction SilentlyContinue) {
    & python.exe $toolkitFile @ToolkitArguments
} else {
    throw 'Install Python 3.9 or later for this Windows account.'
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
