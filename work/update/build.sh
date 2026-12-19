app=../../outputs/ForgeGuide.app
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp ../../outputs/ForgeGuide.html "$app/Contents/Resources/"
mkdir -p "$app/Contents/Resources/sync"
find sync -maxdepth 1 -type f -exec cp -f {} "$app/Contents/Resources/sync/" \;
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.gearsmith.forgeguide</string>
<key>CFBundleExecutable</key><string>ForgeGuide</string>
<key>CFBundleName</key><string>锻炉手册</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1.12.0</string>
<key>CFBundleShortVersionString</key><string>1.12.0</string>
<key>LSUIElement</key><true/>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
clang -Wall -fobjc-arc -framework Cocoa -framework Carbon -framework WebKit main.m -o "$app/Contents/MacOS/ForgeGuide.new"
mv -f "$app/Contents/MacOS/ForgeGuide.new" "$app/Contents/MacOS/ForgeGuide"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
