import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

// Only fixed PowerShell source. The user's filename, captions and media bytes
// never become part of a command, and no audio leaves the loopback service.
const recognizer = String.raw`
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$installed = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() |
  Where-Object { $_.Culture.Name -eq "zh-CN" } | Select-Object -First 1
if ($null -eq $installed) { throw "NO_ZH_RECOGNIZER" }
$engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($installed)
try {
  $engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
  $engine.SetInputToWaveFile([IO.Path]::Combine($PWD.Path, "speech.wav"))
  $cues = @()
  # Continuous dictation avoids losing speech between synchronous recognitions.
  $id = [Guid]::NewGuid().ToString()
  $speech = $id + "-speech"
  $done = $id + "-done"
  Register-ObjectEvent -InputObject $engine -EventName SpeechRecognized -SourceIdentifier $speech | Out-Null
  Register-ObjectEvent -InputObject $engine -EventName RecognizeCompleted -SourceIdentifier $done | Out-Null
  $engine.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
  $completion = Wait-Event -SourceIdentifier $done -Timeout 170
  if ($null -eq $completion) { throw "ASR_TIMEOUT" }
  if ($completion.SourceEventArgs.Error) { throw $completion.SourceEventArgs.Error }
  foreach ($event in (Get-Event | Where-Object { $_.SourceIdentifier -eq $speech })) {
    $phrase = $event.SourceEventArgs.Result
    if ($null -eq $phrase.Audio -or [string]::IsNullOrWhiteSpace($phrase.Text)) { continue }
    $start = $phrase.Audio.AudioPosition.TotalSeconds
    $cues += [PSCustomObject]@{start=$start; end=($start + $phrase.Audio.Duration.TotalSeconds); text=$phrase.Text}
  }
  Unregister-Event -SourceIdentifier $speech
  Unregister-Event -SourceIdentifier $done
  ConvertTo-Json -Compress -Depth 4 -InputObject @{engine=$installed.Name; captions=$cues}
} finally {
  $engine.Dispose()
}
`;

export async function transcribe(req, res, dir) {
  const respond = (status, body) => res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  }).end(JSON.stringify(body));
  const size = Number(req.headers["content-length"]);
  if (!(size > 0 && size <= 300 * 1024 ** 2)) return respond(413, {error:"请选择 300 MB 以内的视频"});
  if (process.platform !== "win32") return respond(503, {error:"本地听写需要 Windows 中文语音识别，可改用 SRT 导入"});

  const options = { cwd: dir, windowsHide: true, timeout: 30000 };
  const local = ["-v", "error", "-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm"];
  let step = "读取视频";
  try {
    await writeFile(join(dir, "source"), req);
    const probe = await run("ffprobe", [...local, "-show_entries", "stream=codec_type:format=duration", "-of", "json", "source"], options);
    const {streams, format} = JSON.parse(probe.stdout);
    const duration = Number(format?.duration);
    if (!(duration > 0 && duration <= 301)) return respond(422, {error:"请使用 5 分钟以内的视频"});
    if (!streams?.some(s => s.codec_type === "audio")) return respond(422, {error:"原片没有音轨，可导入 SRT 或手动添加字幕"});

    step = "提取音轨";
    await run("ffmpeg", ["-nostdin", ...local, "-i", "source", "-map", "0:a:0", "-vn",
      "-t", "301", "-af", "aresample=16000:async=1:first_pts=0", "-ac", "1", "-c:a", "pcm_s16le", "speech.wav"], options);
    step = "识别中文语音";
    const {stdout} = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand",
      Buffer.from(recognizer, "utf16le").toString("base64")], {...options, timeout: 180000});
    const {engine, captions} = JSON.parse(stdout.replace(/^\uFEFF/, ""));
    let previousEnd = 0;
    const cues = [];
    for (const cue of captions) {
      const start = Math.max(previousEnd, Math.round(cue.start * 1000) / 1000);
      const end = Math.min(Math.floor(duration * 1000) / 1000, Math.round(cue.end * 1000) / 1000);
      if (end > start && cue.text.trim()) {
        cues.push({start, end, text:cue.text.trim()});
        previousEnd = end;
      }
    }
    if (!cues.length) return respond(422, {error:"未识别到普通话语句，请尝试导入字幕或手动添加"});
    return respond(200, {engine, captions:cues});
  } catch (err) {
    if (err.stderr?.includes("NO_ZH_RECOGNIZER")) return respond(503, {error:"未找到 Windows 简体中文语音包，请先安装或导入 SRT"});
    console.error("[transcribe]", step, err.code, err.signal);
    return respond(422, {error:step + (err.killed ? "超时，请使用更短的视频" : "失败，请检查本地 FFmpeg 和 Windows 中文识别器")});
  }
}
