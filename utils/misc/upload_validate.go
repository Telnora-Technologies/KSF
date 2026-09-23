package misc

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"fmt"
)

// Uploads are judged by their BYTES, never by the label the phone sends: the
// label is free text (Training sends "application/<file extension>", every video
// is labelled mp4, ...), and a hostile sender can call anything "image/jpeg".
// Only photos, audio, video, PDF and modern Office documents are accepted; the
// stored type and file extension come from what the bytes really are.

// Size limits, checked BEFORE the file is held in memory or sent anywhere.
const (
	MaxImageBytes = 10 << 20 // 10 MB
	MaxMediaBytes = 25 << 20 // 25 MB: audio, video, PDF and Office documents

	// maxBase64Chars caps the text form of an upload before it is decoded
	// (base64 is 4/3 the size of the file), so a huge body is refused cheaply.
	maxBase64Chars = 34 << 20
)

type UploadKind string

const (
	KindImage    UploadKind = "image"
	KindAudio    UploadKind = "audio"
	KindVideo    UploadKind = "video"
	KindDocument UploadKind = "document"
)

// UploadInfo is what an accepted upload really is.
type UploadInfo struct {
	Mime string
	Ext  string
	Kind UploadKind
}

// InspectUpload works out what the bytes are from their opening signature. The
// second result is false for anything not on the allow-list (web pages, scripts,
// programs, archives, SVG, ...).
func InspectUpload(b []byte) (UploadInfo, bool) {
	switch {
	case len(b) >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF:
		return UploadInfo{"image/jpeg", ".jpg", KindImage}, true
	case bytes.HasPrefix(b, []byte("\x89PNG\r\n\x1a\n")):
		return UploadInfo{"image/png", ".png", KindImage}, true
	case bytes.HasPrefix(b, []byte("GIF87a")) || bytes.HasPrefix(b, []byte("GIF89a")):
		return UploadInfo{"image/gif", ".gif", KindImage}, true
	case len(b) >= 12 && bytes.HasPrefix(b, []byte("RIFF")) && bytes.Equal(b[8:12], []byte("WEBP")):
		return UploadInfo{"image/webp", ".webp", KindImage}, true
	case len(b) >= 12 && bytes.HasPrefix(b, []byte("RIFF")) && bytes.Equal(b[8:12], []byte("WAVE")):
		return UploadInfo{"audio/wav", ".wav", KindAudio}, true
	case bytes.HasPrefix(b, []byte("%PDF-")):
		return UploadInfo{"application/pdf", ".pdf", KindDocument}, true
	case bytes.HasPrefix(b, []byte("OggS")):
		return UploadInfo{"audio/ogg", ".ogg", KindAudio}, true
	case bytes.HasPrefix(b, []byte{0x1A, 0x45, 0xDF, 0xA3}):
		return UploadInfo{"video/webm", ".webm", KindVideo}, true
	case bytes.HasPrefix(b, []byte("#!AMR")):
		return UploadInfo{"audio/amr", ".amr", KindAudio}, true
	case bytes.HasPrefix(b, []byte("ID3")):
		return UploadInfo{"audio/mpeg", ".mp3", KindAudio}, true
	}

	// MPEG audio without a tag, and raw AAC (ADTS): a frame sync then flag bits.
	if len(b) >= 2 && b[0] == 0xFF {
		if b[1]&0xF6 == 0xF0 {
			return UploadInfo{"audio/aac", ".aac", KindAudio}, true
		}
		if b[1]&0xE0 == 0xE0 && b[1]&0x06 != 0 && (b[1]>>3)&0x03 != 1 {
			return UploadInfo{"audio/mpeg", ".mp3", KindAudio}, true
		}
	}

	// MP4 family (mp4, m4a, mov, 3gp, HEIC, AVIF): a small "ftyp" box first,
	// whose brand says which.
	if len(b) >= 12 && bytes.Equal(b[4:8], []byte("ftyp")) {
		size := uint32(b[0])<<24 | uint32(b[1])<<16 | uint32(b[2])<<8 | uint32(b[3])
		if size >= 8 && size <= 4096 {
			return inspectFtyp(string(b[8:12])), true
		}
	}

	if info, ok := inspectOffice(b); ok {
		return info, true
	}
	return UploadInfo{}, false
}

func inspectFtyp(brand string) UploadInfo {
	switch brand {
	case "heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1":
		return UploadInfo{"image/heic", ".heic", KindImage}
	case "avif", "avis":
		return UploadInfo{"image/avif", ".avif", KindImage}
	case "M4A ", "M4B ", "M4P ", "F4A ":
		return UploadInfo{"audio/mp4", ".m4a", KindAudio}
	case "qt  ":
		return UploadInfo{"video/quicktime", ".mov", KindVideo}
	}
	if len(brand) >= 3 {
		switch brand[:3] {
		case "3gp", "3ge", "3gg":
			return UploadInfo{"video/3gpp", ".3gp", KindVideo}
		case "3g2":
			return UploadInfo{"video/3gpp2", ".3g2", KindVideo}
		}
	}
	return UploadInfo{"video/mp4", ".mp4", KindVideo}
}

// inspectOffice recognises modern Office files (docx, xlsx, pptx): a ZIP that
// carries [Content_Types].xml and the part folder of one Office application. A
// plain ZIP (which could hold anything) is not accepted.
func inspectOffice(b []byte) (UploadInfo, bool) {
	if !bytes.HasPrefix(b, []byte("PK\x03\x04")) {
		return UploadInfo{}, false
	}
	head := b
	if len(head) > 4096 {
		head = head[:4096]
	}
	tail := b
	if len(tail) > 128<<10 {
		tail = tail[len(tail)-(128<<10):]
	}
	hasTypes := bytes.Contains(head, []byte("[Content_Types].xml")) || bytes.Contains(tail, []byte("[Content_Types].xml"))
	if !hasTypes {
		return UploadInfo{}, false
	}
	has := func(marker string) bool {
		return bytes.Contains(head, []byte(marker)) || bytes.Contains(tail, []byte(marker))
	}
	switch {
	case has("word/"):
		return UploadInfo{"application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".docx", KindDocument}, true
	case has("xl/"):
		return UploadInfo{"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".xlsx", KindDocument}, true
	case has("ppt/"):
		return UploadInfo{"application/vnd.openxmlformats-officedocument.presentationml.presentation", ".pptx", KindDocument}, true
	}
	return UploadInfo{}, false
}

// ValidateUpload accepts a file only if its bytes are an allowed type and within
// that type's size limit.
func ValidateUpload(data []byte) (UploadInfo, error) {
	if len(data) == 0 {
		return UploadInfo{}, fmt.Errorf("the file is empty")
	}
	info, ok := InspectUpload(data)
	if !ok {
		return UploadInfo{}, fmt.Errorf("this kind of file is not allowed: only photos, audio, video, PDF and Office documents can be uploaded")
	}
	limit := MaxMediaBytes
	if info.Kind == KindImage {
		limit = MaxImageBytes
	}
	if len(data) > limit {
		return UploadInfo{}, fmt.Errorf("the file is too large: %s files can be at most %d MB", info.Kind, limit>>20)
	}
	return info, nil
}

// newUploadFilename returns an unguessable stored name (128 random bits), so a
// stored file cannot be found by trying names near an upload's time. The old
// name was "file_<clock nanoseconds>".
func newUploadFilename(ext string) (string, error) {
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", fmt.Errorf("could not generate a file name: %w", err)
	}
	return hex.EncodeToString(raw[:]) + ext, nil
}
