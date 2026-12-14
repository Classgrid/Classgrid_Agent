param(
  [string]$Title = "",
  [string]$Body = "",
  # The app the notification comes from: its ID in Windows, and the name and logo Windows shows with it. Classgrid Code
  # is "Classgrid.ClassgridCode" (its own Windows ID, classgrid-editor/brand.sh); the Classgrid extension in another
  # editor (VS Code, Cursor...) sends "Classgrid.Extension" / "Classgrid" (classgrid-editor/extension/extension.js).
  [string]$AppId = "Classgrid.ClassgridCode",
  [string]$AppName = "Classgrid Code",
  # The logo beside the name (a .png or .ico on this computer)
  [string]$Icon = "",
  # Play Windows' notification sound with it
  [switch]$Sound,
  # Only Windows' notification sound, no notification (the window is already in front)
  [switch]$SoundOnly
)
$ErrorActionPreference = "SilentlyContinue"
if ($SoundOnly) {
  (New-Object System.Media.SoundPlayer "$env:WINDIR\Media\Windows Notify System Generic.wav").PlaySync()
  exit 0
}
$powershellId = "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe"
try {
  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
  [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
  # Windows shows a notification under an app's own name only when it knows the app's ID. Nothing told Windows this
  # one (the "Classgrid Code" Start menu icon carries no ID), so every notification was filed under "Windows
  # PowerShell" (owner, 2026-12-14). The ID is written here, for this user only, with its name and logo: the way
  # Windows gives a program without an installer package its place in the notification list.
  $key = "Registry::HKEY_CURRENT_USER\Software\Classes\AppUserModelId\$AppId"
  try {
    if (-not (Test-Path -LiteralPath $key)) { New-Item -Path $key -Force | Out-Null }
    $now = Get-ItemProperty -LiteralPath $key
    if ($AppName -and $now.DisplayName -ne $AppName) { New-ItemProperty -LiteralPath $key -Name "DisplayName" -Value $AppName -PropertyType String -Force | Out-Null }
    if ($Icon -and (Test-Path -LiteralPath $Icon) -and $now.IconUri -ne $Icon) { New-ItemProperty -LiteralPath $key -Name "IconUri" -Value $Icon -PropertyType String -Force | Out-Null }
  } catch { }
  $known = Test-Path -LiteralPath $key
  if (-not $known) { $known = [bool](Get-StartApps | Where-Object { $_.AppID -eq $AppId }) }
  # (PowerShell's own ID only if Windows still does not know the app: a notification under the wrong name is better
  # than none)
  if (-not $known) { $AppId = $powershellId }
  $t = [System.Security.SecurityElement]::Escape($Title)
  $b = [System.Security.SecurityElement]::Escape($Body)
  $audio = if ($Sound) { "<audio src='ms-winsoundevent:Notification.Default'/>" } else { "<audio silent='true'/>" }
  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
  $xml.LoadXml("<toast><visual><binding template='ToastGeneric'><text>$t</text><text>$b</text></binding></visual>$audio</toast>")
  $toast = New-Object Windows.UI.Notifications.ToastNotification $xml
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($AppId).Show($toast)
} catch { }
