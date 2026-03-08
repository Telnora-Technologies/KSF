package http

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
)

func MakeRequest2(url, method string, data interface{}, headers interface{}) (interface{}, error) {
	// Prepare the request body
	var body io.Reader
	if method != http.MethodGet && data != nil {
		jsonData, err := json.Marshal(data)
		if err != nil {
			return nil, err
		}
		body = bytes.NewBuffer(jsonData)
	}
	// Create the request
	if method == http.MethodGet && data != nil {
		//to handle the url encoded cases
		if reader, ok := data.(*strings.Reader); ok {
			body = reader
		}
	}
	req, err := http.NewRequest(method, url, body)
	if err != nil {
		return nil, err
	}

	if headers != nil {
		if headerMap, ok := headers.(map[string]string); ok {
			for key, value := range headerMap {
				req.Header.Set(key, value)
			}
		}
	}
	// Perform the request
	client := &http.Client{}
	resp, err := client.Do(req)

	if err != nil {
		return nil, err
	}
	if resp.StatusCode != 200 && resp.StatusCode != 201 && resp.StatusCode != 202 {
		//log.Println(resp)
		// handle non-success status codes if needed
		responseBody, _ := getResponseBody(resp)
		log.Println("Error here direct", responseBody)
		return nil, fmt.Errorf("unexpected status code: %d %s", resp.StatusCode, resp.Status)
	}
	log.Println("Request URL:", url)
	log.Println("Response status code:", resp.StatusCode)

	responseBody, err := getResponseBody(resp)
	if err != nil {
		//log.Println("Error reading response body:", err)
		return nil, err
	}
	return responseBody, nil

}

func getResponseBody(resp *http.Response) (interface{}, error) {
	if resp == nil {
		return "", errors.New("response is nil")
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", fmt.Errorf("failed to read response body: %w", err)
	}

	var result interface{}
	if err := json.Unmarshal(body, &result); err != nil {
		//log.Println("Original response", body)
		//fmt.Println("error in json", err)
		return "", errors.New("failed to parse JSON response")
	}

	return result, nil
}
