package cmd

import (
	"io"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/middleware"
	"github.com/ksf-service/utils/logger"

	broadcastInit "github.com/ksf-service/pkg/Broadcast/init"
	TrainingInit "github.com/ksf-service/pkg/Training/init"
	accessControlInit "github.com/ksf-service/pkg/access_control/init"
	adminInit "github.com/ksf-service/pkg/admin/init"
	analyticsInit "github.com/ksf-service/pkg/analytics/init"
	assistantInit "github.com/ksf-service/pkg/assistant/init"
	attendanceInit "github.com/ksf-service/pkg/attendance/init"
	attendanceUsecase "github.com/ksf-service/pkg/attendance/usecase"
	blacklistInit "github.com/ksf-service/pkg/blacklist/init"
	bulkJobInit "github.com/ksf-service/pkg/bulkjob/init"
	chatInit "github.com/ksf-service/pkg/chat/init"
	crowdControlInit "github.com/ksf-service/pkg/crowd_control/init"
	financeInit "github.com/ksf-service/pkg/finance/init"
	findingsInit "github.com/ksf-service/pkg/findings/init"
	geofencingInit "github.com/ksf-service/pkg/geofencing/init"
	guideInit "github.com/ksf-service/pkg/guide/init"
	incidentInit "github.com/ksf-service/pkg/incident/init"
	insightsInit "github.com/ksf-service/pkg/insights/init"
	inventoryInit "github.com/ksf-service/pkg/inventory/init"
	lostFoundInit "github.com/ksf-service/pkg/lost_and_found/init"
	lostPassRequestInit "github.com/ksf-service/pkg/lost_pass_request/init"
	notificationsInit "github.com/ksf-service/pkg/notifications/init"
	operationMapInit "github.com/ksf-service/pkg/operation_map/init"
	operationsInit "github.com/ksf-service/pkg/operations/init"
	opsRecordInit "github.com/ksf-service/pkg/opsrecord/init"
	parkingInit "github.com/ksf-service/pkg/parking/init"
	performanceInit "github.com/ksf-service/pkg/performance/init"
	presenceInit "github.com/ksf-service/pkg/presence/init"
	routineCheckInit "github.com/ksf-service/pkg/routine_check/init"
	ruleEngineInit "github.com/ksf-service/pkg/rule_engine/init"
	secretariatInit "github.com/ksf-service/pkg/secretariat/init"
	shiftsInit "github.com/ksf-service/pkg/shifts/init"
	specialRolesInit "github.com/ksf-service/pkg/special_roles/init"
	systemSettingsInit "github.com/ksf-service/pkg/system_settings/init"
	trafficControlInit "github.com/ksf-service/pkg/traffic_control/init"
	transportInit "github.com/ksf-service/pkg/transport/init"
	tutorInit "github.com/ksf-service/pkg/tutor/init"
	userInit "github.com/ksf-service/pkg/users/init"
	usersUsecase "github.com/ksf-service/pkg/users/usecase"
	workforceInit "github.com/ksf-service/pkg/workforce/init"

	sentrynegroni "github.com/getsentry/sentry-go/negroni"
	"github.com/gorilla/mux"
	"github.com/joho/godotenv"
	"github.com/urfave/negroni"
	"go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp"
	"gopkg.in/natefinch/lumberjack.v2"
)

// HandleInit handles the initialization of the project
func Initialize() {
	godotenv.Load()
	// connect to database
	database.ConnectDB()
	// connect to redis
	database.ConnectRedis()
	// initialize logger
	InitializeLogger()
}

// initialize daily log rotation
func InitializeLogger() {
	logFile := &lumberjack.Logger{
		Filename:   "logs/app-" + time.Now().Format("2006-01-02") + ".log",
		MaxSize:    10, // megabytes
		MaxBackups: 7,
		MaxAge:     28, // days
		Compress:   true,
	}
	// Create a multi-writer (log to file & console)
	multiWriter := io.MultiWriter(os.Stdout, logFile)
	log.SetOutput(multiWriter)
	log.SetFlags(log.Ldate | log.Ltime | log.Lshortfile)
	log.Println("Logger initialized!")

	logger.SendLog("Logger initialized at "+time.Now().Format("2006-01-02 15:04:05")+" with daily rotation."+
		"\nLog file path: "+logFile.Filename, nil)
}

// register middleare and default routing
func RegisterMiddleware(router *mux.Router) http.Handler {
	// negroni.Classic() without its own logger: that one wrote the full address of every request, which would put
	// the secret of a public link in the log. AccessLogger writes the same line with that part hidden.
	n := negroni.New(negroni.NewRecovery(), middleware.NewAccessLogger(), negroni.NewStatic(http.Dir("public")))
	n.Use(negroni.HandlerFunc(middleware.LimitRequestBody))
	n.Use(sentrynegroni.New(sentrynegroni.Options{Repanic: true}))
	n.Use(negroni.HandlerFunc(middleware.Secure().HandlerFuncWithNext))
	n.Use(middleware.Cors())
	// Quietly renews a sign-in pass that is getting old (see utils/session).
	n.Use(negroni.HandlerFunc(middleware.RenewSession))
	otelWrappedRouter := otelhttp.NewHandler(router, "ksf service service", otelhttp.WithSpanNameFormatter(func(operation string, r *http.Request) string {
		// This allows dynamic naming of the span based on the route.
		// Adjust according to your needs.
		return r.Method + " " + middleware.ScrubPath(r.URL.Path)
	}))
	n.UseHandler(otelWrappedRouter)
	router.HandleFunc("/", func(writer http.ResponseWriter, request *http.Request) {
		writer.Write([]byte("ksf service service is up and running..."))
	})

	router.HandleFunc("/health", func(writer http.ResponseWriter, request *http.Request) {
		writer.Write([]byte("Service is healthy"))
	})

	// WebSockets require an http.Hijacker-capable ResponseWriter. This used
	// to only bypass the OTel wrapper immediately before the router, but by
	// then Sentry/Secure/negroni's own Logger middleware — all applied via
	// n.Use() above — had already wrapped the ResponseWriter in a type that
	// doesn't implement http.Hijacker, so gorilla/websocket's Upgrade()
	// still failed with a 500 on every connection attempt. The bypass now
	// wraps the entire chain instead of just the OTel layer, so a websocket
	// upgrade reaches the router with the original, hijackable
	// ResponseWriter untouched.
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if isWebSocketRequest(r) {
			router.ServeHTTP(w, r)
			return
		}
		n.ServeHTTP(w, r)
	})
}

// websocketPaths is the allow-list of addresses actually allowed to skip the
// full security chain below. G7c: the old version of this check only looked
// at the Connection/Upgrade headers, which anyone can set on an ordinary
// request to ANY address, not just this one - that let a request to any
// other endpoint skip the request-size limit, Sentry error tracking, the
// security headers, and the cross-site check, just by adding those two
// headers. Signing in was never skipped (that's enforced separately, inside
// the router itself), but everything else in the chain was. Checking the
// real destination too, not just the headers, closes that off while still
// letting the one genuine websocket feature work exactly as before.
var websocketPaths = map[string]bool{
	"/api/v1/chat/ws": true,
}

func isWebSocketRequest(r *http.Request) bool {
	if !websocketPaths[r.URL.Path] {
		return false
	}
	connection := strings.ToLower(r.Header.Get("Connection"))
	upgrade := strings.ToLower(r.Header.Get("Upgrade"))
	return strings.Contains(connection, "upgrade") && upgrade == "websocket"
}

// register services
func RegisterServices(router *mux.Router) {
	// register services here
	bulkJobInit.InitBulkJob()
	userInit.InitUsers(router)
	adminInit.InitUsers(router)
	operationsInit.InitOperations(router)
	broadcastInit.InitBroadCast(router)
	notificationsInit.InitNotifications(router)
	workforceInit.InitWorkforce(router)
	incidentInit.InitIncident(router)
	chatInit.InitChat(router)
	// G7d: pkg/chat/usecase already imports pkg/users/usecase, so that package
	// can't import pkg/chat back without a cycle - wire the hook here instead,
	// where both are already in scope, so logout/suspension can forcibly close
	// a person's live chat connections.
	usersUsecase.DisconnectChatSockets = func(userID uint, reason string) {
		chatInit.GetWebSocketHub().DisconnectUser(userID, reason)
	}
	// new service
	crowdControlInit.InitCrowdControl(router)
	trafficControlInit.InitTrafficControl(router)
	lostFoundInit.InitLostAndFound(router)

	TrainingInit.InitTraining(router)
	shiftsInit.InitShifts(router)
	attendanceInit.InitAttendance(router)
	// Step 4: every location ping checks whether a checked-in person has left the
	// venue circle (attendance imports the users package, so it is wired here).
	usersUsecase.OnLocationUpdate = attendanceUsecase.CheckVenueExit
	presenceInit.InitPresence(router)
	operationMapInit.InitOperationMap(router)
	routineCheckInit.InitRoutineCheck(router)
	guideInit.InitGuide(router)
	assistantInit.InitAssistant(router)
	analyticsInit.InitAnalytics(router)
	inventoryInit.InitInventory(router)
	financeInit.InitFinance(router)
	secretariatInit.InitSecretariat(router)
	insightsInit.InitInsights(router)
	opsRecordInit.InitOpsRecord(router)
	findingsInit.InitFindings(router)
	tutorInit.InitTutor(router)
	blacklistInit.InitBlacklist(router)
	ruleEngineInit.InitRuleEngine(router)
	specialRolesInit.InitSpecialRoles(router)
	accessControlInit.InitAccessControl(router)
	performanceInit.InitPerformance(router)
	lostPassRequestInit.InitLostPassRequest(router)
	parkingInit.InitParking(router)
	transportInit.InitTransport(router)
	geofencingInit.InitGeofencing(router)
	systemSettingsInit.InitSystemSettings(router)
}
