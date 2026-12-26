#!/bin/zsh
# Builds, signs and uploads the iPhone app to TestFlight. Raise CURRENT_PROJECT_VERSION in the
# Xcode project before every upload. Needs Xcode signed in to the Rocket Solutions LLC team.
# The archive is unsigned on purpose: signing happens in the export, which needs no test device.
set -e
cd "$(dirname "$0")/../.."
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
OUT=$(mktemp -d)
npm test
npm run cap:sync
xcodebuild -quiet -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$OUT/FF.xcarchive" CODE_SIGNING_ALLOWED=NO archive
# An unsigned archive has no entitlements, so stamp them on or the export drops push alerts.
APP="$OUT/FF.xcarchive/Products/Applications/App.app"
for f in "$APP"/Frameworks/*; do codesign -f -s - "$f"; done
for x in "$APP"/PlugIns/*.appex; do codesign -f -s - "$x"; done
codesign -f -s - --entitlements ios/App/App/App.entitlements "$APP"
xcodebuild -exportArchive -archivePath "$OUT/FF.xcarchive" -exportPath "$OUT/up" \
  -exportOptionsPlist ios/release/ExportOptions.plist -allowProvisioningUpdates
echo "Uploaded. Apple takes a while to process it before it shows in TestFlight."
