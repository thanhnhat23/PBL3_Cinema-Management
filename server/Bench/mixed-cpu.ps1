# Run from a dedicated PowerShell process. Choose a mask for this machine's topology.
param(
    [Parameter(Mandatory)][long]$CpuMask,
    [Parameter(Mandatory)][string]$OutputPath
)
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT' -or $CpuMask -le 0) { throw 'Expected a positive Windows CPU mask.' }
if ($env:BENCH_API_AFFINITY) { throw 'Unset BENCH_API_AFFINITY before testing the entire stack.' }

$launcher = Get-Process -Id $PID
$original = $launcher.ProcessorAffinity
if (($CpuMask -band $original.ToInt64()) -ne $CpuMask) { throw 'Requested CPUs unavailable.' }
try {
    # Windows child processes inherit the mask, including Node, MySQL, Redis and .NET.
    $launcher.ProcessorAffinity = [IntPtr]$CpuMask
    node "$PSScriptRoot/run.mjs" --mixed $OutputPath
    if ($LASTEXITCODE -ne 0) { throw "Mixed benchmark failed with exit code $LASTEXITCODE." }
} finally {
    $launcher.ProcessorAffinity = $original
}
