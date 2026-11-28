FROM golang:1.26 AS build
WORKDIR /src
COPY server/go.mod server/go.sum ./server/
WORKDIR /src/server
RUN go mod download
COPY server/ .
RUN CGO_ENABLED=0 go build -o /tracparc ./cmd/tracparc

FROM gcr.io/distroless/static
COPY --from=build /tracparc /tracparc
EXPOSE 8080
ENTRYPOINT ["/tracparc"]