# syntax=docker/dockerfile:1

# TracPrac web client — the SAME React Native codebase the phones run,
# exported as static files and served by nginx.
#
# The API address is a BUILD-TIME decision: Expo inlines EXPO_PUBLIC_*
# variables into the bundle, so it is baked in here rather than read at
# runtime. Rebuild with a different address to point the same client at a
# different API:
#
#   docker compose build --build-arg EXPO_PUBLIC_API_BASE_URL=http://192.168.1.20:8080 web
#
# Node 22 is the floor Expo SDK 58 asks for (^22.13.0 || ^24.3.0 || ...).

FROM node:22-bookworm-slim AS build
WORKDIR /app

# Dependencies first: package-lock.json pins the tree and `npm ci` installs
# exactly it, so a source-only change does not reinstall a thousand packages.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

ARG EXPO_PUBLIC_API_BASE_URL=http://localhost:8080
ENV EXPO_PUBLIC_API_BASE_URL=${EXPO_PUBLIC_API_BASE_URL}

# Public Mapbox token: inlined into the web bundle, so it is a build arg like
# the API address. Rebuild the image when it changes.
ARG EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN=
ENV EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN=${EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN}
RUN npx expo export --platform web --output-dir dist --clear

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
