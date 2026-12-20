// node scripts/prepare-hero.mjs [source-directory] [--replace]
// node scripts/prepare-hero.mjs --verify
// Requires FFmpeg with libx264. Set FFMPEG to the executable if it is off PATH.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmdirSync, unlinkSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = join(root, "public", "media");
const formats = [
  { source: "fendi-landscape.mp4", name: "fendi-desktop", width: 1920, height: 1080 },
  { source: "fendi-portrait.mp4", name: "fendi-mobile", width: 1080, height: 1920 },
];

function run(...args) {
  const result = spawnSync(process.env.FFMPEG || "ffmpeg", [
    "-nostdin", "-hide_banner", "-nostats", "-loglevel", "info", "-xerror", ...args,
  ], { encoding: "utf8", windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
  if (result.error?.code === "ENOENT") throw new Error("Set FFMPEG to your FFmpeg executable.");
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.slice(-2000) || "FFmpeg failed.");
  return result.stderr;
}

// Decode every frame. Container metadata alone cannot establish seekability.
function verify(file, { width, height }) {
  const log = run("-i", file, "-map", "0:v:0", "-vf", "showinfo=checksum=0", "-f", "null", "-");
  const metadata = log.split("Stream mapping:")[0];
  const frames = log.split(/\r?\n/).filter(line => /showinfo.*\bn:\s*\d+\s+pts:/.test(line));
  const poster = file.endsWith(".jpg");
  const dimensions = width + "x" + height;
  assert.doesNotMatch(metadata, /Audio:/, "Audio stream detected.");
  if (poster) {
    assert.match(metadata, /Video: mjpeg\b/, "Expected a JPEG poster.");
  } else {
    assert.match(metadata, /Video: h264\b.*\byuv420p\b.*\b24(?:\.0+)? fps\b/, "Expected H.264 YUV420P at 24 fps.");
    assert.match(metadata, /Duration: 00:00:10\.00\b/, "Expected a 10-second film.");
  }
  assert.equal(frames.length, poster ? 1 : 240, "Unexpected frame count.");
  for (const [index, frame] of frames.entries()) {
    assert(frame.includes("s:" + dimensions + " "), "Expected " + dimensions + " at frame " + index);
    if (poster) continue;
    assert.match(frame, /\biskey:\s*1\s+type:\s*I\b/, "Missing keyframe at frame " + index);
    const time = Number(frame.match(/pts_time:\s*([\d.]+)/)?.[1]);
    assert(Math.abs(time - index / 24) < 0.001, "Invalid timestamp at frame " + index);
  }
  console.log("Verified", basename(file), dimensions, poster ? "JPEG" : "silent H.264, 10s, 24 fps, 240 keyframes");
}

function prepare() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--verify") {
    for (const format of formats) {
      verify(join(output, format.name + ".mp4"), format);
      verify(join(output, format.name + ".jpg"), format);
    }
    return;
  }
  const directories = args.filter(arg => arg !== "--replace");
  assert(directories.length <= 1 && !directories[0]?.startsWith("-"),
    "Usage: node scripts/prepare-hero.mjs [source-directory] [--replace] or --verify");
  const input = resolve(directories[0] ?? root);
  for (const { source } of formats) {
    assert(existsSync(join(input, source)), "Missing film source " + join(input, source));
  }
  const files = formats.flatMap(({ name }) => [name + ".mp4", name + ".jpg"]);
  mkdirSync(output, { recursive: true });
  if (!args.includes("--replace")) {
    assert(!files.some(file => existsSync(join(output, file))),
      "Prepared media already exists. Use --verify to check it or --replace to update it.");
  }

  // Keep the current site intact if either orientation fails encoding or verification.
  const stage = mkdtempSync(join(root, ".encoding-fendi-"));
  try {
    for (const format of formats) {
      const video = join(stage, format.name + ".mp4");
      const poster = join(stage, format.name + ".jpg");
      console.log("Encoding", format.source);
      run("-i", join(input, format.source), "-map", "0:v:0", "-an",
        "-vf", "scale=" + format.width + ":-2", "-c:v", "libx264", "-g", "1",
        "-crf", "23", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", video);
      verify(video, format);
      run("-i", video, "-frames:v", "1", "-q:v", "3", "-update", "1", poster);
      verify(poster, format);
    }
    for (const file of files) renameSync(join(stage, file), join(output, file));
  } finally {
    for (const file of files) {
      const temp = join(stage, file);
      if (existsSync(temp)) unlinkSync(temp);
    }
    rmdirSync(stage);
  }
}

try {
  prepare();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
