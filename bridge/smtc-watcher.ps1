# Windows SMTC Now-Playing watcher & media control bridge (Zero dependencies, Windows 10/11 built-in WinRT)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function AwaitOp($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    return $netTask.Result
}

function Get-FriendlySource([string]$aumid) {
    if ([string]::IsNullOrWhiteSpace($aumid)) { return 'Media' }
    $low = $aumid.ToLowerInvariant()
    if ($low -like '*spotify*') { return 'Spotify' }
    if ($low -like '*jiosaavn*' -or $low -like '*saavn*') { return 'JioSaavn' }
    if ($low -like '*applemusic*' -or $low -like '*itunes*') { return 'Apple Music' }
    if ($low -like '*vlc*') { return 'VLC' }
    if ($low -like '*music.youtube*' -or $low -like '*youtubemusic*') { return 'YouTube Music' }
    if ($low -like '*youtube*') { return 'YouTube' }
    if ($low -like '*chrome*') { return 'Chrome' }
    if ($low -like '*msedge*' -or $low -like '*edge*') { return 'Edge' }
    if ($low -like '*firefox*') { return 'Firefox' }
    if ($low -like '*brave*') { return 'Brave' }
    return 'Media'
}

function Is-MusicApp([string]$aumid) {
    if ([string]::IsNullOrWhiteSpace($aumid)) { return $false }
    $low = $aumid.ToLowerInvariant()
    return ($low -like '*spotify*' -or $low -like '*jiosaavn*' -or $low -like '*saavn*' -or $low -like '*applemusic*' -or $low -like '*itunes*' -or $low -like '*music.youtube*' -or $low -like '*youtubemusic*' -or $low -like '*vlc*' -or $low -like '*tidal*' -or $low -like '*deezer*')
}

function Read-ThumbnailDataUrl($thumbRef) {
    if ($null -eq $thumbRef) { return $null }
    try {
        $winrtStream = AwaitOp ($thumbRef.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        if ($null -eq $winrtStream -or $winrtStream.Size -eq 0 -or $winrtStream.Size -gt 2097152) { return $null }
        $netStream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($winrtStream)
        $ms = New-Object System.IO.MemoryStream
        $netStream.CopyTo($ms)
        $bytes = $ms.ToArray()
        $contentType = if ([string]::IsNullOrWhiteSpace($winrtStream.ContentType)) { 'image/jpeg' } else { $winrtStream.ContentType }
        $ms.Dispose()
        $netStream.Dispose()
        $winrtStream.Dispose()
        if ($bytes.Length -eq 0) { return $null }
        return "data:$contentType;base64,$([Convert]::ToBase64String($bytes))"
    } catch {
        [Console]::Error.WriteLine("THUMB_ERR: $($_.Exception.Message)")
        return $null
    }
}

function Pick-BestSession($manager) {
    try {
        $sessions = $manager.GetSessions()
        $playingMusic = $null
        $playingOther = $null
        $pausedMusic = $null
        $pausedShort = $null
        foreach ($s in $sessions) {
            if ($null -eq $s) { continue }
            $aumid = [string]$s.SourceAppUserModelId
            $isMusic = Is-MusicApp $aumid
            $pb = $s.GetPlaybackInfo()
            $isPlaying = ($null -ne $pb -and $pb.PlaybackStatus.ToString() -eq 'Playing')
            $tl = $s.GetTimelineProperties()
            $durMs = if ($null -ne $tl) { [int64][math]::Max(0, $tl.EndTime.TotalMilliseconds) } else { 0 }
            $isLongVideo = (-not $isMusic -and $durMs -gt 1200000)

            if ($isPlaying) {
                if ($isMusic) { $playingMusic = $s; break }
                if (-not $isLongVideo -and $null -eq $playingOther) { $playingOther = $s }
            } else {
                if ($isMusic -and $null -eq $pausedMusic) { $pausedMusic = $s }
                elseif (-not $isLongVideo -and $null -eq $pausedShort) { $pausedShort = $s }
            }
        }
        if ($null -ne $playingMusic) { return $playingMusic }
        if ($null -ne $playingOther) { return $playingOther }
        if ($null -ne $pausedMusic) { return $pausedMusic }
        return $pausedShort
    } catch {
        [Console]::Error.WriteLine("PICK_ERR: $($_.Exception.Message)")
        return $null
    }
}

$cmdQueue = New-Object System.Collections.Concurrent.ConcurrentQueue[string]
$runspace = [runspacefactory]::CreateRunspace()
$runspace.Open()
$psReader = [powershell]::Create()
$psReader.Runspace = $runspace
[void]$psReader.AddScript({
    param($queue)
    while ($true) {
        $line = [Console]::In.ReadLine()
        if ($null -eq $line) { break }
        $queue.Enqueue($line)
    }
}).AddArgument($cmdQueue)
$asyncReader = $psReader.BeginInvoke()

$manager = AwaitOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$lastTrackKey = ''
$cachedThumb = $null
$lastPayloadHash = ''
$pollCount = 0

while ($true) {
    $session = Pick-BestSession $manager

    $cmd = $null
    while ($cmdQueue.TryDequeue([ref]$cmd)) {
        if ($null -ne $session -and -not [string]::IsNullOrWhiteSpace($cmd)) {
            $trimmed = $cmd.Trim()
            try {
                if ($trimmed -eq 'toggle') {
                    [void](AwaitOp ($session.TryTogglePlayPauseAsync()) ([bool]))
                } elseif ($trimmed -eq 'play') {
                    [void](AwaitOp ($session.TryPlayAsync()) ([bool]))
                } elseif ($trimmed -eq 'pause') {
                    [void](AwaitOp ($session.TryPauseAsync()) ([bool]))
                } elseif ($trimmed -eq 'next') {
                    [void](AwaitOp ($session.TrySkipNextAsync()) ([bool]))
                } elseif ($trimmed -eq 'prev') {
                    [void](AwaitOp ($session.TrySkipPreviousAsync()) ([bool]))
                } elseif ($trimmed.StartsWith('seek:')) {
                    $ms = [int64]($trimmed.Substring(5))
                    $ticks = $ms * 10000
                    [void](AwaitOp ($session.TryChangePlaybackPositionAsync($ticks)) ([bool]))
                }
            } catch {
                [Console]::Error.WriteLine("CMD_ERR: $($_.Exception.Message)")
            }
        }
    }

    $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if ($null -eq $session) {
        $payload = [ordered]@{
            hasActiveSession = $false
            source = ''
            aumid = ''
            title = ''
            artist = ''
            album = ''
            status = 'Stopped'
            positionMs = 0
            durationMs = 0
            updatedAtMs = $nowMs
            trackChanged = ($lastTrackKey -ne '')
            artworkDataUrl = $null
        }
        $lastTrackKey = ''
        $cachedThumb = $null
        $json = $payload | ConvertTo-Json -Compress
        if ($lastPayloadHash -ne 'NONE' -or ($pollCount % 6 -eq 0)) {
            [Console]::Out.WriteLine($json)
            [Console]::Out.Flush()
            $lastPayloadHash = 'NONE'
        }
    } else {
        try {
            $props = AwaitOp ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
            $pb = $session.GetPlaybackInfo()
            $tl = $session.GetTimelineProperties()
            $aumid = [string]$session.SourceAppUserModelId
            $title = [string]$props.Title
            $artist = [string]$props.Artist
            $album = [string]$props.AlbumTitle
            $status = if ($null -ne $pb) { $pb.PlaybackStatus.ToString() } else { 'Stopped' }
            $posMs = if ($null -ne $tl) { [int64][math]::Max(0, $tl.Position.TotalMilliseconds) } else { 0 }
            $durMs = if ($null -ne $tl) { [int64][math]::Max(0, $tl.EndTime.TotalMilliseconds) } else { 0 }
            $updMs = if ($null -ne $tl -and $tl.LastUpdatedTime.Year -gt 2000) {
                $tl.LastUpdatedTime.ToUnixTimeMilliseconds()
            } else {
                $nowMs
            }

            $trackKey = "$aumid|$title|$artist|$album"
            $trackChanged = $false
            if ($trackKey -ne $lastTrackKey) {
                $lastTrackKey = $trackKey
                $trackChanged = $true
                $cachedThumb = Read-ThumbnailDataUrl $props.Thumbnail
            } elseif ($null -eq $cachedThumb -and $pollCount % 8 -eq 0) {
                $cachedThumb = Read-ThumbnailDataUrl $props.Thumbnail
                if ($null -ne $cachedThumb) { $trackChanged = $true }
            }

            $payload = [ordered]@{
                hasActiveSession = (-not [string]::IsNullOrWhiteSpace($title))
                source = Get-FriendlySource $aumid
                aumid = $aumid
                title = $title
                artist = $artist
                album = $album
                status = $status
                positionMs = $posMs
                durationMs = $durMs
                updatedAtMs = $updMs
                trackChanged = $trackChanged
                artworkDataUrl = if ($trackChanged) { $cachedThumb } else { '__KEEP__' }
            }
            $sig = "$trackKey|$status|$([math]::Floor($posMs / 1000))|$durMs"
            if ($trackChanged -or $sig -ne $lastPayloadHash -or ($pollCount % 4 -eq 0)) {
                $json = $payload | ConvertTo-Json -Compress
                [Console]::Out.WriteLine($json)
                [Console]::Out.Flush()
                $lastPayloadHash = $sig
            }
        } catch {
            [Console]::Error.WriteLine("POLL_ERR: $($_.Exception.Message)")
        }
    }

    $pollCount++
    Start-Sleep -Milliseconds 350
}
