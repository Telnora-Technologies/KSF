package usecase

// Purchase details on Add stock (2026-10-16). Optional notes about what the stock cost: price per item, supplier,
// receipt number, date bought. They are kept in their own small table, one row per receive move that carries any of
// them. They are for reference only: NOT linked to Finance, no ledger entry, no effect on any count.

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/pkg/inventory/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

const (
	maxSupplierLen = 120
	maxInvoiceLen  = 60
	// maxPriceKobo: 100 million naira for ONE item is far beyond anything real; it stops a slipped key.
	maxPriceKobo = int64(100000000) * 100
)

var priceRe = regexp.MustCompile(`^\d{1,9}(\.\d{1,2})?$`)

// ParsePriceKobo reads a price typed in naira ("1500", "1,500.50", "₦2000") into whole kobo. Empty means no price.
func ParsePriceKobo(s string) (*int64, error) {
	s = strings.TrimSpace(s)
	s = strings.NewReplacer(",", "", " ", "", "₦", "").Replace(s)
	s = strings.TrimPrefix(strings.TrimPrefix(s, "N"), "n")
	if s == "" {
		return nil, nil
	}
	if !priceRe.MatchString(s) {
		return nil, errors.New("the price must be a number in naira, like 1500 or 1500.50")
	}
	whole, frac := s, ""
	if i := strings.IndexByte(s, '.'); i >= 0 {
		whole, frac = s[:i], s[i+1:]
	}
	for len(frac) < 2 {
		frac += "0"
	}
	w, _ := strconv.ParseInt(whole, 10, 64)
	f, _ := strconv.ParseInt(frac, 10, 64)
	k := w*100 + f
	if k <= 0 {
		return nil, errors.New("the price must be more than 0 (leave it empty if you do not know it)")
	}
	if k > maxPriceKobo {
		return nil, errors.New("that price is too big. Please check it")
	}
	return &k, nil
}

// purchaseInput is the checked purchase part of an Add stock request.
type purchaseInput struct {
	price    *int64
	supplier string
	invoice  string
	boughtOn string
}

func (p *purchaseInput) any() bool {
	return p != nil && (p.price != nil || p.supplier != "" || p.invoice != "")
}

func checkPurchase(req AddStockRequest) (*purchaseInput, error) {
	p := &purchaseInput{}
	var err error
	if p.price, err = ParsePriceKobo(req.PriceNaira); err != nil {
		return nil, err
	}
	p.supplier = strings.Join(strings.Fields(req.Supplier), " ")
	if len([]rune(p.supplier)) > maxSupplierLen {
		return nil, fmt.Errorf("the supplier name is too long: use at most %d letters", maxSupplierLen)
	}
	p.invoice = strings.Join(strings.Fields(req.Invoice), " ")
	if len([]rune(p.invoice)) > maxInvoiceLen {
		return nil, fmt.Errorf("the receipt number is too long: use at most %d letters", maxInvoiceLen)
	}
	today := time.Now().In(timeutil.WAT).Format("2006-01-02")
	p.boughtOn = strings.TrimSpace(req.BoughtOn)
	if p.boughtOn == "" {
		p.boughtOn = today
	} else {
		d, err := time.Parse("2006-01-02", p.boughtOn)
		if err != nil {
			return nil, errors.New("the date bought must look like 2026-10-16")
		}
		if p.boughtOn > today {
			return nil, errors.New("the date bought cannot be in the future")
		}
		if d.Year() < 2000 {
			return nil, errors.New("that date bought is too old. Please check it")
		}
	}
	return p, nil
}

// savePurchase writes the purchase row for one receive move (only when any purchase detail was given).
func savePurchase(tx *gorm.DB, actor userModel.Users, p *purchaseInput, itemID, moveID uint, qty int) error {
	if !p.any() {
		return nil
	}
	return tx.Create(&model.Purchase{ItemID: itemID, MoveID: moveID, Quantity: qty, UnitPriceKobo: p.price, Supplier: p.supplier,
		Invoice: p.invoice, BoughtOn: p.boughtOn, ActorID: actor.ID, CreatedAt: time.Now()}).Error
}

// PurchaseView is one purchase for the screens.
type PurchaseView struct {
	ID            uint      `json:"id"`
	MoveID        uint      `json:"move_id"`
	BoughtOn      string    `json:"bought_on"`
	Quantity      int       `json:"quantity"`
	UnitPriceKobo *int64    `json:"unit_price_kobo,omitempty"`
	TotalKobo     *int64    `json:"total_kobo,omitempty"`
	Supplier      string    `json:"supplier,omitempty"`
	Invoice       string    `json:"invoice,omitempty"`
	AddedBy       string    `json:"added_by"`
	CreatedAt     time.Time `json:"created_at"`
}

// Purchases lists the recent purchases of one item, newest first (a purchase whose Add stock was undone is left out).
func Purchases(actor userModel.Users, itemID uint, limit int) ([]PurchaseView, error) {
	if err := requireGuardian(actor); err != nil {
		return nil, err
	}
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	db := dbh()
	var it model.Item
	if err := db.First(&it, itemID).Error; err != nil {
		return nil, errors.New("that item was not found")
	}
	var rows []model.Purchase
	db.Table("inventory_purchases AS p").Select("p.*").Joins("JOIN inventory_moves m ON m.id = p.move_id").
		Where("p.item_id = ? AND m.undone_by IS NULL", itemID).Order("p.bought_on DESC, p.id DESC").Limit(limit).Scan(&rows)
	out := make([]PurchaseView, 0, len(rows))
	for _, r := range rows {
		v := PurchaseView{ID: r.ID, MoveID: r.MoveID, BoughtOn: r.BoughtOn, Quantity: r.Quantity, UnitPriceKobo: r.UnitPriceKobo,
			Supplier: r.Supplier, Invoice: r.Invoice, AddedBy: personName(db, r.ActorID), CreatedAt: r.CreatedAt}
		if r.UnitPriceKobo != nil {
			t := *r.UnitPriceKobo * int64(r.Quantity)
			v.TotalKobo = &t
		}
		out = append(out, v)
	}
	return out, nil
}
