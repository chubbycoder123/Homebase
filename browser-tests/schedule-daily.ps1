# Sets up (or removes) the Windows scheduled task that runs `npm run daily` the first time you sign
# in to or unlock the laptop each day, plus 8 AM in case the laptop stays unlocked. The script
# itself skips any run after the first one that day. It runs hidden and writes its output to
# test-reports\daily-log.txt.
#
#   powershell -ExecutionPolicy Bypass -File browser-tests\schedule-daily.ps1           (set up)
#   powershell -ExecutionPolicy Bypass -File browser-tests\schedule-daily.ps1 -Remove   (remove)

param([switch]$Remove)

$name = "Homebase daily tests"
if ($Remove) {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
  Write-Output "Removed the scheduled task '$name'."
  exit 0
}

$project = Split-Path -Parent $PSScriptRoot
$user = "$env:USERDOMAIN\$env:USERNAME"
$command = "Set-Location -LiteralPath '$project'; New-Item -ItemType Directory -Force test-reports | Out-Null; npm run daily *> test-reports\daily-log.txt"
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -Command `"$command`""

$atSignIn = New-ScheduledTaskTrigger -AtLogOn -User $user
$atEight = New-ScheduledTaskTrigger -Daily -At 8am
# "When the workstation is unlocked" (waking from sleep usually means unlocking).
$unlockClass = Get-CimClass -Namespace Root/Microsoft/Windows/TaskScheduler -ClassName MSFT_TaskSessionStateChangeTrigger
$atUnlock = New-CimInstance -CimClass $unlockClass -ClientOnly -Property @{ StateChange = 8; UserId = $user; Enabled = $true }

# Waits a minute after sign-in so the laptop has its network; runs late if a time was missed;
# only with internet; never longer than 30 minutes.
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$atSignIn.Delay = "PT1M"
$atUnlock.Delay = "PT1M"

Register-ScheduledTask -TaskName $name -Action $action -Trigger @($atSignIn, $atUnlock, $atEight) -Settings $settings -Description "Runs Homebase's browser tests once a day and sends the result to Health. Remove with browser-tests\schedule-daily.ps1 -Remove." -Force | Out-Null
Write-Output "Set up '$name': runs npm run daily at sign-in, unlock, and 8 AM, at most once a day."
