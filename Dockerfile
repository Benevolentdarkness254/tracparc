# syntax=docker/dockerfile:1

# TracPrac API — one static binary, one image, every architecture.
#
# The API is a single Go binary (ANCHOR §11: "single Go binary + managed
# PostgreSQL"), so the runtime image needs nothing but that binary: no libc
# (CGO is off), no shell, no package manager. That keeps the image at a few
# megabytes and the attack surface at zero — there is no shell in the
# container to run a debugger in.
#
# The static build is what makes ONE image valid on every reviewer's
# machine: buildx emits linux/amd64 AND linux/arm64 from this same file, so
# an Apple Silicon laptop and an x86 server run the identical tag.
#
#   docker buildx build --platform linux/amd64,linux/arm64 -t tracparc/server .

FROM golang:1.26 AS build
WORKDIR /src/server

# Dependencies first: the module files change far less often than the
# source, so this layer survives ordinary code edits.
COPY server/go.mod server/go.sum ./
RUN go mod download

COPY server/ .
# -trimpath drops the build paths and -ldflags "-s -w" drops the debug
# tables: a smaller download and no source layout leaked into an artefact
# that gets handed to reviewers.
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /tracparc ./cmd/tracparc

FROM gcr.io/distroless/static:nonroot
COPY --from=build /tracparc /tracparc
EXPOSE 8080
# The distroless image has no shell and no curl, so the health probe has to
# be the binary itself: `-health` GETs /healthz and exits 0 (healthy) or 1
# (not). An orchestrator then knows the API is serving before it publishes
# the service, instead of guessing with a sleep.
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 CMD ["/tracparc", "-health"]
ENTRYPOINT ["/tracparc"]
