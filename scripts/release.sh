#!/usr/bin/env bash
#
# release.sh - GifCapture Release Script
#
# Usage:
#   ./scripts/release.sh [patch|minor|major|x.y.z]
#
# Examples:
#   ./scripts/release.sh patch       # 0.1.0 -> 0.1.1
#   ./scripts/release.sh minor       # 0.1.0 -> 0.2.0
#   ./scripts/release.sh major       # 0.1.0 -> 1.0.0
#   ./scripts/release.sh 2.0.0       # -> 2.0.0
#
# Options (via environment variables):
#   SKIP_GIT_CHECK=1    Skip git working tree check
#   SKIP_BUILD=1        Skip the build step (use existing dist/)
#   DRY_RUN=1           Print actions without executing
#   PLATFORM=mac|win    Build for a specific platform only (default: current)
#

set -euo pipefail

# ──────────────────────────────────────────────
# Colors
# ──────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

info()    { echo -e "${CYAN}[INFO]${NC} $*"; }
success() { echo -e "${GREEN}[OK]${NC} $*"; }
warn()    { echo -e "${YELLOW}[WARN]${NC} $*"; }
error()   { echo -e "${RED}[ERROR]${NC} $*" >&2; }

# ──────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────
DRY_RUN="${DRY_RUN:-0}"

run() {
  if [[ "$DRY_RUN" == "1" ]]; then
    echo -e "${YELLOW}[DRY-RUN]${NC} $*"
  else
    "$@"
  fi
}

# ──────────────────────────────────────────────
# Pre-flight checks
# ──────────────────────────────────────────────
cd "$(dirname "$0")/.."
PROJECT_ROOT=$(pwd)
info "Project root: $PROJECT_ROOT"

# Check required tools
for cmd in node npm git; do
  if ! command -v "$cmd" &>/dev/null; then
    error "$cmd is not installed. Please install it first."
    exit 1
  fi
done

# Check git state
if [[ "${SKIP_GIT_CHECK:-0}" != "1" ]]; then
  if [[ -n "$(git status --porcelain)" ]]; then
    error "Working tree is not clean. Commit or stash changes first."
    echo ""
    git status --short
    exit 1
  fi

  BRANCH=$(git branch --show-current)
  if [[ "$BRANCH" != "main" && "$BRANCH" != "master" ]]; then
    warn "Current branch is '$BRANCH', not main/master."
    read -rp "Continue anyway? [y/N] " confirm
    if [[ "$confirm" != "y" && "$confirm" != "Y" ]]; then
      info "Aborted."
      exit 0
    fi
  fi
fi

# ──────────────────────────────────────────────
# Determine version
# ──────────────────────────────────────────────
CURRENT_VERSION=$(node -p "require('./package.json').version")
info "Current version: $CURRENT_VERSION"

BUMP_TYPE="${1:-}"

if [[ -z "$BUMP_TYPE" ]]; then
  echo ""
  echo "Usage: $0 [patch|minor|major|x.y.z]"
  echo ""
  echo "  patch  : $CURRENT_VERSION -> $(echo "$CURRENT_VERSION" | awk -F. '{print $1"."$2"."$3+1}')"
  echo "  minor  : $CURRENT_VERSION -> $(echo "$CURRENT_VERSION" | awk -F. '{print $1"."$2+1".0"}')"
  echo "  major  : $CURRENT_VERSION -> $(echo "$CURRENT_VERSION" | awk -F. '{print $1+1".0.0"}')"
  echo "  x.y.z  : set exact version"
  exit 1
fi

# Calculate new version
case "$BUMP_TYPE" in
  patch)
    NEW_VERSION=$(echo "$CURRENT_VERSION" | awk -F. '{print $1"."$2"."$3+1}')
    ;;
  minor)
    NEW_VERSION=$(echo "$CURRENT_VERSION" | awk -F. '{print $1"."$2+1".0"}')
    ;;
  major)
    NEW_VERSION=$(echo "$CURRENT_VERSION" | awk -F. '{print $1+1".0.0"}')
    ;;
  *)
    # Validate semver format
    if [[ ! "$BUMP_TYPE" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
      error "Invalid version format: $BUMP_TYPE (expected x.y.z)"
      exit 1
    fi
    NEW_VERSION="$BUMP_TYPE"
    ;;
esac

info "New version: ${GREEN}$NEW_VERSION${NC}"
echo ""
read -rp "Proceed with release v$NEW_VERSION? [y/N] " confirm
if [[ "$confirm" != "y" && "$confirm" != "Y" ]]; then
  info "Aborted."
  exit 0
fi

# ──────────────────────────────────────────────
# Step 1: Bump version in package.json
# ──────────────────────────────────────────────
info "Bumping version in package.json..."
run npm version "$NEW_VERSION" --no-git-tag-version
success "Version updated to $NEW_VERSION"

# ──────────────────────────────────────────────
# Step 2: Build
# ──────────────────────────────────────────────
if [[ "${SKIP_BUILD:-0}" != "1" ]]; then
  info "Building project..."
  run npm run build
  success "Build completed"
else
  warn "Skipping build (SKIP_BUILD=1)"
fi

# ──────────────────────────────────────────────
# Step 3: Package distribution
# ──────────────────────────────────────────────
info "Packaging distribution..."
PLATFORM="${PLATFORM:-}"

case "$PLATFORM" in
  mac)
    run npm run dist:mac
    ;;
  win)
    run npm run dist:win
    ;;
  "")
    # Auto-detect platform
    case "$(uname -s)" in
      Darwin) run npm run dist:mac ;;
      MINGW*|MSYS*|CYGWIN*) run npm run dist:win ;;
      *) run npm run dist ;;
    esac
    ;;
  *)
    error "Unknown platform: $PLATFORM (use mac or win)"
    exit 1
    ;;
esac
success "Distribution packaged"

# ──────────────────────────────────────────────
# Step 4: Git commit & tag
# ──────────────────────────────────────────────
TAG="v$NEW_VERSION"
info "Creating git commit and tag $TAG..."

run git add package.json package-lock.json
run git commit -m "release: v$NEW_VERSION"
run git tag -a "$TAG" -m "Release $TAG"

success "Git tag $TAG created"

# ──────────────────────────────────────────────
# Step 5: Summary
# ──────────────────────────────────────────────
echo ""
echo "============================================"
success "Release v$NEW_VERSION is ready!"
echo "============================================"
echo ""
info "Artifacts are in: ${PROJECT_ROOT}/release/"
echo ""

# List release artifacts
if [[ -d "$PROJECT_ROOT/release" ]]; then
  info "Release files:"
  find "$PROJECT_ROOT/release" -maxdepth 1 \( -name "*.dmg" -o -name "*.exe" -o -name "*.AppImage" -o -name "*.zip" \) -exec echo "  - {}" \;
fi

echo ""
info "Next steps:"
echo "  1. Test the built artifact locally"
echo "  2. Push commit and tag:"
echo "       git push origin $BRANCH"
echo "       git push origin $TAG"
echo "  3. Create GitHub Release (optional):"
echo "       gh release create $TAG release/*.dmg release/*.exe --title \"$TAG\" --generate-notes"
echo ""
