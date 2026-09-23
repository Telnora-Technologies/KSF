package model

// EscalateSeverityRequest is the body for POST /crowd_control/incident/{id}/escalate-severity.
type EscalateSeverityRequest struct {
	Severity string `json:"severity"`
}

// AddNoteRequest is the body for POST /crowd_control/incident/{id}/note.
type AddNoteRequest struct {
	Note string `json:"note"`
}

// ReportAndNotifyRequest is the body for the atomic POST /crowd_control/report
// endpoint: it creates a crowd_control incident and, in the same request,
// optionally fires a targeted broadcast to the selected recipients.
type ReportAndNotifyRequest struct {
	Type             string   `json:"type"`
	Description      string   `json:"description"`
	Severity         string   `json:"severity"`
	Location         string   `json:"location"`
	Region           string   `json:"region"`
	MediaURLs        []string `json:"media_urls"`
	ReportingOfficer string   `json:"reporting_officer"`
	OfficerContact   string   `json:"officer_contact"`
	NotifyQRF        bool     `json:"notify_qrf"`
	NotifyGideon     bool     `json:"notify_gideon"`
	NotifyAdmin      bool     `json:"notify_admin"`
	Emergency        bool     `json:"emergency"`
	// OperationId is the operation the reporter chose when they are rostered
	// on more than one active operation. Verified server-side.
	OperationId *uint `json:"operation_id,omitempty"`
}

// UploadMediaRequest is the body for POST /crowd_control/media. Media is
// carried as a base64 data URI ("data:<mime>;base64,...."), matching the
// convention already used across incident/VIP-pass/broadcast-audio uploads.
type UploadMediaRequest struct {
	Media string `json:"media"`
}

// UploadMediaResponse returns the S3 URL of the uploaded item.
type UploadMediaResponse struct {
	URL string `json:"url"`
}
