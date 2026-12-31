# Herramientas de Android para trabajar sin instalar nada en el equipo: compilar la APK y probarla en un móvil emulado.
# En el CI no se usa: allí las trae la propia máquina. La usa scripts/android.sh.
FROM node:22-bookworm-slim AS node

FROM eclipse-temurin:21-jdk-noble
RUN apt-get update && apt-get install -y --no-install-recommends unzip curl git libpulse0 libgl1 libnss3 libxcomposite1 libxcursor1 libxi6 libxtst6 libxkbfile1 libxcb-cursor0 libasound2t64 libdbus-1-3 libxkbcommon0 && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx
ENV ANDROID_HOME=/sdk ANDROID_SDK_ROOT=/sdk PATH=/sdk/cmdline-tools/latest/bin:/sdk/platform-tools:/sdk/emulator:/opt/java/openjdk/bin:/usr/local/bin:/usr/bin:/bin
RUN mkdir -p /sdk/cmdline-tools && curl -fsSo /tmp/t.zip https://dl.google.com/android/repository/commandlinetools-linux-17093898_latest.zip && unzip -q /tmp/t.zip -d /sdk/cmdline-tools && mv /sdk/cmdline-tools/cmdline-tools /sdk/cmdline-tools/latest && rm /tmp/t.zip
RUN yes | sdkmanager --licenses >/dev/null && sdkmanager --install "platform-tools" "platforms;android-36" "build-tools;36.0.0" >/dev/null
RUN sdkmanager --install "emulator" "system-images;android-36;default;x86_64" >/dev/null && chmod -R a+rwX /sdk
RUN sdkmanager --install "build-tools;35.0.0" >/dev/null && chmod -R a+rwX /sdk/build-tools
