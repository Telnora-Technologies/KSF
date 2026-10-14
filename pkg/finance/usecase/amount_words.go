package usecase

// AmountInWords writes an amount of whole kobo in Nigerian (British) English, the way it is written on a
// cheque or an official receipt:
//
//	1_500_000 kobo      -> "Fifteen thousand naira only"
//	125_050 kobo        -> "One thousand, two hundred and fifty naira, fifty kobo only"
//	50 kobo             -> "Fifty kobo only"
//
// Integer maths only. Zero and negative amounts have no wording (a document never carries one), so they give an
// empty string rather than the word "Zero".

import "strings"

var smallWords = [...]string{"", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
	"eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"}

var tensWords = [...]string{"", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"}

// scaleWords[i] is the name of 1000^i. int64 kobo reaches about 92 quadrillion naira, so this is enough.
var scaleWords = [...]string{"", "thousand", "million", "billion", "trillion", "quadrillion"}

// under100 writes 1..99 ("forty-two").
func under100(n int64) string {
	if n < 20 {
		return smallWords[n]
	}
	t, u := n/10, n%10
	if u == 0 {
		return tensWords[t]
	}
	return tensWords[t] + "-" + smallWords[u]
}

// under1000 writes 1..999 ("two hundred and five").
func under1000(n int64) string {
	h, r := n/100, n%100
	switch {
	case h == 0:
		return under100(r)
	case r == 0:
		return smallWords[h] + " hundred"
	default:
		return smallWords[h] + " hundred and " + under100(r)
	}
}

// wholeNumberWords writes a positive whole number ("one million, five hundred thousand").
func wholeNumberWords(n int64) string {
	if n <= 0 {
		return ""
	}
	var groups [len(scaleWords)]int64
	for i := 0; n > 0; i++ {
		groups[i] = n % 1000
		n /= 1000
	}
	var parts []string
	last := -1 // the lowest non-empty group
	for i := 0; i < len(groups); i++ {
		if groups[i] != 0 {
			last = i
			break
		}
	}
	for i := len(groups) - 1; i >= 0; i-- {
		g := groups[i]
		if g == 0 {
			continue
		}
		w := under1000(g)
		if scaleWords[i] != "" {
			w += " " + scaleWords[i]
		}
		parts = append(parts, w)
	}
	if len(parts) == 1 {
		return parts[0]
	}
	// British style: the last small group is joined with "and" ("one thousand and five"), the rest with commas.
	lowest := groups[last]
	if last == 0 && lowest < 100 {
		return strings.Join(parts[:len(parts)-1], ", ") + " and " + parts[len(parts)-1]
	}
	return strings.Join(parts, ", ")
}

// AmountInWords: see the file comment. Returns "" for an amount that is zero or less.
func AmountInWords(kobo int64) string {
	if kobo <= 0 {
		return ""
	}
	naira, k := kobo/100, kobo%100
	var s string
	switch {
	case naira > 0 && k > 0:
		s = wholeNumberWords(naira) + " naira, " + under100(k) + " kobo only"
	case naira > 0:
		s = wholeNumberWords(naira) + " naira only"
	default:
		s = under100(k) + " kobo only"
	}
	return strings.ToUpper(s[:1]) + s[1:]
}
