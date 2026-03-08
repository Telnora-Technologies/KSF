package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"time"
)

// Example client to test the AI assistance endpoint

type QueryRequest struct {
	Query  string `json:"query"`
	UserID uint   `json:"user_id,omitempty"`
}

type QueryResponse struct {
	Question       string      `json:"question"`
	Answer         string      `json:"answer"`
	DataFetched    interface{} `json:"data_fetched,omitempty"`
	EndpointUsed   string      `json:"endpoint_used,omitempty"`
	Timestamp      time.Time   `json:"timestamp"`
	ProcessingTime string      `json:"processing_time"`
}

type APIResponse struct {
	Success bool          `json:"success"`
	Data    QueryResponse `json:"data"`
	Message string        `json:"message"`
}

func main() {
	// Test queries
	queries := []string{
		"How many active users do we have?",
		"What units exist in the organization?",
		"Tell me about the current operations",
		"What are the performance metrics for all units?",
	}

	client := &http.Client{Timeout: 60 * time.Second}
	baseURL := "http://localhost:4100"
	endpoint := baseURL + "/api/v1/ai/query"

	for _, query := range queries {
		fmt.Printf("\n=== Query: %s ===\n", query)

		reqBody := QueryRequest{
			Query:  query,
			UserID: 1,
		}

		jsonBody, err := json.Marshal(reqBody)
		if err != nil {
			log.Printf("Error marshaling request: %v", err)
			continue
		}

		req, err := http.NewRequest(http.MethodPost, endpoint, bytes.NewBuffer(jsonBody))
		if err != nil {
			log.Printf("Error creating request: %v", err)
			continue
		}

		req.Header.Set("Content-Type", "application/json")
		// Add your auth token here if needed
		// req.Header.Set("Authorization", "Bearer YOUR_TOKEN")

		resp, err := client.Do(req)
		if err != nil {
			log.Printf("Error making request: %v", err)
			continue
		}

		body, err := io.ReadAll(resp.Body)
		resp.Body.Close()

		if err != nil {
			log.Printf("Error reading response: %v", err)
			continue
		}

		var apiResp APIResponse
		if err := json.Unmarshal(body, &apiResp); err != nil {
			log.Printf("Error unmarshaling response: %v", err)
			fmt.Printf("Response: %s\n", string(body))
			continue
		}

		if !apiResp.Success {
			fmt.Printf("Error: %s\n", apiResp.Message)
			continue
		}

		fmt.Printf("Answer: %s\n", apiResp.Data.Answer)
		fmt.Printf("Endpoint Used: %s\n", apiResp.Data.EndpointUsed)
		fmt.Printf("Processing Time: %s\n", apiResp.Data.ProcessingTime)

		time.Sleep(2 * time.Second) // Rate limiting
	}
}
