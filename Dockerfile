# Start from the official Golang image for building
FROM golang:1.23-alpine AS builder

WORKDIR /ksf

# Install git and build tools
RUN apk add --no-cache git

# Copy go mod and sum files
COPY go.mod go.sum ./
RUN go mod download

# Copy the rest of the source code
COPY . .

# Build the Go app (static binary)
RUN CGO_ENABLED=0 GOOS=linux go build -o ksfgeneral main.go

# Start a minimal image for running
FROM alpine:latest

WORKDIR /ksf

# Copy config and static files
COPY config ./config
COPY --from=builder /ksf/ksfgeneral .

# Copy the .env file
COPY .env /ksf/.env
# Copy any migration or static files if needed
# COPY migrations ./migrations

# Set environment variables (override in ECS task definition)
ENV PORT=1000

# Expose the port
EXPOSE 1000

# Run the binary
CMD ["./ksfgeneral"]
