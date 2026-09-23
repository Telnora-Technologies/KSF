package misc

import (
	"bytes"
	"strings"
	"testing"
)

func pad(head []byte, total int) []byte {
	out := make([]byte, total)
	copy(out, head)
	return out
}

func ftyp(brand string) []byte {
	return append([]byte{0x00, 0x00, 0x00, 0x18, 'f', 't', 'y', 'p'}, []byte(brand)...)
}

// Every allowed kind is recognised from its real opening bytes, whatever the
// phone called it, and stored with the right type and extension.
func TestInspectUpload_AllowedTypes(t *testing.T) {
	tests := []struct {
		name string
		head []byte
		mime string
		ext  string
		kind UploadKind
	}{
		{"jpeg photo", []byte{0xFF, 0xD8, 0xFF, 0xE0, 0, 0x10, 'J', 'F', 'I', 'F'}, "image/jpeg", ".jpg", KindImage},
		{"png photo", []byte("\x89PNG\r\n\x1a\n\x00\x00"), "image/png", ".png", KindImage},
		{"gif", []byte("GIF89a\x01\x00"), "image/gif", ".gif", KindImage},
		{"webp", []byte("RIFF\x24\x00\x00\x00WEBPVP8 "), "image/webp", ".webp", KindImage},
		{"heic photo", ftyp("heic"), "image/heic", ".heic", KindImage},
		{"avif photo", ftyp("avif"), "image/avif", ".avif", KindImage},
		{"pdf", []byte("%PDF-1.7\n"), "application/pdf", ".pdf", KindDocument},
		{"m4a voice note (what the app records)", ftyp("M4A "), "audio/mp4", ".m4a", KindAudio},
		{"mp4 video", ftyp("isom"), "video/mp4", ".mp4", KindVideo},
		{"mp4 video, other brand", ftyp("mp42"), "video/mp4", ".mp4", KindVideo},
		{"iPhone mov video", ftyp("qt  "), "video/quicktime", ".mov", KindVideo},
		{"3gp recording", ftyp("3gp4"), "video/3gpp", ".3gp", KindVideo},
		{"mp3 with tag", []byte("ID3\x03\x00\x00"), "audio/mpeg", ".mp3", KindAudio},
		{"mp3 raw frame", []byte{0xFF, 0xFB, 0x90, 0x00}, "audio/mpeg", ".mp3", KindAudio},
		{"aac", []byte{0xFF, 0xF1, 0x50, 0x80}, "audio/aac", ".aac", KindAudio},
		{"wav", []byte("RIFF\x24\x00\x00\x00WAVEfmt "), "audio/wav", ".wav", KindAudio},
		{"ogg", []byte("OggS\x00\x02"), "audio/ogg", ".ogg", KindAudio},
		{"webm", []byte{0x1A, 0x45, 0xDF, 0xA3, 0x01}, "video/webm", ".webm", KindVideo},
		{"amr voice", []byte("#!AMR\n"), "audio/amr", ".amr", KindAudio},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			info, ok := InspectUpload(tc.head)
			if !ok {
				t.Fatalf("expected to be accepted")
			}
			if info.Mime != tc.mime || info.Ext != tc.ext || info.Kind != tc.kind {
				t.Fatalf("got %+v, want %s %s %s", info, tc.mime, tc.ext, tc.kind)
			}
		})
	}
}

// Modern Office documents are accepted only when they really are Office files.
func TestInspectUpload_OfficeDocuments(t *testing.T) {
	docx := append([]byte("PK\x03\x04"), []byte("....[Content_Types].xml....word/document.xml")...)
	xlsx := append([]byte("PK\x03\x04"), []byte("....[Content_Types].xml....xl/workbook.xml")...)
	pptx := append([]byte("PK\x03\x04"), []byte("....[Content_Types].xml....ppt/presentation.xml")...)
	for name, tc := range map[string]struct {
		data []byte
		ext  string
	}{"docx": {docx, ".docx"}, "xlsx": {xlsx, ".xlsx"}, "pptx": {pptx, ".pptx"}} {
		info, ok := InspectUpload(tc.data)
		if !ok || info.Ext != tc.ext || info.Kind != KindDocument {
			t.Errorf("%s: got %+v ok=%v", name, info, ok)
		}
	}
	// the Office marker in the LAST part of a big file (the zip directory) counts too
	big := append([]byte("PK\x03\x04"), bytes.Repeat([]byte{0}, 200<<10)...)
	big = append(big, []byte("[Content_Types].xml word/document.xml")...)
	if info, ok := InspectUpload(big); !ok || info.Ext != ".docx" {
		t.Errorf("large docx not recognised: %+v ok=%v", info, ok)
	}
	// a plain zip could hold anything
	if _, ok := InspectUpload([]byte("PK\x03\x04hello.exe and other things")); ok {
		t.Errorf("a plain ZIP must be refused")
	}
}

// Things that must never be stored, however the phone labels them.
func TestInspectUpload_RefusedTypes(t *testing.T) {
	tests := map[string][]byte{
		"web page":          []byte("<html><script>alert(1)</script></html>"),
		"web page doctype":  []byte("<!DOCTYPE html><html>"),
		"svg picture":       []byte("<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>"),
		"windows program":   []byte("MZ\x90\x00\x03\x00\x00\x00"),
		"linux program":     []byte("\x7fELF\x02\x01\x01"),
		"shell script":      []byte("#!/bin/sh\nrm -rf /\n"),
		"plain text":        []byte("just some text"),
		"javascript":        []byte("alert('x');"),
		"avi video":         []byte("RIFF\x24\x00\x00\x00AVI LIST"),
		"legacy word (OLE)": {0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1},
		"rar archive":       []byte("Rar!\x1a\x07\x00"),
		"almost a png":      []byte("\x89PNG\r\nXX"),
		"ftyp box too big":  {0x7F, 0xFF, 0xFF, 0xFF, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'},
	}
	for name, data := range tests {
		if info, ok := InspectUpload(data); ok {
			t.Errorf("%s must be refused, was accepted as %+v", name, info)
		}
	}
}

func TestValidateUpload_EmptyAndTooBig(t *testing.T) {
	if _, err := ValidateUpload(nil); err == nil {
		t.Fatalf("an empty file must be refused")
	}
	if _, err := ValidateUpload([]byte{}); err == nil {
		t.Fatalf("an empty file must be refused")
	}

	jpegHead := []byte{0xFF, 0xD8, 0xFF, 0xE0}
	if _, err := ValidateUpload(pad(jpegHead, MaxImageBytes)); err != nil {
		t.Errorf("an image of exactly the limit must be accepted: %v", err)
	}
	err := func() error { _, e := ValidateUpload(pad(jpegHead, MaxImageBytes+1)); return e }()
	if err == nil || !strings.Contains(err.Error(), "too large") {
		t.Errorf("an image over 10 MB must be refused as too large, got %v", err)
	}

	mp4 := ftyp("isom")
	if _, err := ValidateUpload(pad(mp4, MaxMediaBytes)); err != nil {
		t.Errorf("a video of exactly the limit must be accepted: %v", err)
	}
	if _, err := ValidateUpload(pad(mp4, MaxMediaBytes+1)); err == nil {
		t.Errorf("a video over 25 MB must be refused")
	}
	// a big video is fine where a big photo is not
	if _, err := ValidateUpload(pad(mp4, MaxImageBytes+1)); err != nil {
		t.Errorf("a 10-25 MB video must be accepted: %v", err)
	}
}

func TestValidateUpload_ReturnsWhatItReallyIs(t *testing.T) {
	info, err := ValidateUpload(pad([]byte{0xFF, 0xD8, 0xFF}, 100))
	if err != nil || info.Mime != "image/jpeg" || info.Ext != ".jpg" {
		t.Fatalf("got %+v %v", info, err)
	}
}

// A hostile body is refused BEFORE it is decoded.
func TestParseBase64Image_RefusesOversizedText(t *testing.T) {
	huge := "data:image/png;base64," + strings.Repeat("A", maxBase64Chars)
	if _, _, err := ParseBase64Image(huge); err == nil || !strings.Contains(err.Error(), "too large") {
		t.Fatalf("expected a too-large refusal, got %v", err)
	}
	// a normal small upload still parses
	data, _, err := ParseBase64Image("data:image/png;base64,iVBORw0KGgo=")
	if err != nil || !bytes.HasPrefix(data, []byte("\x89PNG")) {
		t.Fatalf("a normal upload must still parse: %v %q", err, data)
	}
}

// The single upload door refuses a bad file itself, before any cloud call is
// made (so this needs no network and no cloud settings), and never stops the
// server.
func TestUploadItemToS3_RefusesBadFilesAtTheDoor(t *testing.T) {
	for name, data := range map[string][]byte{
		"web page sent as a photo": []byte("<html><script>alert(1)</script></html>"),
		"program sent as a photo":  []byte("MZ\x90\x00\x03\x00\x00\x00"),
		"empty":                    {},
	} {
		link, err := UploadItemToS3(data, "image/jpeg")
		if err == nil || link != "" {
			t.Errorf("%s: must be refused with an error and no link, got %q %v", name, link, err)
		}
	}
}

// Stored names are long, random, unique, and carry no timestamp.
func TestNewUploadFilename(t *testing.T) {
	seen := map[string]bool{}
	for i := 0; i < 2000; i++ {
		name, err := newUploadFilename(".jpg")
		if err != nil {
			t.Fatal(err)
		}
		if !strings.HasSuffix(name, ".jpg") || len(name) != 32+len(".jpg") {
			t.Fatalf("unexpected name %q", name)
		}
		if strings.HasPrefix(name, "file_") {
			t.Fatalf("the old clock-based name pattern must be gone: %q", name)
		}
		if seen[name] {
			t.Fatalf("duplicate name %q", name)
		}
		seen[name] = true
	}
}
