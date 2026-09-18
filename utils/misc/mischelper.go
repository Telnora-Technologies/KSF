package misc

import (
	"context"
	"encoding/base64"
	"encoding/csv"
	"fmt"
	"io"
	"log"
	math "math/rand"
	"mime"
	"mime/multipart"
	"os"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
	userModel "github.com/ksf-service/pkg/users/model"
)

func GenerateRandomDigits(length int) string {
	SeededRand := math.New(math.NewSource(time.Now().UnixNano()))
	numberCharSet := "0123456789"
	b := make([]byte, length)
	for i := range b {
		b[i] = numberCharSet[SeededRand.Intn(len(numberCharSet))]
	}

	randomNumbers := fmt.Sprintf("%s", string(b))

	return randomNumbers
}

// convert struct to object incase of payload here
func ConvertStructToMap(obj interface{}) map[string]interface{} {
	result := make(map[string]interface{})
	val := reflect.ValueOf(obj)
	typ := reflect.TypeOf(obj)

	for i := 0; i < val.NumField(); i++ {
		field := typ.Field(i)
		result[field.Name] = val.Field(i).Interface()
	}
	return result
}

func ParseBase64Image(input string) ([]byte, string, error) {
	// Expected format: "data:image/png;base64,....."
	if !strings.HasPrefix(input, "data:") {
		return nil, "", fmt.Errorf("invalid base64  data")
	}

	parts := strings.SplitN(input, ",", 2)
	if len(parts) != 2 {
		return nil, "", fmt.Errorf("malformed base64 string")
	}

	// Extract content type and data
	meta := parts[0]
	data := parts[1]

	mimeType := strings.TrimSuffix(strings.TrimPrefix(meta, "data:"), ";base64")

	decoded, err := base64.StdEncoding.DecodeString(data)
	if err != nil {
		return nil, "", err
	}

	log.Println("content type", mimeType)
	return decoded, mimeType, nil
}

func UploadItemToS3(data []byte, contentType string, opts ...map[string]string) (string, error) {
	var (
		BucketName = os.Getenv("S3_BUCKET_NAME")
		Region     = os.Getenv("AWS_REGION")
		KeyPrefix  = "photos/"
	)
	// Generate a unique filename
	log.Println("--------- content type parsed --------", contentType)
	exts, _ := mime.ExtensionsByType(contentType)
	log.Println("----- mime type --------", exts)
	ext := ".jpg"
	if len(opts) > 0 {
		if v, ok := opts[0]["path_prefix"]; ok {
			KeyPrefix = v
		}
		if v, ok := opts[0]["extension"]; ok {
			ext = v
		}
	}

	if len(exts) > 0 {
		ext = exts[0]
		log.Println("==== file extension ========")
	}

	filename := fmt.Sprintf("file_%d%s", time.Now().UnixNano(), ext)

	cfg, err := config.LoadDefaultConfig(context.TODO(), config.WithRegion(Region))
	if err != nil {
		log.Fatalf("failed to load AWS config: %v", err)
	}
	s3Client := s3.NewFromConfig(cfg)

	key := KeyPrefix + filename
	_, err = s3Client.PutObject(context.TODO(), &s3.PutObjectInput{
		Bucket:      &BucketName,
		Key:         &key,
		Body:        strings.NewReader(string(data)),
		ContentType: &contentType,
		ACL:         types.ObjectCannedACLPublicRead,
	})

	if err != nil {
		return "", fmt.Errorf("failed to upload file to S3: %v", err)
	}

	return fmt.Sprintf("https://%s.s3.%s.amazonaws.com/%s", BucketName, Region, key), nil
}

func ReadCSVFile(file multipart.File, creator userModel.Users) ([]userModel.OtherUsers, error) {
	defer file.Close()
	reader := csv.NewReader(file)
	// Optional: If your CSV has headers
	headers, err := reader.Read()
	if err != nil {
		return []userModel.OtherUsers{}, fmt.Errorf("failed to read headers: %w", err)
	}
	fmt.Println("Headers:", headers)
	validHeaders := []string{"name", "identity", "contact", "plate_number", "tag"}
	//loop through the headers, ensure they carry the right names
	for i := range validHeaders {
		field := validHeaders[i]
		found := slices.Contains(headers, field)
		if !found {
			return []userModel.OtherUsers{}, fmt.Errorf("missing header: %s", field)
		}
	}
	otherUsers := []userModel.OtherUsers{}
	// Loop through rows
	for {
		record, err := reader.Read()
		if err == io.EOF {
			break // finished reading
		}
		if err != nil {
			return []userModel.OtherUsers{}, fmt.Errorf("failed to read row: %w", err)
		}
		// Process each record (record is []string)
		fmt.Println("Row:", record)
		// You can map record to your struct here
		var user userModel.OtherUsers
		for i, value := range record {
			switch headers[i] {
			case "name":
				user.Name = value
			case "identity":
				user.Identity = value
			case "contact":
				user.Contact = value
			case "plate_number":
				user.PlateNumber = value
			case "tag":
				user.Tag = value
			}
			user.Creator = &creator
		}
		otherUsers = append(otherUsers, user)
		fmt.Println("User:", user)
	}
	return otherUsers, nil
}

func ReadWorkforceCSVUserIDs(file multipart.File) ([]uint, error) {
	defer file.Close()
	reader := csv.NewReader(file)
	headers, err := reader.Read()
	if err != nil {
		return []uint{}, fmt.Errorf("failed to read headers: %w", err)
	}
	// Strip the invisible byte-order mark Excel's "CSV UTF-8" adds to the
	// first header, which would otherwise hide the user_id column.
	if len(headers) > 0 {
		headers[0] = strings.TrimPrefix(headers[0], "\xef\xbb\xbf")
	}
	validHeaders := []string{"user_id"}
	for i := range validHeaders {
		field := validHeaders[i]
		found := slices.Contains(headers, field)
		if !found {
			return []uint{}, fmt.Errorf("missing header: %s", field)
		}
	}
	unique := map[uint]struct{}{}
	for {
		record, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return []uint{}, fmt.Errorf("failed to read row: %w", err)
		}
		for i, value := range record {
			if headers[i] != "user_id" {
				continue
			}
			if value == "" {
				continue
			}
			parsed, err := strconv.ParseUint(value, 10, 32)
			if err != nil {
				return []uint{}, fmt.Errorf("invalid user_id: %s", value)
			}
			unique[uint(parsed)] = struct{}{}
		}
	}
	userIDs := make([]uint, 0, len(unique))
	for id := range unique {
		userIDs = append(userIDs, id)
	}
	return userIDs, nil
}
