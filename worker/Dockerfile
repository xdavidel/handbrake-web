ARG DISTROLESS_VARIANT=debug-nonroot
ARG HANDBRAKE_BUILD_TAG=latest

# HandBrake Build ----------------------------------------------------------------------------------
FROM ghcr.io/thenickoftime/handbrake-build:${HANDBRAKE_BUILD_TAG} AS handbrake-build

# Intel Media SDK runtime ------------------------------------------------------------------------
# QSV on Intel GPUs older than Tiger Lake (6th-10th gen Core, Celeron/Pentium J/N such as J4125 or
# N5105) needs the legacy Media SDK runtime (libmfxhw64); the oneVPL runtime in the HandBrake build
# (libmfx-gen) only supports Tiger Lake and newer. Debian trixie no longer ships it, so take it from
# bookworm. HandBrake's oneVPL dispatcher falls back to it automatically.
FROM debian:bookworm-slim AS intel-msdk

ARG TARGETARCH

RUN mkdir -p /rootfs && \
	if [ "$TARGETARCH" = "amd64" ]; \
	then \
		apt-get update && \
		apt-get install -y --no-install-recommends libmfx1 && \
		cp -P --parents /usr/lib/x86_64-linux-gnu/libmfxhw64.so* /rootfs && \
		cp -RP --parents /usr/lib/x86_64-linux-gnu/mfx /rootfs \
	; fi

# Build Worker -------------------------------------------------------------------------------------
FROM node:24-trixie-slim AS worker-build

# Copy project dependencies
COPY worker /handbrake-web/worker
COPY shared /handbrake-web/shared
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml /handbrake-web/
WORKDIR /handbrake-web/worker

# Install node dependencies
RUN npm install -g pnpm
RUN pnpm install
RUN pnpm build

# Node ---------------------------------------------------------------------------------------------
FROM gcr.io/distroless/nodejs24-debian13:${DISTROLESS_VARIANT} AS main

ARG TARGETARCH

# Copy compiled HandBrakeCLI binary from the build step
COPY --from=handbrake-build /rootfs/base/ /
COPY --from=handbrake-build /rootfs/extra/ /
COPY --from=intel-msdk /rootfs/ /

# Copy project from build
COPY --from=worker-build /handbrake-web/worker/build /handbrake-web/worker

# Default environment variables
ENV HANDBRAKE_MODE=worker
ENV DATA_PATH=/tmp/handbrake-web
ENV VIDEO_PATH=/video

# Start application
WORKDIR /handbrake-web/worker
CMD ["/handbrake-web/worker/worker.js"]