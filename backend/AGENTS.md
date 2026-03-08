# KSF Service - Agent Development Guide

This guide provides essential information for agentic coding agents working on the KSF (Kalamoon Security Force) service codebase.

## Project Overview

Go-based REST API service for security force management using Clean Architecture with Gorilla Mux, GORM, MySQL, and Redis.

## Development Commands

### Build and Test
```bash
# Format code
go fmt ./...

# Vet for issues
go vet ./...

# Run all tests
go test ./...

# Run specific package tests
go test ./pkg/users/model/

# Run specific test function
go test -v -run TestUserRepository_CreateUser ./pkg/users/model/

# Run specific test file
go test -v ./pkg/users/model/users_test.go

# Run tests with coverage
go test -cover ./...
go test -coverprofile=coverage.out ./... && go tool cover -html=coverage.out

# Build binary
go build -o ksf-service main.go
```

### Development Server
```bash
# Run with hot reload (if using air)
air

# Or standard run
go run main.go
```

## Code Architecture

### Package Structure (4-Layer Clean Architecture)
Each module follows this pattern:
```
pkg/{module}/
├── model/           # Data models, validation, database schema
├── repository/      # Database operations and queries  
├── usecase/         # Business logic and orchestration
├── api/            # HTTP handlers and routing
└── init/           # Module initialization
```

**Strict Rules:**
- NEVER bypass layers (e.g., api → repository directly)
- Model defines data structures and validation only
- Repository handles ONLY database operations
- UseCase contains business logic and orchestrates repositories
- API handles ONLY HTTP request/response

### Import Organization
```go
import (
    // Standard library
    "encoding/json"
    "net/http"
    
    // External dependencies
    "github.com/gorilla/mux"
    "github.com/joho/godotenv"
    
    // Internal packages (grouped by module)
    "github.com/ksf-service/config/database"
    userModel "github.com/ksf-service/pkg/users/model"
    "github.com/ksf-service/utils/http"
)
```

## Code Style Guidelines

### Naming Conventions
- **Files**: `lowercase_with_underscores.go` (`users_handler.go`, `direct_message.go`)
- **Packages**: lowercase, single words preferred (`api`, `model`, `usecase`)
- **Functions**: PascalCase for exported, camelCase for unexported
- **Variables**: camelCase
- **Constants**: UPPER_SNAKE_CASE for public, PascalCase for type constants
- **Types**: PascalCase for structs and interfaces

### Error Handling
```go
// Standard pattern - always return errors
func (r *UserRepository) CreateUser(user *model.User) error {
    if err := r.db.Create(user).Error; err != nil {
        return err
    }
    return nil
}

// Use utils/exception for custom errors
import "github.com/ksf-service/utils/exception"

// Use utils/http for standardized HTTP responses
import "github.com/ksf-service/utils/http"
```

### Validation Pattern
Use `go-ozzo/ozzo-validation`:
```go
import "github.com/go-ozzo/ozzo-validation/v4"

func (u UserRequest) ValidateCreateUser() error {
    return validation.ValidateStruct(&u,
        validation.Field(&u.Firstname, validation.Required),
        validation.Field(&u.UserName, validation.Required, validation.Length(3, 50)),
    )
}
```

## API Development Standards

### Standard Response Format
```json
{
  "success": boolean,
  "data": object|array|null,
  "message": string,
  "token": string (optional),
  "error": object (optional),
  "metadata": object (optional)
}
```

### HTTP Status Codes
- 200, 201: Success
- 400: Validation errors
- 401: Unauthorized
- 403: Forbidden
- 404: Not found
- 500: Server errors

### Handler Pattern
```go
func CreateUserHandler(w http.ResponseWriter, r *http.Request) {
    // 1. Parse request
    var req model.UserRequest
    if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
        utilshttp.ErrorResponse(w, http.StatusBadRequest, "Invalid request body")
        return
    }
    
    // 2. Validate
    if err := req.ValidateCreateUser(); err != nil {
        utilshttp.ErrorResponse(w, http.StatusBadRequest, err.Error())
        return
    }
    
    // 3. Call use case
    useCase := usecase.NewUserUseCase(database.DB)
    result, err := useCase.CreateUser(req)
    if err != nil {
        utilshttp.ErrorResponse(w, http.StatusInternalServerError, err.Error())
        return
    }
    
    // 4. Send response
    utilshttp.SuccessResponse(w, http.StatusCreated, result, "User created successfully")
}
```

## Database Patterns

### GORM Model Structure
```go
type User struct {
    ID        uint           `json:"id" gorm:"primaryKey"`
    CreatedAt time.Time      `json:"created_at" gorm:"autoCreateTime"`
    UpdatedAt time.Time      `json:"updated_at" gorm:"autoUpdateTime"`
    DeletedAt gorm.DeletedAt `json:"-" gorm:"index"`
    
    // Fields with validation tags
    Firstname string `json:"firstname" gorm:"not null" validate:"required"`
    Email     string `json:"email" gorm:"uniqueIndex" validate:"required,email"`
    
    // Relationships
    RoleID uint   `json:"role_id" gorm:"not null"`
    Role   Role   `json:"role" gorm:"foreignKey:RoleID"`
}
```

### Repository Pattern
```go
type UserRepository interface {
    CreateUser(user *model.User) error
    GetUserByID(id uint) (*model.User, error)
    GetUsersWithPagination(page, limit int) ([]model.User, int64, error)
}

type userRepository struct {
    db *gorm.DB
}

func NewUserRepository(db *gorm.DB) UserRepository {
    return &userRepository{db: db}
}
```

## Authentication & Authorization

### JWT Middleware Stack
1. `AuthMiddleware` - Standard user authentication
2. `AuthMiddlewareAdmin` - Admin-only access  
3. `AuthMiddlewareGideon` - Gideon role access

### Role Hierarchy
- GIDEON (highest)
- ADMIN
- UNIT_HEAD
- TEAM_MEMBER
- MONITORING
- SURVEILLANCE
- ACCESS_CONTROL
- TRAFFIC_UNIT
- CROWD_CONTROL
- QUICK_RESPONSE

## Configuration

### Environment Variables
Use `.env` for local development, AWS Secrets Manager for production.
Key variables:
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
- `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`
- `JWT_SECRET`
- `AWS_ACCESS_KEY`, `AWS_SECRET_KEY`, `AWS_REGION`

## Testing

### Test Structure
```go
func TestUserRepository_CreateUser(t *testing.T) {
    // Setup
    db := setupTestDB()
    repo := NewUserRepository(db)
    
    // Test
    user := &model.User{Firstname: "Test", Email: "test@example.com"}
    err := repo.CreateUser(user)
    
    // Assert
    assert.NoError(t, err)
    assert.NotZero(t, user.ID)
}
```

## WebSocket Development

For real-time features (chat, messaging):
- Use Gorilla WebSocket
- Separate WebSocket handlers from HTTP
- Follow patterns in `pkg/direct_message/api/websocket_handler.go`

## File Upload Patterns

- Accept base64 encoded images
- Upload to S3 asynchronously using goroutines
- Store media URL in database
- Follow patterns in existing modules

## Required Actions for New Features

1. **Create 4-layer package structure**
2. **Add validation to model**
3. **Implement repository interface**
4. **Create use case with business logic**
5. **Build API handler with standard response format**
6. **Add authentication middleware as needed**
7. **Document endpoint in ALL_ENDPOINTS.md**
8. **Write comprehensive tests**

## Deployment Notes

- Docker multi-stage builds
- GitLab CI/CD pipeline to AWS ECS
- Environment-specific configurations
- Health check endpoints: `/` and `/health`

## Security Guidelines

- Never log sensitive data
- Use parameterized queries (GORM handles this)
- Validate all inputs
- Use HTTPS in production
- Implement rate limiting for public endpoints
- Follow OWASP best practices

## Performance Considerations

- Use Redis for caching and sessions
- Implement pagination for large datasets
- Use goroutines for async operations
- Optimize database queries with proper indexes
- Monitor memory usage in long-running processes