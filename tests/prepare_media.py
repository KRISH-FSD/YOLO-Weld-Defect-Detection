from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = ROOT / "frontend" / "public" / "weld-sample.jpg"
MEDIA = ROOT / ".weld-runtime" / "test-media"


def prepare() -> None:
    MEDIA.mkdir(parents=True, exist_ok=True)
    common = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-loop", "1", "-framerate", "12",
        "-i", str(SAMPLE), "-vf", "scale=640:392", "-pix_fmt", "yuv420p",
    ]
    subprocess.run(
        [*common, "-t", "2", "-c:v", "libvpx", "-crf", "24", "-b:v", "0", str(MEDIA / "weld-test.webm")],
        check=True,
    )
    subprocess.run([*common, "-t", "1", "-f", "yuv4mpegpipe", str(MEDIA / "weld-test.y4m")], check=True)


if __name__ == "__main__":
    prepare()
