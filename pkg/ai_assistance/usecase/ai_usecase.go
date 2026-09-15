package usecase

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/ksf-service/pkg/ai_assistance/model"
	"github.com/ksf-service/utils/logger"
)

// allowedEndpointPatterns mirrors exactly the endpoints listed in the
// endpointPrompt below. The AI's chosen path is only ever validated against
// this list, never trusted outright — a hallucinated or prompt-injected
// response naming some other internal GET route (one not intended to be
// reachable "conversationally," and possibly gated more loosely than these
// 18) would otherwise be fetched with the user's forwarded token with no
// independent check at this boundary.
var allowedEndpointPatterns = []*regexp.Regexp{
	regexp.MustCompile(`^/api/v1/user$`),
	regexp.MustCompile(`^/api/v1/admin/users$`),
	regexp.MustCompile(`^/api/v1/auth/roles$`),
	regexp.MustCompile(`^/api/v1/admin/audit-logs/\d+$`),
	regexp.MustCompile(`^/api/v1/admin/analytics$`),
	regexp.MustCompile(`^/api/v1/units$`),
	regexp.MustCompile(`^/api/v1/operations$`),
	regexp.MustCompile(`^/api/v1/incident$`),
	regexp.MustCompile(`^/api/v1/admin/other-user$`),
	regexp.MustCompile(`^/api/v1/performance/all-units$`),
	regexp.MustCompile(`^/api/v1/shifts/user/\d+$`),
	regexp.MustCompile(`^/api/v1/blacklist$`),
	regexp.MustCompile(`^/api/v1/training$`),
	regexp.MustCompile(`^/api/v1/broadcast$`),
	regexp.MustCompile(`^/api/v1/transport/programs$`),
	regexp.MustCompile(`^/api/v1/transport/routes$`),
	regexp.MustCompile(`^/api/v1/access_control/badges$`),
	regexp.MustCompile(`^/api/v1/lost_and_found$`),
}

func isAllowedAIEndpoint(path string) bool {
	for _, pattern := range allowedEndpointPatterns {
		if pattern.MatchString(path) {
			return true
		}
	}
	return false
}

type AIUsecase struct {
	httpClient *http.Client
	aiProvider string
	aiAPIKey   string
	aiEndpoint string
	aiModel    string
}

// NewAIUsecase creates a new AI usecase instance
func NewAIUsecase() *AIUsecase {
	return &AIUsecase{
		httpClient: &http.Client{Timeout: 30 * time.Second},
		aiProvider: os.Getenv("AI_PROVIDER"),
		aiAPIKey:   os.Getenv("AI_API_KEY"),
		aiEndpoint: os.Getenv("AI_ENDPOINT"),
		aiModel:    os.Getenv("AI_MODEL"),
	}
}

// QueryAIWithAuth sends a query to the AI and processes the response with authentication
func (au *AIUsecase) QueryAIWithAuth(ctx context.Context, query string, authToken string) (*model.QueryResponse, error) {
	return au.queryAIInternal(ctx, query, authToken)
}

// QueryAI sends a query to the AI and processes the response
func (au *AIUsecase) QueryAI(ctx context.Context, query string) (*model.QueryResponse, error) {
	return au.queryAIInternal(ctx, query, "")
}

// queryAIInternal is the internal implementation. authToken is passed
// explicitly through the call chain rather than stored on AIUsecase — the
// usecase instance is a shared, package-level singleton (see InitAIUsecase),
// so storing the caller's token on it was a cross-request race: one user's
// concurrent query could read another user's token and forward it to
// permission-scoped internal endpoints.
func (au *AIUsecase) queryAIInternal(ctx context.Context, query string, authToken string) (*model.QueryResponse, error) {
	startTime := time.Now()

	// First, use AI to determine which endpoint to call
	endpointPrompt := fmt.Sprintf(`You are an API endpoint analyzer for the KSF (Kalamoon Security Force) system. 
Based on the user question below, determine the most relevant API endpoint to fetch data from.

User Question: "%s"

Available endpoints:
- GET /api/v1/user - Get current logged-in user profile
- GET /api/v1/admin/users - Get all users in the system
- GET /api/v1/auth/roles - Get all roles in the system
- GET /api/v1/admin/audit-logs/{user_id} - Get audit logs for a specific user
- GET /api/v1/admin/analytics - Get system-wide analytics and statistics
- GET /api/v1/units - Get all units
- GET /api/v1/operations - Get all operations
- GET /api/v1/incident - Get incidents reported by or assigned to the user
- GET /api/v1/admin/other-user - List all non-admin users
- GET /api/v1/performance/all-units - Get performance metrics for all units
- GET /api/v1/shifts/user/{user_id} - Get shifts for a specific user
- GET /api/v1/blacklist - List all blacklisted entries
- GET /api/v1/training - Get training sessions for the user
- GET /api/v1/broadcast - Get recent broadcast messages
- GET /api/v1/transport/programs - Get all transport programs
- GET /api/v1/transport/routes - Get all transport routes
- GET /api/v1/access_control/badges - Get all entry badges
- GET /api/v1/lost_and_found - Get all lost and found items

Instructions:
1. Respond with ONLY the HTTP METHOD and the PATH.
2. If the path contains {user_id}, try to infer if the user is asking about themselves or someone else.
3. If no specific endpoint matches, respond with: NO_MATCH

Format: METHOD /api/v1/endpoint/path`, query)

	endpointResponse, err := au.callAI(ctx, endpointPrompt)
	if err != nil {
		return nil, fmt.Errorf("failed to determine endpoint: %w", err)
	}

	endpoint := strings.TrimSpace(endpointResponse)
	// Handle cases where AI might include conversational text
	lines := strings.Split(endpoint, "\n")
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "GET ") || strings.HasPrefix(line, "POST ") {
			endpoint = line
			break
		}
	}

	logger.SendLog(fmt.Sprintf("Determined endpoint for query '%s': %s", query, endpoint), nil)

	// If no matching endpoint, try to answer from general knowledge
	if strings.Contains(endpoint, "NO_MATCH") {
		answerPrompt := fmt.Sprintf(`You are a helpful assistant for the KSF (Kalamoon Security Force) organization.

User Question: "%s"

Provide a helpful response based on general knowledge about KSF and security operations. If you don't have specific data, explain what you can do. Be concise and professional.`, query)

		answer, err := au.callAI(ctx, answerPrompt)
		if err != nil {
			return nil, fmt.Errorf("failed to generate response: %w", err)
		}

		return &model.QueryResponse{
			Question:       query,
			Answer:         answer,
			EndpointUsed:   "none",
			Timestamp:      time.Now(),
			ProcessingTime: time.Since(startTime).String(),
		}, nil
	}

	// Parse the endpoint to extract method and path
	parts := strings.Fields(endpoint)
	if len(parts) < 2 {
		return nil, fmt.Errorf("invalid endpoint format: %s", endpoint)
	}

	method := parts[0]
	path := parts[1]

	if !isAllowedAIEndpoint(path) {
		logger.SendLog(fmt.Sprintf("AI proposed a non-whitelisted endpoint, refusing to call it: %s %s", method, path), nil)
		return &model.QueryResponse{
			Question:       query,
			Answer:         "I don't have access to that data.",
			EndpointUsed:   "none",
			Timestamp:      time.Now(),
			ProcessingTime: time.Since(startTime).String(),
		}, nil
	}

	logger.SendLog(fmt.Sprintf("Calling internal endpoint: %s %s", method, path), nil)

	// Fetch data from the determined endpoint
	data, err := au.fetchFromEndpoint(ctx, method, path, authToken)
	if err != nil {
		logger.SendLog(fmt.Sprintf("Error fetching data from endpoint %s: %v", path, err), nil)
		// Don't fail completely, let AI handle the "no data" case
	}

	// Use AI to format the response
	answerPrompt := fmt.Sprintf(`You are a helpful assistant for the KSF (Kalamoon Security Force) organization.

User Question: "%s"

Context Data Fetched from System:
%s

Based on this data, provide a clear, concise, and professional answer. 
- If the data is empty or indicates an error, explain that you couldn't find the specific information.
- Highlight important names, dates, or status changes.
- If multiple items are returned, summarize them effectively.`, query, formatDataForPrompt(data))

	answer, err := au.callAI(ctx, answerPrompt)
	if err != nil {
		return nil, fmt.Errorf("failed to generate response: %w", err)
	}

	return &model.QueryResponse{
		Question:       query,
		Answer:         answer,
		DataFetched:    data,
		EndpointUsed:   fmt.Sprintf("%s %s", method, path),
		Timestamp:      time.Now(),
		ProcessingTime: time.Since(startTime).String(),
	}, nil
}

// callAI makes a request to the AI API
func (au *AIUsecase) callAI(ctx context.Context, prompt string) (string, error) {
	messages := []model.AIMessage{
		{
			Role:    "system",
			Content: "You are an intelligent assistant for the KSF (Kalamoon Security Force) management system. Your goal is to help users navigate the system and understand operational data.",
		},
		{
			Role:    "user",
			Content: prompt,
		},
	}

	requestBody := model.AIRequest{
		Model:    au.aiModel,
		Messages: messages,
	}

	jsonBody, err := json.Marshal(requestBody)
	if err != nil {
		return "", fmt.Errorf("failed to marshal request: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, au.aiEndpoint, bytes.NewBuffer(jsonBody))
	if err != nil {
		return "", fmt.Errorf("failed to create request: %w", err)
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", fmt.Sprintf("Bearer %s", au.aiAPIKey))

	resp, err := au.httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("failed to call AI API: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", fmt.Errorf("failed to read response: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("AI API returned status %d: %s", resp.StatusCode, string(body))
	}

	var aiResp model.AIResponse
	if err := json.Unmarshal(body, &aiResp); err != nil {
		return "", fmt.Errorf("failed to unmarshal response: %w", err)
	}

	if len(aiResp.Choices) == 0 {
		return "", fmt.Errorf("no response from AI")
	}

	return aiResp.Choices[0].Message.Content, nil
}

// fetchFromEndpoint fetches data from a specific API endpoint
func (au *AIUsecase) fetchFromEndpoint(ctx context.Context, method string, path string, authToken string) (interface{}, error) {
	port := os.Getenv("PORT")
	if port == "" {
		port = "4100" // Default port as per .env
	}
	baseURL := fmt.Sprintf("http://127.0.0.1:%s", port)
	url := baseURL + path

	// Only GET requests are currently supported for automated data fetching
	if method != "GET" {
		return nil, fmt.Errorf("only GET requests are supported for automated data fetching")
	}

	req, err := http.NewRequestWithContext(ctx, method, url, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err)
	}

	// Forward the original user's auth token to maintain their permissions
	if authToken != "" {
		req.Header.Set("Authorization", authToken)
	}

	resp, err := au.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch from internal endpoint: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("failed to read internal response: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("internal endpoint %s returned status %d", path, resp.StatusCode)
	}

	var data interface{}
	if err := json.Unmarshal(body, &data); err != nil {
		return nil, fmt.Errorf("failed to unmarshal internal response: %w", err)
	}

	return data, nil
}

// formatDataForPrompt formats data for use in an AI prompt
func formatDataForPrompt(data interface{}) string {
	if data == nil {
		return "No data available"
	}

	jsonBytes, err := json.MarshalIndent(data, "", "  ")
	if err != nil {
		return fmt.Sprintf("Could not format data: %v", err)
	}

	// Limit response size to avoid token limits
	result := string(jsonBytes)
	if len(result) > 2000 {
		result = result[:2000] + "\n... (truncated)"
	}

	return result
}
