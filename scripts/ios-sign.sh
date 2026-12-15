set -euo pipefail
: "${CERT:?}" "${CERT_PASS:?}" "${PROFILE:?}" "${TEAM:?}"
cd "$RUNNER_TEMP"
keychain="$RUNNER_TEMP/layer.keychain-db"
password=$(openssl rand -hex 24)
security create-keychain -p "$password" "$keychain"
trap 'security delete-keychain "$keychain"' EXIT
security unlock-keychain -p "$password" "$keychain"
security list-keychains -d user -s "$keychain" login.keychain-db
printf '%s' "$CERT" | base64 -D > cert.p12
security import cert.p12 -k "$keychain" -P "$CERT_PASS" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain"
printf '%s' "$PROFILE" | base64 -D > profile.mobileprovision
security cms -D -i profile.mobileprovision > profile.plist
uuid=$(/usr/libexec/PlistBuddy -c 'Print UUID' profile.plist)
name=$(/usr/libexec/PlistBuddy -c 'Print Name' profile.plist)
dir="$HOME/Library/MobileDevice/Provisioning Profiles"
mkdir -p "$dir"
cp profile.mobileprovision "$dir/$uuid.mobileprovision"
cd "$GITHUB_WORKSPACE"
xcodebuild -project ios/App/App.xcodeproj -scheme App -destination 'generic/platform=iOS' -configuration Release -archivePath build/App.xcarchive DEVELOPMENT_TEAM="$TEAM" CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY="Apple Distribution" PROVISIONING_PROFILE_SPECIFIER="$name" CURRENT_PROJECT_VERSION="$GITHUB_RUN_NUMBER" archive
export PROFILE_NAME="$name"
python3 -c 'import os,plistlib; plistlib.dump(dict(method="app-store-connect",teamID=os.environ["TEAM"],signingStyle="manual",provisioningProfiles={"com.layer.envanter":os.environ["PROFILE_NAME"]}),open("build/export.plist","wb"))'
xcodebuild -exportArchive -archivePath build/App.xcarchive -exportPath build/export -exportOptionsPlist build/export.plist
if [ "$MODE" = testflight ]; then
  : "${ASC_KEY:?}" "${ASC_ID:?}" "${ASC_ISSUER:?}"
  mkdir -p "$HOME/.appstoreconnect/private_keys"
  printf '%s' "$ASC_KEY" | base64 -D > "$HOME/.appstoreconnect/private_keys/AuthKey_$ASC_ID.p8"
  xcrun altool --upload-app --type ios --file build/export/*.ipa --apiKey "$ASC_ID" --apiIssuer "$ASC_ISSUER"
fi
