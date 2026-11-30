# The fictional pilot registry — a read-only stand-in for a SACCO's own
# system (see demo/pilot-registry/README.md). It has no database and no
# writes: it exists to prove the read-only adapter pulls without writing
# back (ANCHOR D1).
#
# Alpine rather than distroless, because this fixture needs one thing from
# its runtime image: a wget for the container health probe.

FROM golang:1.26 AS build
WORKDIR /src
COPY go.mod ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /pilot-registry .

FROM alpine:3.20
COPY --from=build /pilot-registry /pilot-registry
EXPOSE 8090
HEALTHCHECK --interval=10s --timeout=3s --start-period=3s --retries=5 \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8090/api/v1/depots"]
ENTRYPOINT ["/pilot-registry"]
