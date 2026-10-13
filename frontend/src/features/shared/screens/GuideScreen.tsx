import React, { useMemo, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, TextInput, Alert, Keyboard } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import {
  useGetGuideMeQuery,
  useGetGuideTopicQuery,
  useAskGuideQuery,
  useSaveGuideQuestionMutation,
} from '../../../state/features/apiSlice'
import type { GuideTopicSummary } from '../../../types'
import { useAppTheme } from '../../../theme/useAppTheme'
import type { AppTheme } from '../../../theme/theme'
import { ScreenContainer } from '../components/ScreenContainer'
import { AppHeader } from '../components/AppHeader'
import { LearnSection } from '../../tutor/LearnSection'

// KSF Guide: a rule-based helper (NOT AI). It greets the person from real facts about their day
// (name, running operation, role, check-in, team lead), lists the how-to guides for their role,
// answers typed questions by matching the guides we wrote, and - when nothing matches - saves the
// question and can pass it to the team lead or Admin. The server decides what each person sees.

const errorText = (e: any) => e?.data?.message || e?.message || 'Something went wrong. Please try again.'

const GuideScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { data: me, isLoading, isError, refetch } = useGetGuideMeQuery()
  const [text, setText] = useState('')
  const [asked, setAsked] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const { data: answer, isFetching: asking, isError: askFailed } = useAskGuideQuery(asked, { skip: !asked })
  const { data: topic, isFetching: loadingTopic, isError: topicFailed } = useGetGuideTopicQuery(openId ?? '', { skip: !openId })
  const [saveQuestion, { isLoading: saving }] = useSaveGuideQuestionMutation()

  const groups = useMemo(() => {
    const map = new Map<string, GuideTopicSummary[]>()
    for (const t of me?.topics ?? []) {
      map.set(t.category, [...(map.get(t.category) ?? []), t])
    }
    return Array.from(map.entries())
  }, [me])

  const ask = () => {
    const q = text.trim()
    if (!q) return
    Keyboard.dismiss()
    setOpenId(null)
    setAsked(q)
  }

  const sendQuestion = async (sendTo?: 'team_lead' | 'admin') => {
    try {
      const res = await saveQuestion({ text: asked, send_to: sendTo }).unwrap()
      Alert.alert(sendTo ? 'Sent' : 'Saved', res.message || 'Thank you.')
      if (!sendTo) {
        setAsked('')
        setText('')
      }
    } catch (e: any) {
      Alert.alert('Not sent', errorText(e))
    }
  }

  const goTo = (route?: string) => {
    if (route) router.push(route as any)
  }

  const topicRow = (t: GuideTopicSummary) => (
    <TouchableOpacity
      key={t.id}
      style={styles.row}
      onPress={() => setOpenId(t.id)}
      accessibilityRole="button"
      accessibilityLabel={t.title}
    >
      <Text style={styles.rowText}>{t.title}</Text>
      <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
    </TouchableOpacity>
  )

  // ------------------------------------------------------------------ one guide
  if (openId) {
    return (
      <ScreenContainer edges={['top']}>
        <AppHeader title="KSF Guide" subtitle="How to do things" icon="help-circle" showBackButton />
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <TouchableOpacity style={styles.backChip} onPress={() => setOpenId(null)} accessibilityRole="button" accessibilityLabel="Back to all topics">
            <Ionicons name="chevron-back" size={16} color={theme.colors.primary} />
            <Text style={styles.backText}>All topics</Text>
          </TouchableOpacity>
          {loadingTopic ? (
            <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 24 }} />
          ) : topicFailed || !topic ? (
            <Text style={styles.muted}>I could not open that guide. Go back and try again.</Text>
          ) : (
            <View style={styles.card}>
              <Text style={styles.guideTitle}>{topic.title}</Text>
              {topic.intro ? <Text style={styles.intro}>{topic.intro}</Text> : null}
              {topic.steps.map((s, i) => (
                <View key={i} style={styles.stepRow}>
                  <View style={styles.stepNo}>
                    <Text style={styles.stepNoText}>{i + 1}</Text>
                  </View>
                  <Text style={styles.stepText}>{s}</Text>
                </View>
              ))}
              {topic.tip ? (
                <View style={styles.tip}>
                  <Ionicons name="bulb-outline" size={18} color={theme.colors.warning} />
                  <Text style={styles.tipText}>{topic.tip}</Text>
                </View>
              ) : null}
              {topic.route ? (
                <TouchableOpacity style={styles.button} onPress={() => goTo(topic.route)} accessibilityRole="button" accessibilityLabel={topic.route_label || 'Take me there'}>
                  <Ionicons name="navigate" size={18} color={theme.colors.white} />
                  <Text style={styles.buttonText}>Take me there</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </ScrollView>
      </ScreenContainer>
    )
  }

  // ------------------------------------------------------------------- home
  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="KSF Guide" subtitle="Ask me how to do things" icon="help-circle" showBackButton />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <LearnSection />
        {isLoading ? (
          <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 24 }} />
        ) : isError || !me ? (
          <View style={styles.card}>
            <Text style={styles.muted}>I could not load the Guide. Check your connection and try again.</Text>
            <TouchableOpacity style={styles.button} onPress={refetch} accessibilityRole="button" accessibilityLabel="Try again">
              <Text style={styles.buttonText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <View style={styles.greetRow}>
                <View style={styles.iconBox}>
                  <Ionicons name="help-circle" size={26} color={theme.colors.white} />
                </View>
                <Text style={styles.greeting}>{me.greeting}</Text>
              </View>
              {me.lines.map((l, i) => (
                <Text key={i} style={styles.line}>{l}</Text>
              ))}
              <Text style={styles.line}>If you have any questions, please ask me.</Text>
            </View>

            <View style={styles.searchRow}>
              <TextInput
                style={styles.input}
                value={text}
                onChangeText={setText}
                placeholder="Ask a question, e.g. how do I check out?"
                placeholderTextColor={theme.colors.textSecondary}
                returnKeyType="search"
                onSubmitEditing={ask}
                maxLength={200}
                accessibilityLabel="Ask the KSF Guide a question"
              />
              <TouchableOpacity style={styles.askBtn} onPress={ask} accessibilityRole="button" accessibilityLabel="Ask">
                <Ionicons name="search" size={20} color={theme.colors.white} />
              </TouchableOpacity>
            </View>

            {asked ? (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>You asked: “{asked}”</Text>
                {asking ? (
                  <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 8 }} />
                ) : askFailed || !answer ? (
                  <Text style={styles.muted}>I could not answer that just now. Please try again.</Text>
                ) : (
                  <>
                    {answer.answer ? (
                      <View style={styles.answerBox}>
                        <Text style={styles.answerText}>{answer.answer}</Text>
                        {answer.answer_route ? (
                          <TouchableOpacity onPress={() => goTo(answer.answer_route)} accessibilityRole="button" accessibilityLabel="Take me there">
                            <Text style={styles.link}>Take me there</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ) : null}
                    {answer.topics.length > 0 ? (
                      <>
                        <Text style={styles.muted}>These guides may help:</Text>
                        {answer.topics.map(topicRow)}
                      </>
                    ) : null}
                    {answer.not_found ? (
                      <>
                        <Text style={styles.answerText}>I don’t have a guide for that yet.</Text>
                        <Text style={styles.muted}>I can save your question so we write a guide for it, or pass it to a person.</Text>
                        <TouchableOpacity style={styles.button} disabled={saving} onPress={() => sendQuestion('team_lead')} accessibilityRole="button" accessibilityLabel="Ask my team lead">
                          <Text style={styles.buttonText}>Ask my team lead</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.button, styles.buttonGhost]} disabled={saving} onPress={() => sendQuestion('admin')} accessibilityRole="button" accessibilityLabel="Ask Admin">
                          <Text style={[styles.buttonText, { color: theme.colors.primary }]}>Ask Admin</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.plainLink} disabled={saving} onPress={() => sendQuestion()} accessibilityRole="button" accessibilityLabel="Just save my question">
                          <Text style={styles.link}>Just save my question</Text>
                        </TouchableOpacity>
                      </>
                    ) : null}
                  </>
                )}
              </View>
            ) : null}

            {groups.map(([category, topics]) => (
              <View key={category} style={styles.group}>
                <Text style={styles.sectionTitle}>{category}</Text>
                {topics.map(topicRow)}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  )
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    scroll: { padding: 20, paddingBottom: 48, gap: 16 },
    card: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, borderWidth: 1, borderColor: theme.colors.border, gap: 10 },
    greetRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 2 },
    iconBox: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primary },
    greeting: { flex: 1, fontSize: 20, fontWeight: '800', color: theme.colors.text },
    line: { fontSize: 15, lineHeight: 22, color: theme.colors.text },
    muted: { fontSize: 13, color: theme.colors.textSecondary },
    searchRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
    input: { flex: 1, height: 50, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, color: theme.colors.text, paddingHorizontal: 14, fontSize: 15 },
    askBtn: { width: 50, height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primary },
    sectionTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.text, textTransform: 'uppercase', letterSpacing: 0.5 },
    group: { gap: 8 },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 14, paddingVertical: 14 },
    rowText: { flex: 1, fontSize: 15, fontWeight: '600', color: theme.colors.text },
    answerBox: { backgroundColor: theme.colors.background, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: theme.colors.border, gap: 8 },
    answerText: { fontSize: 15, lineHeight: 22, color: theme.colors.text },
    backChip: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
    backText: { fontSize: 14, fontWeight: '700', color: theme.colors.primary },
    guideTitle: { fontSize: 20, fontWeight: '800', color: theme.colors.text },
    intro: { fontSize: 15, lineHeight: 22, color: theme.colors.textSecondary },
    stepRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginTop: 6 },
    stepNo: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primary },
    stepNoText: { color: theme.colors.white, fontWeight: '800', fontSize: 14 },
    stepText: { flex: 1, fontSize: 15, lineHeight: 22, color: theme.colors.text },
    tip: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: theme.colors.background, borderRadius: 12, padding: 12, marginTop: 8 },
    tipText: { flex: 1, fontSize: 14, lineHeight: 20, color: theme.colors.text },
    button: { height: 50, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: theme.colors.primary, marginTop: 8 },
    buttonGhost: { backgroundColor: 'transparent', borderWidth: 2, borderColor: theme.colors.primary },
    buttonText: { color: theme.colors.white, fontWeight: '800', fontSize: 16 },
    plainLink: { alignItems: 'center', paddingVertical: 10 },
    link: { color: theme.colors.primary, fontWeight: '700', fontSize: 14 },
  })

export default GuideScreen
