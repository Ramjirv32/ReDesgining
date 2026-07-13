# -----------------------------
# Build stage
# -----------------------------
FROM golang:1.25-alpine AS builder

WORKDIR /src

# Optional, needed when modules download from Git repositories
RUN apk add --no-cache git ca-certificates

# Cache dependencies separately
COPY go.mod go.sum ./
RUN go mod download

# Copy application source
COPY . .

# Build static Linux binary
RUN CGO_ENABLED=0 GOOS=linux \
    go build \
    -trimpath \
    -ldflags="-s -w" \
    -o /out/server \
    .

# -----------------------------
# Runtime stage
# -----------------------------
FROM alpine:3.20

RUN apk add --no-cache ca-certificates tzdata && \
    adduser -D -H -u 10001 appuser

WORKDIR /app

# Only safe, non-sensitive defaults
ENV ENV=production \
    TZ=Asia/Kolkata \
    PORT=9000

COPY --from=builder --chown=appuser:appuser /out/server /app/server

RUN mkdir -p /app/uploads/chat /app/cache && \
    chown -R appuser:appuser /app

USER appuser

EXPOSE 9000

CMD ["/app/server"]