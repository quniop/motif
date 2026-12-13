import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { join } from "node:path";

const run = promisify(execFile);
const fail = message => { throw new Error(message, { cause: "input" }); };
const limit = 300 * 1024 ** 2;
const common = ["-v", "error", "-protocol_whitelist", "file"];
const tones = {
  original: "",
  warm: "colorbalance=rm=0.08:bm=-0.08:rh=0.04:bh=-0.04",
  mono: "hue=s=0",
};

// Raw uploads use the original plan header. Multipart uploads can carry a large
// UTF-8 plan (including captions) in a form field instead of an HTTP header.
async function readInput(req, dir) {
  const size = Number(req.headers["content-length"]);
  if (!(size > 0 && size <= limit + 1024 ** 2)) fail("素材总大小不能超过 300 MB");
  const contentType = req.headers["content-type"] || "";
  let planText = req.headers["x-motif-plan"];
  let source = req;
  const files = new Map();
  if (/^multipart\/form-data\b/i.test(contentType)) {
    const request = new Request("http://localhost/", {
      method: "POST", headers: { "Content-Type": contentType }, body: req, duplex: "half",
    });
    const form = await request.formData().catch(() => fail("请检查上传的素材和剪辑方案"));
    const file = form.get("source");
    if (!(file instanceof File) || !file.size || form.getAll("source").length !== 1)
      fail("请提交唯一的原片");
    if (form.getAll("plan").length > 1) fail("请提交唯一的剪辑方案");
    let total = file.size;
    for (const [key, value] of form) {
      if (key === "source" || key === "plan") continue;
      if (!/^replacement(?:_\d+)?$/.test(key) || files.has(key) ||
          !(value instanceof File) || !value.size) fail("替换素材无效或重复");
      total += value.size;
      files.set(key, value);
      if (files.size > 8) fail("最多替换 8 个镜头");
    }
    if (total > limit) fail("素材总大小不能超过 300 MB");
    source = file.stream();
    planText = form.get("plan") ?? planText;
  } else if (size > limit) fail("请选择 300 MB 以内的视频");

  let plan;
  try {
    if (typeof planText !== "string" || planText.length > 500000) fail("剪辑方案无效");
    plan = JSON.parse(planText.startsWith("%") ? decodeURIComponent(planText) : planText);
  } catch { fail("剪辑方案缺失或格式错误"); }
  if (Array.isArray(plan)) plan = { clips: plan };
  const { clips, speed = 1, tone = "original", mute = false, replaceId, captions = [] } = plan ?? {};
  if (!Array.isArray(clips) || !clips.length || clips.length > 50) fail("片段数量不正确");
  if (![0.5, 1, 1.5, 2].includes(speed) || typeof mute !== "boolean" ||
      typeof tone !== "string" || !Object.hasOwn(tones, tone)) fail("变速、调色或音频参数无效");
  if (!Array.isArray(captions) || captions.length > 1000) fail("字幕数量不正确");
  const mappings = plan.replacements ?? [];
  if (!Array.isArray(mappings) || mappings.length > 8) fail("最多替换 8 个镜头");
  if (replaceId != null && mappings.length) fail("请勿混用两种替换方案");
  const entries = replaceId == null ? mappings : [{ id:replaceId, offset:0 }];
  const replacements = new Map();
  for (const entry of entries) {
    const { id, offset } = entry ?? {};
    if (!Number.isSafeInteger(id) || id < 0 || replacements.has(id) ||
        clips.filter(c => c?.id === id).length !== 1) fail("请选择不重复且保留的镜头进行替换");
    if (!Number.isFinite(offset) || offset < 0) fail("替换素材起点无效");
    const field = replaceId == null ? "replacement_" + id : "replacement";
    if (!files.has(field)) fail("缺少替换视频：" + field);
    replacements.set(id, { offset, field });
  }
  if (files.size !== replacements.size) fail("请指定替换的镜头");
  for (const [field, file] of files) await writeFile(join(dir, field), file.stream());
  await writeFile(join(dir, "source"), source);
  return { clips, speed, tone, mute, replacements, captions };
}

async function probe(cwd, file) {
  const { stdout } = await run("ffprobe", [
    ...common, "-format_whitelist", "mov,matroska,webm", "-show_entries",
    "stream=codec_type,width,height,avg_frame_rate,duration:stream_side_data=rotation:format=duration,format_name",
    "-of", "json", file,
  ], { cwd, timeout: 15000, windowsHide: true }).catch(e => {
    if (e.code === "ENOENT") throw e;
    fail("无法读取" + (file === "source" ? "原片" : "替换素材") + "，请选择 MP4、MOV 或 WebM 视频");
  });
  const { streams, format } = JSON.parse(stdout);
  const video = streams.find(s => s.codec_type === "video");
  const audio = streams.some(s => s.codec_type === "audio");
  const duration = Number(format.duration);
  const videoDuration = Math.min(duration, Number(video?.duration) || duration);
  if (!video || !(duration > 0 && duration <= 301) || video.width * video.height > 9000000)
    fail("请选择 5 分钟以内、最高 4K 的视频");
  let { width, height } = video;
  if (video.side_data_list?.some(item => Math.abs(item.rotation) % 180 === 90))
    [width, height] = [height, width];
  const scale = Math.min(1, 1920 / Math.max(width, height));
  width = 2 * Math.floor(width * scale / 2);
  height = 2 * Math.floor(height * scale / 2);
  if (!width || !height) fail("画面尺寸异常");
  const [n, d] = video.avg_frame_rate.split("/").map(Number);
  const fps = d > 0 && n > 0 ? Math.min(60, Math.max(1, n / d)) : 30;
  return { width, height, audio, duration, videoDuration, fps, args: [...common, "-f", format.format_name.split(",")[0], "-i", file] };
}

function assTime(seconds) {
  const n = Math.round(seconds * 100);
  const pad = v => String(v).padStart(2, "0");
  return Math.floor(n / 360000) + ":" + pad(Math.floor(n / 6000) % 60) + ":" +
    pad(Math.floor(n / 100) % 60) + "." + pad(n % 100);
}

// Intersect each original cue with the retained ranges, then retime to the
// final video. ASS is a separate UTF-8 file; user text never enters the graph.
function subtitleFile({ captions, clips, speed }, { width, height }) {
  const lines = [
    "[Script Info]", "ScriptType: v4.00+", "PlayResX: " + width, "PlayResY: " + height,
    "ScaledBorderAndShadow: yes", "", "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Default,Microsoft YaHei," + Math.max(10, Math.round(Math.min(width, height) * 0.065)) +
      ",&H00FFFFFF,&H00FFFFFF,&H00000000,&H70000000,-1,0,0,0,100,100,0,0,1,2,1,2,12,12," +
      Math.round(height * 0.08) + ",1", "", "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  let offset = 0;
  for (const clip of clips) {
    for (const c of captions) {
      if (!Number.isFinite(c?.start) || !Number.isFinite(c.end) || c.start < 0 || c.end <= c.start ||
          typeof c.text !== "string" || !c.text.trim() || c.text.length > 1000)
        fail("字幕时间或内容无效");
      const start = Math.max(clip.start, c.start);
      const end = Math.min(clip.end, c.end);
      if (end <= start) continue;
      const from = assTime((offset + start - clip.start) / speed);
      const to = assTime((offset + end - clip.start) / speed);
      if (from === to) continue;
      const text = c.text.replace(/\\/g, "＼").replace(/{/g, "｛").replace(/}/g, "｝")
        .replace(/[\x00-\x1f]+/g, " ").trim();
      lines.push("Dialogue: 0," + from + "," + to + ",Default,,0,0,0,," + text);
    }
    offset += clip.end - clip.start;
  }
  return lines.join("\n") + "\n";
}

export async function exportCut(req, res, dir) {
  const plan = await readInput(req, dir);
  const { clips, speed, tone, mute, replacements, captions } = plan;
  const source = await probe(dir, "source");
  const inputs = [];
  let inputIndex = 0;
  const { width, height, duration, fps } = source;
  const audio = source.audio && !mute;
  const filters = [], pads = [];
  // Validate source ranges separately: playback follows the user's timeline order.
  let length = 0;
  for (const [i, c] of clips.entries()) {
    if (!Number.isFinite(c?.start) || !Number.isFinite(c.end) || c.start < 0 ||
        clips.slice(0,i).some(other=>other.start<c.end-1e-6 && other.end>c.start+1e-6) ||
        c.start >= duration || c.end - c.start < 0.04 || c.end > duration + 0.1)
      fail("片段时间超出原片范围");
    const span = c.end - c.start;
    length += span;
    const range = "start=" + c.start + ":end=" + c.end;
    const replace = replacements.get(c.id);
    let vf;
    if (replace) {
      // Only open explicitly mapped files, in timeline order. Bound decoder
      // threads and seek before decode so eight long clips stay tractable.
      const material = await probe(dir, replace.field);
      // Trimming an already frozen tail can put offset beyond EOF.
      // Seek to the last available frame in this case and extend it.
      const seek = Math.min(replace.offset, Math.max(0, material.videoDuration - 1 / material.fps));
      inputs.push("-threads", "2", "-ss", seek.toFixed(6), "-t", (span + 1 / material.fps).toFixed(6),
        ...material.args);
      vf = "[" + (++inputIndex) + ":v:0]setpts=PTS-STARTPTS,scale=" + width + ":" + height +
        ":force_original_aspect_ratio=decrease:force_divisible_by=2,pad=" + width + ":" + height +
        ":(ow-iw)/2:(oh-ih)/2,tpad=stop_mode=clone:stop_duration=" + span +
        ",fps=" + fps + ",trim=duration=" + span;
    } else {
      vf = "[0:v:0]trim=" + range + ",setpts=PTS-STARTPTS,scale=" + width + ":" + height;
    }
    filters.push(vf + ",setsar=1,format=yuv420p[v" + i + "]");
    if (audio) filters.push("[0:a:0]atrim=" + range + ",asetpts=PTS-STARTPTS[a" + i + "]");
    pads.push("[v" + i + "]" + (audio ? "[a" + i + "]" : ""));
  }
  filters.push(pads.join("") + "concat=n=" + clips.length + ":v=1:a=" + Number(audio) +
    "[joined]" + (audio ? "[sound]" : ""));
  const operations = ["setpts=(PTS-STARTPTS)/" + speed];
  if (tones[tone]) operations.push(tones[tone]);
  if (captions.length) {
    await writeFile(join(dir, "captions.ass"), subtitleFile(plan, source));
    operations.push("ass=filename=captions.ass");
  }
  filters.push("[joined]" + operations.join(",") + "[v]");
  if (audio) filters.push("[sound]atempo=" + speed + ",apad,atrim=duration=" + length / speed + "[a]");
  await run("ffmpeg", [
    "-nostdin", "-filter_complex_threads", "4", ...source.args, ...inputs,
    "-filter_complex", filters.join(";"), "-map", "[v]",
    ...(audio ? ["-map", "[a]", "-c:a", "aac"] : []),
    "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
    "-r", String(fps), "-fps_mode", "cfr", "-t", String(length / speed),
    "-movflags", "+faststart", "result.mp4",
  ], { cwd: dir, timeout: 180000, windowsHide: true });
  res.writeHead(200, { "Content-Type": "video/mp4", "Cache-Control": "no-store" });
  await pipeline(createReadStream(join(dir, "result.mp4")), res);
}
