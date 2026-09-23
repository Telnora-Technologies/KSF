package logger

import (
	"encoding/json"
	"log"
	"os"

	helper "github.com/ksf-service/utils/http"
	"github.com/ksf-service/utils/safego"
)

func SendLog(logTitle string, dat any) {
	//send to a go routing
	go func() {
		defer safego.Recover("logger.SendLog")

		url := os.Getenv("LOG_URL")
		//convert data to string and patch to logtitle
		if dat != nil {
			jsonData, err := json.Marshal(dat)
			if err != nil {
				log.Println("Error marshaling log data:", err)
				return
			}
			logTitle = logTitle + ": " + string(jsonData)
		}
		data := []byte(logTitle)
		header := map[string]string{
			"Content-Type":  "application/octet-stream",
			"Authorization": "Bearer " + os.Getenv("LOG_AUTH_TOKEN"),
		}
		_, err := helper.MakeRequest2(url, "POST", data, header)
		if err != nil {
			// This was previously commented out, so a misconfigured/down log
			// sink silently dropped every background log call with no trace
			// anywhere — violating this app's own rule that a background
			// task must never discard an error silently.
			log.Println("Error making request to logger:", err)
			return
		}
	}()
}
