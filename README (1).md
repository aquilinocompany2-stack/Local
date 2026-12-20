# AdKiller (Capacitor + Codemagic)
1. Push this folder to GitHub/GitLab.
2. Codemagic > Add application > select repo > choose "codemagic.yaml" workflow `android-adkiller`.
3. Start build. APK appears under Artifacts.
Local: npm install && bash scripts/setup-android.sh && cd android && ./gradlew assembleDebug
