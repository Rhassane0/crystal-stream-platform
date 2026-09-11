from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "apps" / "web" / "public" / "brand-logo.png"
ANDROID_RES = ROOT / "apps" / "android" / "app" / "src" / "main" / "res"
TV_DRAWABLE = ROOT / "apps" / "android" / "tv" / "src" / "main" / "res" / "drawable"


def main() -> None:
    logo = Image.open(SOURCE).convert("RGB")
    launcher_sizes = {
        "mdpi": 48,
        "hdpi": 72,
        "xhdpi": 96,
        "xxhdpi": 144,
        "xxxhdpi": 192,
    }
    for density, size in launcher_sizes.items():
        output_dir = ANDROID_RES / f"mipmap-{density}"
        resized = logo.resize((size, size), Image.Resampling.LANCZOS)
        resized.save(output_dir / "ic_launcher.webp", "WEBP", quality=95)
        resized.save(output_dir / "ic_launcher_round.webp", "WEBP", quality=95)

    logo.resize((320, 320), Image.Resampling.LANCZOS).save(
        TV_DRAWABLE / "nova_tv_icon.png", "PNG"
    )
    banner = Image.new("RGB", (320, 180), "#111827")
    banner_logo = logo.resize((164, 164), Image.Resampling.LANCZOS)
    banner.paste(banner_logo, ((320 - 164) // 2, (180 - 164) // 2))
    banner.save(TV_DRAWABLE / "nova_tv_banner.png", "PNG")


if __name__ == "__main__":
    main()
