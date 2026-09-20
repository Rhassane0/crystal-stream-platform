#!/bin/bash
# Fetches the official VLCKit xcframeworks into VLCKitBinary/Frameworks/.
#
# They are ~1.7 GB combined and are deliberately not in git. Run this once after
# cloning, before opening the project.
#
# Host note: the SPM package published at github.com/videolan/VLCKit points its
# binaryTarget at download.videolan.org, which is unreachable from some networks.
# These are the same official builds served from artifacts.videolan.org instead.
set -euo pipefail

VERSION="3.7.3-319ed2c0-79128878"
BASE="https://artifacts.videolan.org/VLCKit"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MOBILE_DEST="$ROOT/MobileVLCKitBinary/Frameworks"
TV_DEST="$ROOT/TVVLCKitBinary/Frameworks"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

mkdir -p "$MOBILE_DEST" "$TV_DEST"

fetch() {
  local product="$1" archive="$2" dest="$3"
  if [ -d "$dest/$product.xcframework" ]; then
    echo "==> $product.xcframework already present, skipping"
    return
  fi
  echo "==> downloading $product ($archive)"
  curl -fL --progress-bar -o "$WORK/$product.tar.xz" "$BASE/$product/$archive"
  echo "==> extracting $product"
  tar -xJf "$WORK/$product.tar.xz" -C "$WORK"
  cp -R "$WORK/$product-binary/$product.xcframework" "$dest/"
  # The licence has to ship with the app; keep it next to the binaries.
  [ -f "$WORK/$product-binary/COPYING.txt" ] && cp "$WORK/$product-binary/COPYING.txt" "$(dirname "$dest")/COPYING.txt"
}

# The published xcframeworks still carry armv7/armv7s and i386 slices for the
# 32-bit era. The apps require iOS/tvOS 17, which is arm64-only on device, so
# those slices can never run — and they are most of the download: the iOS device
# binary goes from 93 MB to 34 MB once they are gone. Strip them, fix up the
# xcframework's architecture list to match, and drop the now-stale signature
# (Xcode re-signs embedded frameworks at build time).
thin() {
  local xcframework="$1"
  command -v plutil >/dev/null || return 0

  local slice binary archs keep
  for slice in "$xcframework"/*/; do
    [ -d "$slice" ] || continue
    binary="$(find "$slice" -maxdepth 2 -type f -perm +111 -name "$(basename "$xcframework" .xcframework)" | head -1)"
    [ -n "$binary" ] || continue

    archs="$(lipo -archs "$binary" 2>/dev/null || true)"
    case "$archs" in *arm64*) ;; *) continue ;; esac

    # Simulators still need x86_64 for Intel Macs; devices are arm64 only.
    if case "$(basename "$slice")" in *simulator*) true ;; *) false ;; esac; then
      keep="arm64 x86_64"
    else
      keep="arm64"
    fi

    # Remove what we do not want rather than thinning to what we do: `lipo
    # -thin` takes a single architecture, which would silently drop x86_64 from
    # the simulator slice and break Intel Macs.
    local remove=""
    for a in $archs; do
      case " $keep " in
        *" $a "*) ;;
        *) remove="$remove -remove $a" ;;
      esac
    done
    [ -n "$remove" ] || continue
    # shellcheck disable=SC2086
    lipo "$binary" $remove -output "$binary.thin" 2>/dev/null || continue
    mv "$binary.thin" "$binary"
    rm -rf "$(dirname "$binary")/_CodeSignature"
    echo "    $(basename "$slice"): $archs -> $(lipo -archs "$binary")"
  done

  # Keep the manifest honest about what is actually inside.
  python3 - "$xcframework/Info.plist" <<'PYEOF'
import plistlib, sys
path = sys.argv[1]
with open(path, "rb") as handle:
    plist = plistlib.load(handle)
for library in plist.get("AvailableLibraries", []):
    simulator = library.get("SupportedPlatformVariant") == "simulator"
    keep = {"arm64", "x86_64"} if simulator else {"arm64"}
    archs = [a for a in library.get("SupportedArchitectures", []) if a in keep]
    if archs:
        library["SupportedArchitectures"] = archs
with open(path, "wb") as handle:
    plistlib.dump(plist, handle)
PYEOF
}

fetch "MobileVLCKit" "MobileVLCKit-$VERSION.tar.xz" "$MOBILE_DEST"
fetch "TVVLCKit" "TVVLCKit-$VERSION.tar.xz" "$TV_DEST"

echo "==> stripping architectures the deployment target cannot run"
thin "$MOBILE_DEST/MobileVLCKit.xcframework"
thin "$TV_DEST/TVVLCKit.xcframework"

# If Xcode ever loaded this package while Frameworks/ was missing — a fresh
# clone, or mid-download — it caches the failure and leaves a half-created
# .swiftpm behind. From then on it reports "Couldn't load project VLCKitBinary"
# and "Missing package product", even once the frameworks are in place. Clearing
# both here means running this script always leaves a loadable project.
echo "==> clearing stale package caches"
find "$ROOT" -maxdepth 3 -name ".swiftpm" -type d -exec rm -rf {} + 2>/dev/null || true
rm -rf "$ROOT/Nova.xcodeproj/project.xcworkspace/xcshareddata/swiftpm" 2>/dev/null || true
for derived in "$HOME/Library/Developer/Xcode/DerivedData"/Nova-*; do
  [ -d "$derived" ] && rm -rf "$derived/SourcePackages"
done

if [ -d "$ROOT/Nova.xcodeproj" ]; then
  echo "==> re-resolving packages"
  xcodebuild -project "$ROOT/Nova.xcodeproj" -resolvePackageDependencies >/dev/null 2>&1 \
    && echo "    ok" || echo "    (run 'xcodegen generate' first, then re-run this script)"
fi

echo
echo "Done:"
du -sh "$MOBILE_DEST"/*.xcframework "$TV_DEST"/*.xcframework
echo
echo "If the project is already generated you can open it now."
echo "Otherwise: xcodegen generate"
