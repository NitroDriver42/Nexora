package core

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Outcome zegt wat er met een batch moet gebeuren.
type Outcome int

const (
	Accepted Outcome = iota
	Retry            // tijdelijk: bewaren en later opnieuw
	Drop             // de server kan deze batch nooit aannemen
	Refused          // sleutel ingetrokken of geen toegang
)

type Result struct {
	Outcome    Outcome
	RetryAfter time.Duration
	ServerTime time.Time
	Detail     string
}

type Client struct {
	base string
	http *http.Client
}

// ValidateServer laat alleen https toe; http mag uitsluitend naar deze pc zelf (ontwikkelen en testen).
func ValidateServer(raw string) (string, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || strings.Trim(u.Path, "/") != "" {
		return "", errors.New("geef alleen het adres van de server op, bijvoorbeeld https://nexora.example.nl")
	}
	host := u.Hostname()
	ip := net.ParseIP(host)
	loopback := host == "localhost" || (ip != nil && ip.IsLoopback())
	if u.Scheme != "https" && !(u.Scheme == "http" && loopback) {
		return "", errors.New("de server moet https gebruiken; http mag alleen naar localhost")
	}
	return u.Scheme + "://" + u.Host, nil
}

func NewClient(server string) (*Client, error) {
	base, err := ValidateServer(server)
	if err != nil {
		return nil, err
	}
	return &Client{base: base, http: &http.Client{
		Timeout: 30 * time.Second,
		// Geen redirects volgen: de sleutel gaat alleen naar het adres dat de beheerder opgaf.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}, nil
}

var (
	// ErrRefused: de sleutel is ingetrokken of heeft geen toegang.
	ErrRefused = errors.New("toegang geweigerd")
	// ErrRejected: de server kan dit bericht nooit aannemen; opnieuw sturen heeft geen zin.
	ErrRejected = errors.New("bericht geweigerd")
)

type reply struct {
	raw     []byte
	status  int
	header  http.Header
	body    map[string]any
	message string
}

func (c *Client) post(ctx context.Context, path, credential string, body []byte) (*reply, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.base+path, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "nexora-agent/"+Version)
	if credential != "" {
		req.Header.Set("Authorization", "Bearer "+credential)
	}
	res, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 64_000))
	r := &reply{status: res.StatusCode, header: res.Header, raw: raw}
	_ = json.Unmarshal(raw, &r.body)
	r.message = fmt.Sprintf("HTTP %d", res.StatusCode)
	if text, ok := r.body["error"].(string); ok {
		r.message += ": " + clip(strings.ReplaceAll(text, "\n", " "), 200)
	}
	if details, ok := r.body["details"].([]any); ok && len(details) > 0 {
		r.message += clip(strings.ReplaceAll(fmt.Sprintf(" %v", details), "\n", " "), 400)
	}
	return r, nil
}

// Call stuurt JSON met de apparaatsleutel en leest het antwoord in out. Een geweigerde sleutel geeft ErrRefused.
func (c *Client) Call(ctx context.Context, path, credential string, in, out any) error {
	body, err := json.Marshal(in)
	if err != nil {
		return err
	}
	r, err := c.post(ctx, path, credential, body)
	if err != nil {
		return err
	}
	switch r.status {
	case http.StatusOK:
		return json.Unmarshal(r.raw, out)
	case http.StatusUnauthorized, http.StatusForbidden:
		return fmt.Errorf("%w: %s", ErrRefused, r.message)
	case http.StatusBadRequest, http.StatusRequestEntityTooLarge:
		return fmt.Errorf("%w: %s", ErrRejected, r.message)
	}
	return errors.New(r.message)
}

func (r *reply) serverTime() time.Time {
	t, err := http.ParseTime(r.header.Get("Date"))
	if err != nil {
		return time.Time{}
	}
	return t
}

// Enroll ruilt het eenmalige token in voor een apparaatsleutel.
func (c *Client) Enroll(ctx context.Context, token string) (Config, time.Time, error) {
	body, _ := json.Marshal(map[string]string{"token": token, "agent_version": Version})
	r, err := c.post(ctx, "/api/v1/enroll", "", body)
	if err != nil {
		return Config{}, time.Time{}, fmt.Errorf("server niet bereikbaar: %w", err)
	}
	if r.status != http.StatusCreated {
		return Config{}, time.Time{}, errors.New(r.message)
	}
	credential, _ := r.body["credential"].(string)
	component, _ := r.body["component_id"].(string)
	if !strings.HasPrefix(credential, "nxd_") || len(credential) != 68 {
		return Config{}, time.Time{}, errors.New("onverwacht antwoord van de server")
	}
	return Config{Server: c.base, ComponentID: component, EnrolledAt: time.Now().UTC(), Credential: credential}, r.serverTime(), nil
}

// Unenroll trekt de eigen sleutel in. Een sleutel die al is ingetrokken telt als gelukt.
func (c *Client) Unenroll(ctx context.Context, credential string) error {
	r, err := c.post(ctx, "/api/v1/unenroll", credential, nil)
	if err != nil {
		return fmt.Errorf("server niet bereikbaar: %w", err)
	}
	if r.status != http.StatusOK && r.status != http.StatusUnauthorized {
		return errors.New(r.message)
	}
	return nil
}

func (c *Client) Send(ctx context.Context, credential string, body []byte) Result {
	r, err := c.post(ctx, "/api/v1/ingest", credential, body)
	if err != nil {
		return Result{Outcome: Retry, Detail: err.Error()}
	}
	out := Result{Detail: r.message, ServerTime: r.serverTime()}
	switch {
	case r.status >= 200 && r.status < 300:
		out.Outcome = Accepted
		out.Detail = ""
		if n, _ := r.body["rejected_metrics"].(float64); n > 0 {
			out.Detail = clip(fmt.Sprintf("%.0f metingen geweigerd: %v", n, r.body["rejections"]), 400)
		}
	case r.status == http.StatusUnauthorized || r.status == http.StatusForbidden:
		out.Outcome = Refused
	case r.status == http.StatusBadRequest || r.status == http.StatusConflict || r.status == http.StatusRequestEntityTooLarge || r.status == http.StatusUnsupportedMediaType:
		out.Outcome = Drop
	default: // 408, 429, 5xx, maar ook een 404 of redirect van een proxy tijdens onderhoud
		out.Outcome = Retry
		if s, err := strconv.Atoi(r.header.Get("Retry-After")); err == nil && s > 0 {
			out.RetryAfter = min(time.Duration(s)*time.Second, time.Hour)
		}
	}
	return out
}
