package model

import "time"

// QueryRequest represents an AI query
type QueryRequest struct {
	Query  string `json:"query"`
	UserID uint   `json:"user_id,omitempty"`
}

// QueryResponse represents the response from AI processing
type QueryResponse struct {
	Question       string      `json:"question"`
	Answer         string      `json:"answer"`
	DataFetched    interface{} `json:"data_fetched,omitempty"`
	EndpointUsed   string      `json:"endpoint_used,omitempty"`
	Timestamp      time.Time   `json:"timestamp"`
	ProcessingTime string      `json:"processing_time"`
}

// AIMessage represents a message for the AI API
type AIMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// AIRequest represents the request to send to the AI API
type AIRequest struct {
	Model    string      `json:"model"`
	Messages []AIMessage `json:"messages"`
}

// AIResponse represents the response from the AI API
type AIResponse struct {
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	} `json:"choices"`
}

// EndpointConfig maps AI queries to API endpoints
type EndpointConfig struct {
	Pattern     string
	Endpoint    string
	Method      string
	Description string
	QueryType   string // "users", "incidents", "operations", "units", etc.
}
