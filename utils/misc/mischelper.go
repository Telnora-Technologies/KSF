package misc

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/csv"
	"fmt"
	"io"
	"log"
	math "math/rand"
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

// EscapeLikeWildcards escapes MySQL LIKE's own wildcard characters (% and _,
// plus the escape character itself) so a search value that merely CONTAINS
// one of them is matched literally instead of as a pattern. Pair with
// `... LIKE ? ESCAPE '\\\\'` in the query. G10: several searches across the
// app built a LIKE pattern straight from user input with no escaping, so
// typing a literal % or _ into a search box silently widened (or narrowed)
// the match in a way nobody typing it intended - not a SQL injection risk
// (values are already passed as parameters, never interpolated into the
// query text), just a wildcard-matching one. Already used, under a local
// copy of this same function, by pkg/rule_engine's blacklist-name matching.
func EscapeLikeWildcards(s string) string {
	replacer := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return replacer.Replace(s)
}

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
	// Refuse an oversized body before spending memory decoding it.
	if len(input) > maxBase64Chars {
		return nil, "", fmt.Errorf("the file is too large")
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
	if len(opts) > 0 {
		if v, ok := opts[0]["path_prefix"]; ok {
			KeyPrefix = v
		}
	}

	// The single gate for every upload in the system: judge the file by its
	// bytes (the label the phone sent, `contentType`, is NOT trusted), refuse
	// anything not on the allow-list or over its size limit, and store it with
	// the type and extension the bytes really have.
	info, err := ValidateUpload(data)
	if err != nil {
		log.Printf("upload refused: sent as %q (%d bytes): %v", contentType, len(data), err)
		return "", err
	}
	contentType = info.Mime

	// An unguessable name, not one built from the clock.
	filename, err := newUploadFilename(info.Ext)
	if err != nil {
		return "", err
	}

	cfg, err := config.LoadDefaultConfig(context.TODO(), config.WithRegion(Region))
	if err != nil {
		// Was log.Fatalf, which stopped the WHOLE server for every user because
		// of one upload; now it is just an error for this upload.
		return "", fmt.Errorf("failed to load AWS config: %w", err)
	}
	s3Client := s3.NewFromConfig(cfg)

	key := KeyPrefix + filename
	_, err = s3Client.PutObject(context.TODO(), &s3.PutObjectInput{
		Bucket:      &BucketName,
		Key:         &key,
		Body:        bytes.NewReader(data),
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
