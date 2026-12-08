import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { LETTERS, LetterChip } from '@/components/game-ui';
import { BackButton, Button, Card, Chip, ErrorBox, Eyebrow, Grid, Hint, Pixel, Row, Screen, Split, T, Well } from '@/components/ui';
import { questionBank, type Question, type Subject } from '@/data/question-bank';
import { useLiveQuery } from '@/db/live';
import { checkQuestion, deleteQuizSet, getQuizSet, renameQuizSet, saveQuestions } from '@/db/queries';
import { colors, fonts, radius } from '@/theme';

const EMPTY: Question = { text: '', options: ['', '', '', ''], answer: 0, why: '' };
const SUBJECTS = Object.keys(questionBank) as Subject[];

/** Reads CSV lines: question, A, B, C, D, correct letter, explanation (quotes allowed). */
function parseCsv(text: string) {
  const ok: Question[] = [];
  let bad = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cells: string[] = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = !quoted;
      } else if (ch === ',' && !quoted) {
        cells.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    cells.push(cur.trim());
    const answer = LETTERS.indexOf((cells[5] ?? '').toUpperCase());
    const q: Question = {
      text: cells[0] ?? '',
      options: [cells[1] ?? '', cells[2] ?? '', cells[3] ?? '', cells[4] ?? ''],
      answer,
      why: cells[6] ?? '',
    };
    if (answer < 0 || checkQuestion(q)) bad++;
    else ok.push(q);
  }
  return { ok, bad };
}

export default function QuestionEditor() {
  const db = useSQLiteContext();
  const { setId } = useLocalSearchParams<{ setId?: string }>();
  const id = Number(setId) || 0;
  const set = useLiveQuery(`quiz-set-editor:${id}`, (d) => getQuizSet(d, id));

  const [draft, setDraft] = useState<Question>(EMPTY);
  const [editing, setEditing] = useState<number | null>(null); // index being edited, null = adding new
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [csv, setCsv] = useState('');
  const [csvMsg, setCsvMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (set) setTitle(set.title);
  }, [set?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(null), 2000);
    return () => clearTimeout(t);
  }, [saved]);

  if (set === undefined) return null;
  if (!set) {
    return (
      <Screen width="narrow">
        <Row gap={12}>
          <BackButton onPress={() => router.back()} />
          <Pixel size={16}>QUESTIONS</Pixel>
        </Row>
        <Card>
          <T>This quiz set was not found. It may have been deleted.</T>
        </Card>
      </Screen>
    );
  }

  const list = set.questions;
  const usingSample = list.length === 0;

  async function save(next: Question[], message: string) {
    await saveQuestions(db, set!.id, next);
    setSaved(message);
  }

  async function submit() {
    const problem = checkQuestion(draft);
    if (problem) return setError(problem);
    setError(null);
    if (editing === null) await save([...list, draft], 'Question added');
    else await save(list.map((q, i) => (i === editing ? draft : q)), 'Changes saved');
    setDraft(EMPTY);
    setEditing(null);
  }

  function startEdit(i: number) {
    setEditing(i);
    setDraft({ ...list[i], options: [...list[i].options] as Question['options'] });
    setError(null);
  }

  function move(i: number, by: number) {
    const j = i + by;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    save(next, 'Order saved');
  }

  function importCsv() {
    const { ok, bad } = parseCsv(csv);
    if (!ok.length) return setCsvMsg({ text: 'No questions found. Check the format below.', ok: false });
    save([...list, ...ok], `${ok.length} imported`);
    setCsv('');
    setCsvMsg({ text: `Added ${ok.length} question${ok.length === 1 ? '' : 's'}${bad ? `, skipped ${bad} line${bad === 1 ? '' : 's'} with mistakes` : ''}.`, ok: bad === 0 });
  }

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 8 }}>
        <Row gap={12} style={{ flexShrink: 1 }}>
          <BackButton onPress={() => router.back()} />
          <Pixel size={16} style={{ flexShrink: 1 }}>
            QUESTION EDITOR
          </Pixel>
        </Row>
        {saved && (
          <View style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: 'rgba(74,222,128,0.15)' }}>
            <T size={13} weight="bold" color={colors.green}>
              ✓ {saved}
            </T>
          </View>
        )}
      </Row>

      <Split
        sideMinCols={1}
        sideWidth={340}
        sideMin={300}
        main={
          <>
            {/* add or edit one question */}
            <Card style={{ gap: 12 }} borderColor={editing !== null ? colors.yellow : colors.border}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T size={20} weight="bold">
                  {editing === null ? `Add question ${list.length + 1}` : `Edit question ${editing + 1}`}
                </T>
                {editing !== null && (
                  <Button
                    label="Cancel"
                    variant="secondary"
                    style={{ minHeight: 38 }}
                    onPress={() => {
                      setEditing(null);
                      setDraft(EMPTY);
                      setError(null);
                    }}
                  />
                )}
              </Row>

              <Label>Question</Label>
              <TextInput
                value={draft.text}
                onChangeText={(text) => setDraft({ ...draft, text })}
                multiline
                placeholder="e.g. Which gate outputs 1 only when both inputs are 1?"
                placeholderTextColor={colors.dim}
                style={[input, { minHeight: 56 }]}
              />

              <Label>Answers · tap the circle next to the correct one</Label>
              <Grid min={240} minCols={1} gap={10}>
                {draft.options.map((o, i) => {
                  const on = i === draft.answer;
                  return (
                    <View key={i} style={[input, { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 0, borderColor: on ? colors.green : colors.border }]}>
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={`Mark answer ${LETTERS[i]} correct`}
                        onPress={() => setDraft({ ...draft, answer: i })}
                        hitSlop={8}
                        style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: on ? colors.green : colors.muted, alignItems: 'center', justifyContent: 'center' }}>
                        {on && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colors.green }} />}
                      </Pressable>
                      <LetterChip i={i} size={24} />
                      <TextInput
                        value={o}
                        onChangeText={(t) => setDraft({ ...draft, options: draft.options.map((x, j) => (j === i ? t : x)) as Question['options'] })}
                        placeholder={`Answer ${LETTERS[i]}`}
                        placeholderTextColor={colors.dim}
                        maxLength={40}
                        style={{ flex: 1, height: 48, color: colors.text, fontFamily: fonts.medium, fontSize: 15 }}
                      />
                      {on && (
                        <T size={12} weight="bold" color={colors.green}>
                          correct
                        </T>
                      )}
                    </View>
                  );
                })}
              </Grid>

              <Label>Explanation shown after answering (optional)</Label>
              <TextInput
                value={draft.why}
                onChangeText={(why) => setDraft({ ...draft, why })}
                multiline
                placeholder="e.g. AND gives 1 only when every input is 1."
                placeholderTextColor={colors.dim}
                style={[input, { minHeight: 48 }]}
              />
              <ErrorBox text={error} />
              <Button label={editing === null ? 'Save question' : 'Save changes'} onPress={submit} />
            </Card>

            {/* the questions in this set */}
            <Card style={{ gap: 10 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T size={18} weight="bold">
                  Questions in this set
                </T>
                <T size={13} weight="bold" color={list.length >= 5 ? colors.green : colors.orange}>
                  {list.length} question{list.length === 1 ? '' : 's'}
                </T>
              </Row>
              {usingSample ? (
                <Well>
                  <T size={14} color={colors.soft}>
                    No questions yet. Until you add some, students play the {set.bank ?? 'Logic'} sample questions. Add at least 5 so
                    every game has enough rounds.
                  </T>
                </Well>
              ) : (
                list.map((q, i) => (
                  <Well key={i} style={{ gap: 8, borderWidth: 2, borderColor: editing === i ? colors.yellow : 'transparent' }}>
                    <Row style={{ alignItems: 'flex-start' }}>
                      <Pixel size={10} color={colors.cyan} style={{ width: 28, marginTop: 3 }}>
                        {i + 1}
                      </Pixel>
                      <T weight="bold" style={{ flex: 1 }}>
                        {q.text}
                      </T>
                    </Row>
                    <Row gap={6} style={{ flexWrap: 'wrap', marginLeft: 28 }}>
                      {q.options.map((o, j) => (
                        <View
                          key={j}
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: radius.sm,
                            borderWidth: 1.5,
                            borderColor: j === q.answer ? colors.green : colors.border,
                          }}>
                          <T size={12} color={j === q.answer ? colors.green : colors.soft} weight={j === q.answer ? 'bold' : 'regular'}>
                            {LETTERS[j]}. {o}
                            {j === q.answer ? ' ✓' : ''}
                          </T>
                        </View>
                      ))}
                    </Row>
                    <Row gap={6} style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                      <SmallBtn label="▲" hint="Move up" onPress={() => move(i, -1)} disabled={i === 0} />
                      <SmallBtn label="▼" hint="Move down" onPress={() => move(i, 1)} disabled={i === list.length - 1} />
                      <SmallBtn label="Edit" onPress={() => startEdit(i)} />
                      <SmallBtn
                        label="Delete"
                        danger
                        onPress={() => {
                          save(list.filter((_, j) => j !== i), 'Question deleted');
                          if (editing === i) {
                            setEditing(null);
                            setDraft(EMPTY);
                          }
                        }}
                      />
                    </Row>
                  </Well>
                ))
              )}
            </Card>
          </>
        }
        side={
          <>
            <Card style={{ gap: 10 }}>
              <Eyebrow>Quiz set</Eyebrow>
              <TextInput value={title} onChangeText={setTitle} maxLength={40} style={input} accessibilityLabel="Quiz set title" />
              {title.trim() !== set.title && (
                <Button
                  label="Rename"
                  variant="outline"
                  onPress={async () => {
                    const r = await renameQuizSet(db, set.id, title);
                    if (r.ok) setSaved('Renamed');
                  }}
                />
              )}
              <T size={13} color={colors.muted}>
                Every game in this class uses these questions, in this order.
              </T>
            </Card>

            <Card style={{ gap: 10 }}>
              <Eyebrow>Start fast</Eyebrow>
              <T size={13} color={colors.soft}>
                Add the 10 sample questions of a subject, then edit them.
              </T>
              <Row gap={6} style={{ flexWrap: 'wrap' }}>
                {SUBJECTS.map((s) => (
                  <Chip key={s} label={s} onPress={() => save([...list, ...questionBank[s]], `${s} samples added`)} />
                ))}
              </Row>
            </Card>

            <Card style={{ gap: 10 }}>
              <Eyebrow>Import from CSV</Eyebrow>
              <T size={12} color={colors.muted}>
                One question per line: question, A, B, C, D, correct letter, explanation
              </T>
              <TextInput
                value={csv}
                onChangeText={setCsv}
                multiline
                placeholder={'What is 2 + 2?,3,4,5,6,B,Two plus two is four.'}
                placeholderTextColor={colors.dim}
                style={[input, { minHeight: 90, fontSize: 13 }]}
              />
              {csvMsg && (
                <T size={13} color={csvMsg.ok ? colors.green : colors.orange}>
                  {csvMsg.text}
                </T>
              )}
              <Button label="Add from CSV" variant="secondary" onPress={importCsv} disabled={!csv.trim()} />
            </Card>

            <Card style={{ gap: 10 }} borderColor={confirmDelete ? colors.red : colors.border}>
              {confirmDelete ? (
                <>
                  <T size={14} color={colors.soft}>
                    Delete “{set.title}” and all its questions? Scores already earned stay.
                  </T>
                  <Row gap={8}>
                    <Button label="Keep it" variant="secondary" style={{ flex: 1 }} onPress={() => setConfirmDelete(false)} />
                    <Button
                      label="Delete"
                      style={{ flex: 1, backgroundColor: colors.red, borderColor: colors.red }}
                      onPress={async () => {
                        await deleteQuizSet(db, set.id);
                        router.back();
                      }}
                    />
                  </Row>
                </>
              ) : (
                <Button label="Delete quiz set" variant="secondary" onPress={() => setConfirmDelete(true)} />
              )}
            </Card>
          </>
        }
      />
      <Hint>Questions save as soon as you press Save. Students see changes the next time they start a game.</Hint>
    </Screen>
  );
}

function Label({ children }: { children: string }) {
  return (
    <T size={13} color={colors.soft}>
      {children}
    </T>
  );
}

function SmallBtn({ label, hint, onPress, disabled, danger }: { label: string; hint?: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ?? label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: 40,
        height: 36,
        paddingHorizontal: 10,
        borderRadius: radius.sm,
        borderWidth: 2,
        borderColor: danger ? colors.red : colors.border,
        backgroundColor: pressed ? colors.cardRaised : colors.card,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.35 : 1,
      })}>
      <T size={13} weight="bold" color={danger ? colors.redSoft : colors.text}>
        {label}
      </T>
    </Pressable>
  );
}

const input = {
  backgroundColor: colors.bg,
  borderWidth: 2,
  borderColor: colors.border,
  borderRadius: radius.md,
  paddingHorizontal: 14,
  paddingVertical: 12,
  color: colors.text,
  fontFamily: fonts.medium,
  fontSize: 15,
};
