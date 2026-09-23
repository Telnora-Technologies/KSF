package usecase

import (
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
)

// A brand-new database has no accounts, and every way of making one needs an
// Admin, so nobody could ever sign in. EnsureFirstAdmin closes that gap: when
// there is no active Admin at all, it creates one from two server settings that
// only whoever runs the server sets. It does nothing at all once an active Admin
// exists, so it cannot overwrite an account or work as a back door later.

// FirstAdminConfig is what the server settings provide.
type FirstAdminConfig struct {
	Username  string
	Password  string
	Firstname string
	Lastname  string
}

// firstAdminConfigFromEnv reads FIRST_ADMIN_USERNAME, FIRST_ADMIN_PASSWORD and
// the optional FIRST_ADMIN_FIRSTNAME / FIRST_ADMIN_LASTNAME.
func firstAdminConfigFromEnv() FirstAdminConfig {
	cfg := FirstAdminConfig{
		Username:  strings.TrimSpace(os.Getenv("FIRST_ADMIN_USERNAME")),
		Password:  os.Getenv("FIRST_ADMIN_PASSWORD"),
		Firstname: strings.TrimSpace(os.Getenv("FIRST_ADMIN_FIRSTNAME")),
		Lastname:  strings.TrimSpace(os.Getenv("FIRST_ADMIN_LASTNAME")),
	}
	if cfg.Firstname == "" {
		cfg.Firstname = "First"
	}
	if cfg.Lastname == "" {
		cfg.Lastname = "Admin"
	}
	return cfg
}

// firstAdminDecision says what start-up should do about the first Admin.
type firstAdminDecision int

const (
	firstAdminNothing     firstAdminDecision = iota // an active Admin exists: leave everything alone
	firstAdminCreate                                // no Admin and the settings are good: create one
	firstAdminNotSet                                // no Admin and no settings: warn how to fix
	firstAdminBadSettings                           // no Admin and the settings are unusable: warn why
)

// decideFirstAdmin is the whole rule, free of the database so it can be tested.
func decideFirstAdmin(activeAdmins int64, cfg FirstAdminConfig) (firstAdminDecision, error) {
	if activeAdmins > 0 {
		return firstAdminNothing, nil
	}
	if cfg.Username == "" && cfg.Password == "" {
		return firstAdminNotSet, nil
	}
	if cfg.Username == "" || cfg.Password == "" {
		return firstAdminBadSettings, fmt.Errorf("both FIRST_ADMIN_USERNAME and FIRST_ADMIN_PASSWORD must be set")
	}
	if n := len([]rune(cfg.Username)); n < 3 || n > 50 {
		return firstAdminBadSettings, fmt.Errorf("FIRST_ADMIN_USERNAME must be 3 to 50 characters")
	}
	if err := userModel.CheckNewPassword(cfg.Password, cfg.Username); err != nil {
		return firstAdminBadSettings, fmt.Errorf("FIRST_ADMIN_PASSWORD is not acceptable: %s", err.Error())
	}
	return firstAdminCreate, nil
}

// EnsureFirstAdmin runs once at start-up (after the tables and roles exist). It
// never stops the server: any problem is logged, with what to do about it. The
// password is never written to the log.
func EnsureFirstAdmin() {
	created, err := ensureFirstAdmin(firstAdminConfigFromEnv())
	switch {
	case err != nil:
		log.Printf("FIRST ADMIN NOT CREATED: %v", err)
	case created:
		log.Printf("First Admin account created from the server settings. They must choose a new password at first sign-in. You can now remove FIRST_ADMIN_PASSWORD from the settings.")
	}
}

// ensureFirstAdmin is EnsureFirstAdmin with the settings passed in.
func ensureFirstAdmin(cfg FirstAdminConfig) (bool, error) {
	active, err := countOtherActiveAdmins(0)
	if err != nil {
		return false, fmt.Errorf("could not check for an existing Admin: %w", err)
	}
	decision, decideErr := decideFirstAdmin(active, cfg)
	switch decision {
	case firstAdminNothing:
		return false, nil
	case firstAdminNotSet:
		log.Printf("WARNING: there is no active Admin account, so nobody can sign in. Set FIRST_ADMIN_USERNAME and FIRST_ADMIN_PASSWORD in the server settings and restart to create the first Admin.")
		return false, nil
	case firstAdminBadSettings:
		return false, decideErr
	}

	var adminRole userModel.Roles
	if err := database.GetDB().Where("name = ?", userModel.ROLE_ADMIN).First(&adminRole).Error; err != nil {
		return false, fmt.Errorf("the admin role does not exist yet: %w", exception.HandleDBError(err))
	}

	admin, err := RegisterUser(userModel.Users{
		Firstname:          cfg.Firstname,
		Lastname:           cfg.Lastname,
		UserName:           cfg.Username,
		Password:           cfg.Password,
		MustChangePassword: true,
	}, []uint{adminRole.ID})
	if err != nil {
		return false, fmt.Errorf("could not create the account %q: %w", cfg.Username, err)
	}
	userrepo.UpdateAuditLog(admin, "first_admin_created", "First Admin account created from the server settings")
	return true, nil
}
