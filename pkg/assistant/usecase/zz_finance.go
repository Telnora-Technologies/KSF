package usecase

// Registers the Finance flows. It sits in a file whose name sorts last because the older files reset the list of
// flows while they start up; the Finance flows must be added after that. (All the Finance code itself is in the
// finance_*.go files.)

func init() {
	flows = append(flows, financeAllFlows()...)
}
