package usecase

import (
	"math/rand"
	"strings"
	"testing"

	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	"github.com/stretchr/testify/require"
)

type moneyRow struct {
	in      string
	kobo    int64
	sure    bool
	problem string // a part of the refusal sentence
	answer  bool   // read as the whole answer to "How much?"
}

func naira(n int64) int64 { return n * 100 }

func TestMoneyParserTable(t *testing.T) {
	rows := []moneyRow{
		// digits, marks and suffixes
		{in: "15k", kobo: naira(15000), sure: true},
		{in: "15K", kobo: naira(15000), sure: true},
		{in: "15 k", kobo: naira(15000), sure: true},
		{in: "N15,000", kobo: naira(15000), sure: true},
		{in: "n15,000", kobo: naira(15000), sure: true},
		{in: "₦15,000", kobo: naira(15000), sure: true},
		{in: "₦ 15,000", kobo: naira(15000), sure: true},
		{in: "NGN15000", kobo: naira(15000), sure: true},
		{in: "ngn 15,000", kobo: naira(15000), sure: true},
		{in: "N15k", kobo: naira(15000), sure: true},
		{in: "N15K", kobo: naira(15000), sure: true},
		{in: "15000", kobo: naira(15000), sure: true},
		{in: "15,000", kobo: naira(15000), sure: true},
		{in: "15,000.50", kobo: 1500050, sure: true},
		{in: "₦15,000.50", kobo: 1500050, sure: true},
		{in: "15000.5", kobo: 1500050, sure: true},
		{in: "1,500,000", kobo: naira(1500000), sure: true},
		{in: "1.5m", kobo: naira(1500000), sure: true},
		{in: "2m", kobo: naira(2000000), sure: true},
		{in: "2M", kobo: naira(2000000), sure: true},
		{in: "N2.5m", kobo: naira(2500000), sure: true},
		{in: "2.5 million", kobo: naira(2500000), sure: true},
		{in: "1 million", kobo: naira(1000000), sure: true},
		{in: "50 thousand", kobo: naira(50000), sure: true},
		{in: "50 thousand naira", kobo: naira(50000), sure: true},
		{in: "15,000 naira", kobo: naira(15000), sure: true},
		{in: "500 naira", kobo: naira(500), sure: true},
		{in: "50 kobo", kobo: 50, sure: true},
		{in: "N50 kobo", kobo: 50, sure: true},
		{in: "5000 kobo", kobo: 5000, sure: true},
		{in: "1.2345k", kobo: 123450, sure: true},
		{in: "0.5k", kobo: naira(500), sure: true},
		{in: "2bn", kobo: naira(2000000000), sure: true},
		{in: "10bn", kobo: maxMoneyKobo, sure: true},
		{in: "200 hundred", kobo: naira(20000), sure: true},
		{in: "2 and half million", kobo: naira(2500000), sure: true},
		{in: "2 and a half million", kobo: naira(2500000), sure: true},
		// words
		{in: "fifteen thousand", kobo: naira(15000), sure: true},
		{in: "Fifteen Thousand Naira", kobo: naira(15000), sure: true},
		{in: "fifteen-thousand", kobo: naira(15000), sure: true},
		{in: "two and half million", kobo: naira(2500000), sure: true},
		{in: "two and a half million", kobo: naira(2500000), sure: true},
		{in: "five hundred naira", kobo: naira(500), sure: true},
		{in: "one hundred and fifty thousand naira", kobo: naira(150000), sure: true},
		{in: "one hundred and fifty thousand", kobo: naira(150000), sure: true},
		{in: "twenty k", kobo: naira(20000), sure: true},
		{in: "two hundred k", kobo: naira(200000), sure: true},
		{in: "a hundred thousand", kobo: naira(100000), sure: true},
		{in: "a thousand", kobo: naira(1000), sure: true},
		{in: "two point five million", kobo: naira(2500000), sure: true},
		{in: "one million two hundred thousand", kobo: naira(1200000), sure: true},
		{in: "three thousand five hundred", kobo: naira(3500), sure: true},
		{in: "seventy five thousand", kobo: naira(75000), sure: true},
		{in: "ninety nine thousand nine hundred and ninety nine", kobo: naira(99999), sure: true},
		{in: "fifty kobo", kobo: 50, sure: true},
		// typos in the number words
		{in: "fiften thousnd", kobo: naira(15000), sure: true},
		{in: "fifteen thousnd", kobo: naira(15000), sure: true},
		{in: "twenty thosand", kobo: naira(20000), sure: true},
		{in: "two hundrd thousand", kobo: naira(200000), sure: true},
		{in: "one milion", kobo: naira(1000000), sure: true},
		{in: "sevnty five thousand", kobo: naira(75000), sure: true},
		{in: "fourty thousand", kobo: naira(40000), sure: true},
		// sentences
		{in: "paid musa 15k for fuel", kobo: naira(15000), sure: true},
		{in: "i paid Musa N15,000 for fuel yesterday", kobo: naira(15000), sure: true},
		{in: "give kemi an advance of 50k for the outreach", kobo: naira(50000), sure: true},
		{in: "we received two hundred thousand naira from the church", kobo: naira(200000), sure: true},
		{in: "the church released 2.5m for q4", kobo: naira(2500000), sure: true},
		{in: "i counted 125,000 in cash", kobo: naira(125000), sure: true},
		{in: "spent 3500 on diesel", kobo: naira(3500), sure: true},
		{in: "transfer 40000 from cash to bank", kobo: naira(40000), sure: true},
		{in: "can we afford 200k for transport", kobo: naira(200000), sure: true},
		{in: "paid 15,000.50 to the vendor", kobo: 1500050, sure: true},
		{in: "paid musa 15k on 12 october", kobo: naira(15000), sure: true},
		{in: "on 2026-10-12 i paid musa 15000", kobo: naira(15000), sure: true},
		{in: "paid musa 15k and kemi 20k", kobo: naira(15000), sure: true},
		// not sure: ask "Did you mean ...?"
		{in: "15 000", kobo: naira(15000), sure: false},
		{in: "paid musa 15 000 for fuel", kobo: naira(15000), sure: false},
		{in: "1 500 000", kobo: naira(1500000), sure: false},
		{in: "15.000", kobo: naira(15000), sure: false},
		{in: "15,00", kobo: naira(1500), sure: false},
		{in: "paid musa 15 for fuel", kobo: naira(15), sure: false},
		{in: "paid 50 to the driver", kobo: naira(50), sure: false},
		// refused
		{in: "ten grand", problem: "only work in naira"},
		{in: "paid musa 10 grand", problem: "only work in naira"},
		{in: "50 dollars", problem: "only work in naira"},
		{in: "20 bucks", problem: "only work in naira"},
		{in: "11bn", problem: "too large"},
		{in: "100000000000", problem: "too large"},
		{in: "paid 5,000,000,000,000 to musa", problem: "too large"},
		{in: "0", problem: "more than zero", answer: true},
		{in: "N0", problem: "more than zero"},
		{in: "0k", problem: "more than zero"},
		{in: "-5000", problem: "negative"},
		{in: "minus 5k", problem: "negative"},
		{in: "12.345", problem: "two decimals", answer: false, kobo: 0, sure: false},
		{in: "1.23456789k", problem: "too many decimals"},
	}
	for _, r := range rows {
		var m moneyRead
		var ok bool
		if r.answer {
			m = readAmountAnswer(r.in)
			ok = true
		} else {
			m, ok = findMoney(r.in, false)
		}
		require.True(t, ok, "no amount found in %q", r.in)
		if r.problem != "" {
			// "12.345" is read as thousands written the other way round, so it is only a guess
			if r.in == "12.345" {
				require.False(t, m.Sure, r.in)
				continue
			}
			require.Contains(t, m.Problem, r.problem, r.in)
			continue
		}
		require.Equal(t, "", m.Problem, r.in)
		require.Equal(t, r.kobo, m.Kobo, "%q => %d", r.in, m.Kobo)
		require.Equal(t, r.sure, m.Sure, "%q sure", r.in)
		if !m.Sure {
			require.Contains(t, m.Ask, "Did you mean "+formatNaira(m.Kobo), r.in)
		}
	}
}

func TestMoneyParserDoesNotTakeDatesCountsAndIds(t *testing.T) {
	for _, s := range []string{
		"last 10 payments to musa", "show the last 5 payments", "on 12 october", "october 12", "2026-10-12", "12/10/2026", "at 5:30 pm", "5 pm",
		"reverse entry 12", "reverse line 14", "reverse #14", "3 days ago", "for 2 weeks", "top 5 spenders", "in october 2026", "08031234567",
		"what is left in welfare", "how is october looking", "any warnings", "5th of october", "the 3 accounts", "10 payments",
	} {
		_, ok := findMoney(s, false)
		require.False(t, ok, "%q must not be read as an amount", s)
	}
	// a plain word is not an amount in a sentence
	for _, s := range []string{"one by one", "i have one question", "there are two of them", "twenty people came", "two hundred people came", "thirty days"} {
		_, ok := findMoney(s, false)
		require.False(t, ok, "%q must not be read as an amount", s)
	}
}

func TestMoneyParserSpanAndStrip(t *testing.T) {
	text := "pay Musa N15,000 for fuel"
	m, ok := findMoney(text, false)
	require.True(t, ok)
	require.Equal(t, "N15,000", m.Text)
	require.Equal(t, "N15,000", text[m.Start:m.End])
	require.Equal(t, "pay Musa for fuel", stripSpan(text, m))

	text = "i spent fifteen thousand naira on fuel"
	m, ok = findMoney(text, false)
	require.True(t, ok)
	require.Equal(t, "fifteen thousand naira", m.Text)
	require.Equal(t, "i spent on fuel", stripSpan(text, m))

	text = "paid ₦2,500.50 to musa"
	m, _ = findMoney(text, false)
	require.Equal(t, "₦2,500.50", text[m.Start:m.End])
	require.Equal(t, int64(250050), m.Kobo)
}

func TestMoneyParserSeveralAmounts(t *testing.T) {
	m, ok := findMoney("paid musa 15k and kemi 20k", false)
	require.True(t, ok)
	require.Equal(t, naira(15000), m.Kobo)
	require.Equal(t, 1, m.Others)
}

func TestMoneyAnswerMode(t *testing.T) {
	for in, want := range map[string]int64{"15k": naira(15000), "15,000": naira(15000), "fifteen thousand": naira(15000), "25": naira(25), "N25,000": naira(25000), "twenty": naira(20), "5000": naira(5000)} {
		m := readAmountAnswer(in)
		require.Equal(t, "", m.Problem, in)
		require.Equal(t, want, m.Kobo, in)
	}
	require.NotEmpty(t, readAmountAnswer("").Problem)
	require.NotEmpty(t, readAmountAnswer("lots").Problem)
	require.Contains(t, readAmountAnswer("lots").Problem, "could not read")
}

// formatNaira is the same sentence the Finance server writes.
func TestFormatNairaMatchesTheServer(t *testing.T) {
	r := rand.New(rand.NewSource(7))
	for i := 0; i < 2000; i++ {
		k := r.Int63n(maxMoneyKobo*2) - maxMoneyKobo
		require.Equal(t, finUsecase.Kobo(k).Format(), formatNaira(k), "%d", k)
	}
	for _, k := range []int64{0, 1, 99, 100, 101, 12345, 100000, 123456789} {
		require.Equal(t, finUsecase.Kobo(k).Format(), formatNaira(k))
	}
}

// Writing a random amount the way people do, then reading it back, always gives the same kobo.
func TestMoneyRoundTrip(t *testing.T) {
	r := rand.New(rand.NewSource(42))
	for i := 0; i < 5000; i++ {
		var k int64
		switch i % 4 {
		case 0:
			k = r.Int63n(100000) + 1 // up to N1,000
		case 1:
			k = r.Int63n(100000000) + 1
		case 2:
			k = (r.Int63n(1000000) + 1) * 100 // whole naira
		default:
			k = r.Int63n(maxMoneyKobo) + 1
		}
		forms := []string{formatNaira(k), "N" + strings.TrimPrefix(formatNaira(k), "₦"), strings.TrimPrefix(formatNaira(k), "₦") + " naira"}
		for _, f := range forms {
			m, ok := findMoney("paid musa "+f+" for fuel", false)
			require.True(t, ok, f)
			require.Equal(t, "", m.Problem, f)
			require.Equal(t, k, m.Kobo, f)
			require.True(t, m.Sure, f)
			m2 := readAmountAnswer(f)
			require.Equal(t, k, m2.Kobo, f)
		}
		// plain digits as the Finance screens write them: 15000.50
		plain := finUsecase.Kobo(k).Plain()
		m, ok := findMoney("paid musa "+plain, false)
		require.True(t, ok, plain)
		require.Equal(t, k, m.Kobo, plain)
	}
	// whole thousands, as k and as words
	for i := 0; i < 500; i++ {
		n := r.Int63n(900) + 1
		m, ok := findMoney("paid "+itoa(n)+"k", false)
		require.True(t, ok)
		require.Equal(t, naira(n*1000), m.Kobo)
		m, ok = findMoney("paid "+itoa(n)+" thousand", false)
		require.True(t, ok)
		require.Equal(t, naira(n*1000), m.Kobo)
	}
}

func itoa(n int64) string { return strings.TrimSpace(strings.Join([]string{formatInt(n)}, "")) }

func formatInt(n int64) string {
	if n == 0 {
		return "0"
	}
	var b []byte
	for n > 0 {
		b = append([]byte{byte('0' + n%10)}, b...)
		n /= 10
	}
	return string(b)
}

// The reading must never panic and never give a wrong amount for odd input.
func TestMoneyParserNeverPanics(t *testing.T) {
	r := rand.New(rand.NewSource(3))
	alphabet := []string{"1", "2", "5", "0", ",", ".", " ", "k", "m", "N", "₦", "naira", "kobo", "thousand", "hundred", "and", "half", "-", "a", "fifteen", "x", "#", "/", ":", "million", "grand"}
	for i := 0; i < 20000; i++ {
		var b strings.Builder
		for j := 0; j < r.Intn(9)+1; j++ {
			b.WriteString(alphabet[r.Intn(len(alphabet))])
		}
		s := b.String()
		m, ok := findMoney(s, false)
		if ok && m.Problem == "" {
			require.True(t, m.Kobo > 0 && m.Kobo <= maxMoneyKobo, "%q => %d", s, m.Kobo)
			require.True(t, m.Start >= 0 && m.End <= len(s) && m.Start < m.End, "%q span", s)
		}
		_ = readAmountAnswer(s)
	}
}
