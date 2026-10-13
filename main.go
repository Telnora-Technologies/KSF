package main

import (
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"runtime"
	"strconv"
	"time"

	cmd "github.com/ksf-service/cmd"
	"github.com/ksf-service/config/database"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/dbmigrate"
	"github.com/ksf-service/utils/migrations"
	"github.com/ksf-service/utils/safego"

	"github.com/gorilla/mux"
)

func main() {
	if len(os.Args) > 3 {
		//means the command has more arguments and should go to the init function
		fmt.Println("Arguments passed", os.Args)
		cmd.HandleInit()
		return
	}
	//initialize dbs
	cmd.Initialize()
	//initialize routing
	router := mux.NewRouter()
	//add middlewares
	handler := cmd.RegisterMiddleware(router)
	//add services
	cmd.RegisterServices(router)
	//report any table that failed to build, then make sure a first Admin exists
	dbmigrate.Summary()
	// A22b: real, versioned migrations - the one thing AutoMigrate (above)
	// can never do safely (drop/rename a column, a one-time data fix). Runs
	// after every package's own AutoMigrate, so anything a migration here
	// depends on already exists. A failure here is loud but not fatal - same
	// "never take a live system down over one migration" reasoning as
	// dbmigrate.Check above.
	if err := migrations.RunMigrations(database.GetDB()); err != nil {
		log.Printf("MIGRATIONS FAILED: %v", err)
	}
	userUsecase.EnsureFirstAdmin()
	//start the in-process shift-reminder notification scheduler
	cmd.StartShiftReminderScheduler()
	//start the in-process operation-completion scheduler
	cmd.StartOperationCompletionScheduler()
	cmd.StartOperationStartScheduler()
	//start the in-process GPS location-history retention scheduler (E2b)
	cmd.StartLocationHistoryScheduler()
	cmd.StartGoneQuietScheduler()
	cmd.StartSecretariatScheduler()
	//start the in-process findings watcher (problems the Admin should know about, told once)
	cmd.StartFindingsScheduler()
	//start the in-process notification retention scheduler (E5)
	cmd.StartNotificationRetentionScheduler()
	//start the in-process incident archiving scheduler (E5) - archives, never deletes
	cmd.StartIncidentArchiveScheduler()
	//start the in-process Rule Engine scheduler for missed-checkin/GPS-anomaly triggers
	cmd.StartRuleEngineScheduler()
	//start the in-process Finance job (private checks, advance reminders, daily digest)
	cmd.StartFinanceScheduler()
	//start application
	numWorkers := runtime.NumCPU()
	environment := os.Getenv("ENVIRONMENT")
	fmt.Printf("____________________Environment: %s______________________ \n", environment)
	port := os.Getenv("PORT")
	listener, err := net.Listen("tcp", ":"+port) // All workers use the same listener
	if err != nil {
		log.Fatal("Error creating listener:", err)
	}
	portInt, err := strconv.Atoi(port)
	if err != nil {
		log.Fatal("Error converting port to integer:", err)
	}
	fmt.Printf("=============== Starting %d workers on port %d...======================== \n", numWorkers, portInt)
	// G7: bare http.Serve(listener, handler) had no timeouts at all, so one
	// slow or stalled connection (deliberate or not) could tie up a worker
	// forever. These only bound the ordinary request/response lifecycle —
	// once the chat websocket upgrades a connection (net/http hands it off
	// via Hijack), it's no longer subject to the server's own timeouts, so
	// long-lived chat sockets are unaffected.
	server := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       60 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	for i := 0; i < numWorkers; i++ {
		go func() {
			defer safego.Recover("main.main")

			fmt.Printf("Worker %d\n started", i)
			server.Serve(listener)
		}()
	}
	select {} // Keep main running
}
