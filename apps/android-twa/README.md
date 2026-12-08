# JobStudy Android wrapper

This Android app opens the production PWA at `https://jobstudy-eta.vercel.app/`
as a Trusted Web Activity. Its screens, card data, and browser storage come from
the same web origin as the Chrome-installed PWA. Web releases update both entry
points without rebuilding the Android wrapper. Android-specific wrapper changes
still require a new APK.

## Package and migration

The package is `com.jobstudy.pwa`. The earlier native APK used
`com.jobstudy.android`; its signing key and Android source were not found. Using
a distinct package avoids the Android update-signature conflict and leaves the
existing app and its local study records intact. The old app's private records
are **not** migrated into the PWA. Do not uninstall it until those records are
no longer needed.

## Signing and build

The release key is stored outside the repository at
`/Users/hs/.config/jobstudy/android-twa-release.jks`, with alias
`jobstudy-pwa`. The password is stored in the same private directory. Back up
both files securely: future APK updates to `com.jobstudy.pwa` need the same key.
On another machine, update `signingKey.path` in `twa-manifest.json` to the
secure local keystore path.

Use Bubblewrap CLI 1.28.1 with JDK 17 or 21 and an Android SDK:

```sh
npx --yes @bubblewrap/cli@1.28.1 build
```

The signed result is `app-release-signed.apk`. Its certificate fingerprint must
match the entry in `apps/web/public/.well-known/assetlinks.json`. Publish the
web asset link before installing the APK; otherwise the site opens as a Custom
Tab with browser chrome rather than a verified Trusted Web Activity.

Verify the build with `apksigner verify --print-certs` and `aapt dump badging`.
On a connected Android device, `adb install` reports the actual installer error
and allows a launch check. No physical device verification has been completed.
