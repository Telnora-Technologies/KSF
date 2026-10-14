package usecase

import (
	"errors"
	"fmt"
	"testing"

	mysqlDriver "github.com/go-sql-driver/mysql"
)

// MySQL rolls a whole transaction back on a deadlock (1213) or a lock wait that ran out (1205); the Finance
// transaction runner must recognise both, even when wrapped, and must not retry anything else.
func TestIsRetryableDBError(t *testing.T) {
	if !isRetryableDBError(&mysqlDriver.MySQLError{Number: 1213}) {
		t.Error("a deadlock must be retried")
	}
	if !isRetryableDBError(fmt.Errorf("wrapped: %w", &mysqlDriver.MySQLError{Number: 1205})) {
		t.Error("a lock wait timeout must be retried")
	}
	if isRetryableDBError(&mysqlDriver.MySQLError{Number: 1062}) || isRetryableDBError(errors.New("plain")) || isRetryableDBError(nil) {
		t.Error("only deadlocks and lock waits are retried")
	}
}
