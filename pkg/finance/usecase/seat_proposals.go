package usecase

// The protected Finance seat, part 3: proposals. The Admin can no longer change who holds the seat. He PROPOSES
// (add a holder, or remove one) and the holders decide:
//   - adding X needs the approval of ALL current holders;
//   - removing Y needs the approval of every holder EXCEPT Y (so Y can never block their own removal);
//   - with nobody in the seat, the Admin may seat the first holder directly (the very first one);
//   - any holder can refuse (except Y, on their own removal: Y is heard, but the others decide);
//   - a proposal runs out after 7 days.
// Approving needs the holder's SEAT CODE. Everything is written to Finance's own trail and told to the holders;
// the important steps are also emailed to the owner. Two holders pressing at the same moment take turns: the
// Finance role row is locked first, the same lock the two-holder limit uses.

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	ProposalDays       = 7
	MaxPendingProposal = 5

	NoSuchProposalMessage = "That proposal was not found."
	NotWaitingMessage     = "This proposal is not waiting any more."
	SoleHolderMessage     = "Only one person holds the seat. Only that person can hand it over. If they cannot, the owner uses the server steps."
)

func userByID(db *gorm.DB, id uint) (userModel.Users, bool) {
	var rows []userModel.Users
	db.Where("id = ?", id).Limit(1).Find(&rows)
	if len(rows) == 0 {
		return userModel.Users{}, false
	}
	return rows[0], true
}

func holdsAdminRole(db *gorm.DB, userID uint) bool {
	var n int64
	db.Table("user_roles").Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("user_roles.user_id = ? AND roles.name = ?", userID, string(userModel.ROLE_ADMIN)).Count(&n)
	return n > 0
}

func holdsFinanceRow(db *gorm.DB, userID uint) bool {
	var n int64
	db.Table("user_roles").Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("user_roles.user_id = ? AND roles.name = ?", userID, string(userModel.ROLE_FINANCE)).Count(&n)
	return n > 0
}

// lockFinanceRole takes the one lock every seat change waits on.
func lockFinanceRole(tx *gorm.DB) (userModel.Roles, error) {
	var fin userModel.Roles
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("name = ?", userModel.ROLE_FINANCE).First(&fin).Error; err != nil {
		return fin, refuse("The Finance role is not set up yet.")
	}
	return fin, nil
}

// lockedHolders locks the Finance role and reads the active holders as they are right now.
func lockedHolders(tx *gorm.DB) ([]holderRow, error) {
	fin, err := lockFinanceRole(tx)
	if err != nil {
		return nil, err
	}
	var ids []uint
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Table("user_roles").Where("role_id = ?", fin.ID).Pluck("user_id", &ids).Error; err != nil {
		return nil, err
	}
	if len(ids) == 0 {
		return nil, nil
	}
	var rows []holderRow
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Table("users").Select("id, firstname, lastname, user_name").
		Where("id IN ? AND deleted_at IS NULL AND (status = ? OR status = '' OR status IS NULL)", ids, userModel.USER_STATUS_ACTIVE).
		Order("id").Scan(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}

func (h holderRow) name() string {
	n := strings.TrimSpace(h.Firstname + " " + h.Lastname)
	if n == "" {
		n = h.UserName
	}
	return n
}

func isHolderIn(rows []holderRow, id uint) bool {
	for _, h := range rows {
		if h.ID == id {
			return true
		}
	}
	return false
}

// grantSeat gives the Finance role inside tx, after the rules: active account, not an Admin, room for it.
func grantSeat(tx *gorm.DB, targetID uint) error {
	fin, err := lockFinanceRole(tx)
	if err != nil {
		return err
	}
	u, ok := userByID(tx, targetID)
	if !ok || u.Status != userModel.USER_STATUS_ACTIVE && u.Status != "" {
		return refuse("That person's account is not active.")
	}
	if holdsAdminRole(tx, targetID) {
		return refuse(userUsecase.AdminFinanceSplitMessage)
	}
	if err := userUsecase.EnforceFinanceCap(tx, targetID, []uint{fin.ID}); err != nil {
		if errors.Is(err, userUsecase.ErrFinanceCap) {
			return refuse(userUsecase.FinanceCapMessage)
		}
		return err
	}
	if holdsFinanceRow(tx, targetID) {
		return nil
	}
	return tx.Create(&userModel.UserRoles{UserId: targetID, RoleID: &fin.ID}).Error
}

// removeSeat takes the Finance role away inside tx and clears that person's seat code and Finance phone.
func removeSeat(tx *gorm.DB, targetID uint) error {
	fin, err := lockFinanceRole(tx)
	if err != nil {
		return err
	}
	if err := tx.Where("user_id = ? AND role_id = ?", targetID, fin.ID).Delete(&userModel.UserRoles{}).Error; err != nil {
		return err
	}
	if err := tx.Where("user_id = ?", targetID).Delete(&model.SeatCode{}).Error; err != nil {
		return err
	}
	return tx.Where("user_id = ?", targetID).Delete(&model.Device{}).Error
}

// ---------------------------------------------------------------- proposals: the Admin's side

// ProposeFromAdmin is what the Admin does instead of changing the seat directly. With nobody in the seat it seats
// the first holder at once (and says so loudly); otherwise it opens a proposal for the holders. It returns the
// plain sentence to show the Admin. It carries no Finance data.
func ProposeFromAdmin(actor userModel.Users, targetID uint, add bool, reason string) (string, error) {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return "", refuse("Only an Admin can propose a Finance seat change.")
	}
	reason = trim(reason, 255)
	db := dbh()
	expireProposals(db)
	target, ok := userByID(db, targetID)
	if !ok {
		return "", refuse("That person was not found.")
	}
	tname := personName(target)
	var holdersBefore []holderRow
	var created *model.SeatProposal
	bootstrap := false
	err := finTx(db, func(tx *gorm.DB) error {
		created, bootstrap = nil, false
		holders, err := lockedHolders(tx)
		if err != nil {
			return err
		}
		holdersBefore = holders
		targetHolds := isHolderIn(holders, targetID)
		if add {
			if targetHolds {
				return refuse(tname + " already holds the Finance seat.")
			}
			if target.Status != userModel.USER_STATUS_ACTIVE && target.Status != "" {
				return refuse("That person's account is not active.")
			}
			if holdsAdminRole(tx, targetID) {
				return refuse(userUsecase.AdminFinanceSplitMessage)
			}
			if len(holders) >= userUsecase.MaxFinanceHolders {
				return refuse(userUsecase.FinanceCapMessage)
			}
			if len(holders) == 0 {
				// Nobody holds the seat, so there is nobody to ask: the first holder is seated directly. The owner is
				// told outside the app, and the new holder must choose a seat code before Finance opens.
				if err := grantSeat(tx, targetID); err != nil {
					return err
				}
				auditAs(tx, actor.ID, personName(actor), "seat_first_holder", fmt.Sprintf("%s seated %s as the first Finance holder.", personName(actor), tname))
				bootstrap = true
				return nil
			}
		} else {
			if !targetHolds {
				return refuse(tname + " does not hold the Finance seat.")
			}
			if len(holders) < 2 {
				return refuse(SoleHolderMessage)
			}
		}
		var dup int64
		tx.Model(&model.SeatProposal{}).Where("status = ? AND action = ? AND target_id = ?", model.ProposalPending, actionOf(add), targetID).Count(&dup)
		if dup > 0 {
			return refuse("A proposal for this is already waiting for the holders.")
		}
		var pending int64
		tx.Model(&model.SeatProposal{}).Where("status = ?", model.ProposalPending).Count(&pending)
		if pending >= MaxPendingProposal {
			return refuse("Too many proposals are waiting. Ask the holders to decide the ones already sent.")
		}
		t := now()
		p := model.SeatProposal{CreatedAt: t, ExpiresAt: t.AddDate(0, 0, ProposalDays), Action: actionOf(add), TargetID: targetID, TargetName: tname,
			ProposerID: actor.ID, ProposerName: personName(actor), Reason: reason, Status: model.ProposalPending}
		if err := tx.Create(&p).Error; err != nil {
			return err
		}
		created = &p
		auditAs(tx, actor.ID, personName(actor), "seat_proposed", proposalSentence(p))
		return nil
	})
	if err != nil {
		return "", err
	}
	if bootstrap {
		announce(db, financeHolders(db), alertSpec{Subject: "the first holder was seated", Also: []uint{targetID},
			Text: fmt.Sprintf("%s seated %s as the first Finance holder. %s must now choose a seat code.", personName(actor), tname, tname)})
		return tname + " is now the first Finance holder. They must choose their seat code before Finance opens.", nil
	}
	announce(db, holdersBefore, alertSpec{Subject: "a seat change was proposed", Text: proposalSentence(*created) + " It needs your approval in Finance, under Seat."})
	return "Your request was sent to the Finance holders. Nothing changes until they approve it. It runs out in 7 days.", nil
}

func actionOf(add bool) string {
	if add {
		return model.SeatAdd
	}
	return model.SeatRemove
}

// proposalSentence is the plain line used in the trail, the alerts and the holders' screen.
func proposalSentence(p model.SeatProposal) string {
	verb := "add " + p.TargetName + " as a Finance holder"
	if p.Action == model.SeatRemove {
		verb = "remove " + p.TargetName + " from the Finance seat"
	}
	s := p.ProposerName + " asks to " + verb + "."
	if p.Reason != "" {
		s += " Reason given: " + p.Reason
	}
	return s
}

// AdminWaiting is all the Admin ever sees: that a change to a protected seat is waiting, and for whom. No Finance
// data of any kind.
type AdminWaitingItem struct {
	ID        uint      `json:"id"`
	Action    string    `json:"action"`
	Person    string    `json:"person"`
	CreatedAt time.Time `json:"created_at"`
	ExpiresAt time.Time `json:"expires_at"`
	Mine      bool      `json:"mine"`
}

type AdminWaiting struct {
	Count   int                `json:"count"`
	Message string             `json:"message"`
	Items   []AdminWaitingItem `json:"items"`
}

// AdminWaitingMessage is the neutral sentence the Admin sees.
const AdminWaitingMessage = "A change to a protected seat is waiting for approval."

func AdminSeatWaiting(actor userModel.Users) (AdminWaiting, error) {
	out := AdminWaiting{Items: []AdminWaitingItem{}}
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return out, refuse("Only an Admin can see this.")
	}
	db := dbh()
	expireProposals(db)
	var list []model.SeatProposal
	db.Where("status = ?", model.ProposalPending).Order("id").Find(&list)
	for _, p := range list {
		out.Items = append(out.Items, AdminWaitingItem{ID: p.ID, Action: p.Action, Person: p.TargetName, CreatedAt: p.CreatedAt, ExpiresAt: p.ExpiresAt, Mine: p.ProposerID == actor.ID})
	}
	out.Count = len(out.Items)
	if out.Count > 0 {
		out.Message = AdminWaitingMessage
	}
	return out, nil
}

// WithdrawProposal lets the Admin take back a proposal that is still waiting.
func WithdrawProposal(actor userModel.Users, id uint) error {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return refuse("Only an Admin can do that.")
	}
	db := dbh()
	var holders []holderRow
	var p model.SeatProposal
	err := finTx(db, func(tx *gorm.DB) error {
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&p, id).Error; err != nil {
			return refuse(NoSuchProposalMessage)
		}
		if p.Status != model.ProposalPending {
			return refuse(NotWaitingMessage)
		}
		t := now()
		if err := tx.Model(&model.SeatProposal{}).Where("id = ?", id).Updates(map[string]interface{}{"status": model.ProposalWithdrawn, "decided_at": t}).Error; err != nil {
			return err
		}
		auditAs(tx, actor.ID, personName(actor), "seat_withdrawn", personName(actor)+" took back this request: "+proposalSentence(p))
		holders = financeHolders(tx)
		return nil
	})
	if err != nil {
		return err
	}
	announce(db, holders, alertSpec{Text: personName(actor) + " took back the request about " + p.TargetName + ". Nothing changes."})
	return nil
}

// ---------------------------------------------------------------- expiry

// expireProposals ends proposals older than 7 days. Safe to call often.
func expireProposals(db *gorm.DB) {
	var old []model.SeatProposal
	db.Where("status = ? AND expires_at < ?", model.ProposalPending, now()).Find(&old)
	for _, p := range old {
		res := db.Model(&model.SeatProposal{}).Where("id = ? AND status = ?", p.ID, model.ProposalPending).
			Updates(map[string]interface{}{"status": model.ProposalExpired, "decided_at": now()})
		if res.Error != nil || res.RowsAffected == 0 {
			continue
		}
		text := "The request about " + p.TargetName + " ran out after 7 days with no decision. Nothing changed."
		auditAs(db, 0, "System", "seat_expired", text)
		announce(db, financeHolders(db), alertSpec{Text: text})
	}
}

// ExpireSeatProposals is called by the background round.
func ExpireSeatProposals() { expireProposals(dbh()) }

// ---------------------------------------------------------------- the holders' side

type ProposalView struct {
	ID         uint      `json:"id"`
	Action     string    `json:"action"`
	TargetID   uint      `json:"target_id"`
	TargetName string    `json:"target_name"`
	Proposer   string    `json:"proposer_name"`
	Reason     string    `json:"reason"`
	Message    string    `json:"message"`
	CreatedAt  time.Time `json:"created_at"`
	ExpiresAt  time.Time `json:"expires_at"`
	Needed     []string  `json:"needed_from"`
	Approved   []string  `json:"approved_by"`
	Refused    []string  `json:"refused_by"`
	MyDecision string    `json:"my_decision"`
	CanDecide  bool      `json:"can_decide"`
	AboutMe    bool      `json:"about_me"`
}

func requiredFor(p model.SeatProposal, holders []holderRow) []holderRow {
	var out []holderRow
	for _, h := range holders {
		if p.Action == model.SeatRemove && h.ID == p.TargetID {
			continue
		}
		out = append(out, h)
	}
	return out
}

func viewProposal(db *gorm.DB, p model.SeatProposal, viewerID uint, holders []holderRow) ProposalView {
	v := ProposalView{ID: p.ID, Action: p.Action, TargetID: p.TargetID, TargetName: p.TargetName, Proposer: p.ProposerName, Reason: p.Reason,
		Message: proposalSentence(p), CreatedAt: p.CreatedAt, ExpiresAt: p.ExpiresAt, Needed: []string{}, Approved: []string{}, Refused: []string{},
		AboutMe: p.Action == model.SeatRemove && p.TargetID == viewerID}
	var ds []model.SeatDecision
	db.Where("proposal_id = ?", p.ID).Find(&ds)
	dec := map[uint]string{}
	for _, d := range ds {
		dec[d.HolderID] = d.Decision
		switch d.Decision {
		case model.DecisionApprove:
			v.Approved = append(v.Approved, d.HolderName)
		case model.DecisionRefuse:
			v.Refused = append(v.Refused, d.HolderName)
		}
	}
	for _, h := range requiredFor(p, holders) {
		if dec[h.ID] != model.DecisionApprove {
			v.Needed = append(v.Needed, h.name())
		}
	}
	v.MyDecision = dec[viewerID]
	if p.Status == model.ProposalPending {
		for _, h := range requiredFor(p, holders) {
			if h.ID == viewerID && dec[viewerID] == "" {
				v.CanDecide = true
			}
		}
	}
	return v
}

// SeatHolderView is one holder as the holders see them.
type SeatHolderView struct {
	ID          uint   `json:"id"`
	Name        string `json:"name"`
	IsMe        bool   `json:"is_me"`
	HasSeatCode bool   `json:"has_seat_code"`
}

// SeatStatus is the whole Seat screen.
type SeatStatus struct {
	Ready          SeatReady        `json:"ready"`
	Holders        []SeatHolderView `json:"holders"`
	MaxHolders     int              `json:"max_holders"`
	Others         []SeatHolderView `json:"others"` // the other holders (who can be removed)
	CanRemoveOther bool             `json:"can_remove_other"`
	Pending        []ProposalView   `json:"pending"`
	Prompt         string           `json:"seat_code_prompt"`
}

// GetSeatStatus builds the Seat screen for a holder. It works from any phone (so a holder on a new phone can
// reach the "enter your seat code" step); everything that changes something needs the seat code.
func GetSeatStatus(actor userModel.Users, deviceID string) (SeatStatus, error) {
	if err := requireFinance(actor); err != nil {
		return SeatStatus{}, err
	}
	db := dbh()
	expireProposals(db)
	st := SeatStatus{Holders: []SeatHolderView{}, Others: []SeatHolderView{}, Pending: []ProposalView{}, MaxHolders: userUsecase.MaxFinanceHolders, Prompt: SeatCodeChoosePrompt}
	st.Ready = seatReady(actor, deviceID)
	holders := financeHolders(db)
	for _, h := range holders {
		_, has := seatCodeRow(db, h.ID)
		hv := SeatHolderView{ID: h.ID, Name: h.name(), IsMe: h.ID == actor.ID, HasSeatCode: has}
		st.Holders = append(st.Holders, hv)
		if h.ID != actor.ID {
			st.Others = append(st.Others, hv)
		}
	}
	st.CanRemoveOther = len(st.Others) > 0
	var list []model.SeatProposal
	db.Where("status = ?", model.ProposalPending).Order("id").Find(&list)
	for _, p := range list {
		st.Pending = append(st.Pending, viewProposal(db, p, actor.ID, holders))
	}
	return st, nil
}

// SeatResult is what a seat action answers.
type SeatResult struct {
	Message  string        `json:"message"`
	Done     bool          `json:"done"`
	Proposal *ProposalView `json:"proposal,omitempty"`
}

// ApproveProposal records the holder's approval (seat code needed). When everyone who has to approve has, the
// change happens at once, in the same step.
func ApproveProposal(actor userModel.Users, id uint, code string) (SeatResult, error) {
	if err := requireFinance(actor); err != nil {
		return SeatResult{}, err
	}
	db := dbh()
	expireProposals(db)
	if err := checkCanDecide(db, actor, id); err != nil {
		return SeatResult{}, err
	}
	if err := verifySeatCode(actor, code); err != nil {
		return SeatResult{}, err
	}
	var res SeatResult
	var p model.SeatProposal
	var before []holderRow
	var executed bool
	err := finTx(db, func(tx *gorm.DB) error {
		executed = false
		holders, err := lockedHolders(tx)
		if err != nil {
			return err
		}
		before = holders
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&p, id).Error; err != nil {
			return refuse(NoSuchProposalMessage)
		}
		if p.Status != model.ProposalPending {
			return refuse(NotWaitingMessage)
		}
		if p.ExpiresAt.Before(now()) {
			return refuse("This proposal has run out. Ask the Admin to send it again.")
		}
		req := requiredFor(p, holders)
		if !isHolderIn(req, actor.ID) {
			return refuse("This one is about your own seat. The other holder decides it.")
		}
		var mine int64
		tx.Model(&model.SeatDecision{}).Where("proposal_id = ? AND holder_id = ?", id, actor.ID).Count(&mine)
		if mine > 0 {
			return refuse("You already gave your answer on this one.")
		}
		t := now()
		if err := tx.Create(&model.SeatDecision{ProposalID: id, HolderID: actor.ID, HolderName: personName(actor), Decision: model.DecisionApprove, At: t}).Error; err != nil {
			return refuse("You already gave your answer on this one.")
		}
		audit(tx, actor, "seat_approved", personName(actor)+" approved: "+proposalSentence(p))
		var ds []model.SeatDecision
		tx.Where("proposal_id = ? AND decision = ?", id, model.DecisionApprove).Find(&ds)
		approved := map[uint]bool{}
		for _, d := range ds {
			approved[d.HolderID] = true
		}
		all := len(req) > 0
		for _, h := range req {
			if !approved[h.ID] {
				all = false
			}
		}
		if !all {
			res = SeatResult{Message: "Your approval is recorded. It still needs the other holder.", Done: false}
			return nil
		}
		// Everyone who has to approve has: do it.
		if p.Action == model.SeatAdd {
			if err := grantSeat(tx, p.TargetID); err != nil {
				return err
			}
		} else {
			if err := removeSeat(tx, p.TargetID); err != nil {
				return err
			}
		}
		if err := tx.Model(&model.SeatProposal{}).Where("id = ?", id).Updates(map[string]interface{}{"status": model.ProposalApproved, "decided_at": t}).Error; err != nil {
			return err
		}
		done := p.TargetName + " now holds the Finance seat."
		act := "seat_added"
		if p.Action == model.SeatRemove {
			done, act = p.TargetName+" no longer holds the Finance seat.", "seat_removed"
		}
		audit(tx, actor, act, done+" ("+proposalSentence(p)+")")
		voidStale(tx)
		executed = true
		res = SeatResult{Message: "Done. " + done, Done: true}
		return nil
	})
	if err != nil {
		return SeatResult{}, err
	}
	if executed {
		announce(db, before, alertSpec{Subject: "a seat change was approved and done", Also: []uint{p.TargetID},
			Text: res.Message + " Approved by " + personName(actor) + "."})
	} else {
		announce(db, before, alertSpec{Text: personName(actor) + " approved the request about " + p.TargetName + ".", Skip: actor.ID})
	}
	return res, nil
}

// checkCanDecide is the cheap look before the seat code is spent: the proposal must be waiting and the holder
// must be one of the people who decide it.
func checkCanDecide(db *gorm.DB, actor userModel.Users, id uint) error {
	var rows []model.SeatProposal
	db.Where("id = ?", id).Limit(1).Find(&rows)
	if len(rows) == 0 {
		return refuse(NoSuchProposalMessage)
	}
	if rows[0].Status != model.ProposalPending {
		return refuse(NotWaitingMessage)
	}
	return nil
}

// RefuseProposal says no. Any holder can refuse; it ends the proposal. (On a request to remove YOU, your no is
// written down but the other holder decides.) No seat code is needed to say no.
func RefuseProposal(actor userModel.Users, id uint) (SeatResult, error) {
	if err := requireFinance(actor); err != nil {
		return SeatResult{}, err
	}
	db := dbh()
	expireProposals(db)
	var p model.SeatProposal
	var before []holderRow
	var res SeatResult
	var ended bool
	err := finTx(db, func(tx *gorm.DB) error {
		ended = false
		holders, err := lockedHolders(tx)
		if err != nil {
			return err
		}
		before = holders
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&p, id).Error; err != nil {
			return refuse(NoSuchProposalMessage)
		}
		if p.Status != model.ProposalPending {
			return refuse(NotWaitingMessage)
		}
		if !isHolderIn(holders, actor.ID) {
			return refuse(NotFinanceMessage)
		}
		var mine int64
		tx.Model(&model.SeatDecision{}).Where("proposal_id = ? AND holder_id = ?", id, actor.ID).Count(&mine)
		if mine > 0 {
			return refuse("You already gave your answer on this one.")
		}
		t := now()
		if err := tx.Create(&model.SeatDecision{ProposalID: id, HolderID: actor.ID, HolderName: personName(actor), Decision: model.DecisionRefuse, At: t}).Error; err != nil {
			return refuse("You already gave your answer on this one.")
		}
		audit(tx, actor, "seat_refused", personName(actor)+" refused: "+proposalSentence(p))
		if p.Action == model.SeatRemove && p.TargetID == actor.ID {
			res = SeatResult{Message: "Your no is written down. Because this is about your own seat, the other holder decides.", Done: false}
			return nil
		}
		if err := tx.Model(&model.SeatProposal{}).Where("id = ?", id).Updates(map[string]interface{}{"status": model.ProposalRefused, "decided_at": t}).Error; err != nil {
			return err
		}
		ended = true
		res = SeatResult{Message: "You refused. Nothing changes.", Done: true}
		return nil
	})
	if err != nil {
		return SeatResult{}, err
	}
	if ended {
		announce(db, before, alertSpec{Subject: "a seat change was refused", Text: personName(actor) + " refused the request about " + p.TargetName + ". Nothing changes.", Skip: actor.ID})
	}
	return res, nil
}

// voidStale ends waiting proposals that can no longer be carried out after the seat changed.
func voidStale(tx *gorm.DB) {
	holders, err := lockedHolders(tx)
	if err != nil {
		return
	}
	var list []model.SeatProposal
	tx.Where("status = ?", model.ProposalPending).Find(&list)
	for _, p := range list {
		bad := len(requiredFor(p, holders)) == 0
		holds := isHolderIn(holders, p.TargetID)
		if p.Action == model.SeatAdd && (holds || len(holders) >= userUsecase.MaxFinanceHolders || holdsAdminRole(tx, p.TargetID)) {
			bad = true
		}
		if p.Action == model.SeatRemove && !holds {
			bad = true
		}
		if bad {
			tx.Model(&model.SeatProposal{}).Where("id = ?", p.ID).Updates(map[string]interface{}{"status": model.ProposalVoid, "decided_at": now(), "note": "The seat changed, so this can no longer be done."})
		}
	}
}
