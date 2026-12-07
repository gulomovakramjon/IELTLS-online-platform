import { supabase } from './supabaseClient.js';

export function todayIsoDate() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function endOfTodayIso() {
  const d = new Date();
  d.setHours(23, 59, 0, 0);
  return d.toISOString();
}

export function formatDueLabel(dueAt, isDailyReminder = false) {
  if (isDailyReminder || !dueAt) {
    return { text: 'Due Today · 11:59 PM', overdue: false, urgent: true };
  }
  const dt = new Date(dueAt);
  const now = new Date();
  const isToday = dt.toDateString() === now.toDateString();
  const timeStr = dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (dt.getTime() < now.getTime()) {
    return { text: `Overdue · ${dt.toLocaleDateString([], { month: 'short', day: 'numeric' })}`, overdue: true, urgent: true };
  }
  if (isToday) {
    return { text: `Due Today · ${timeStr}`, overdue: false, urgent: true };
  }
  return {
    text: `Due ${dt.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${timeStr}`,
    overdue: false,
    urgent: dt.getTime() - now.getTime() <= 86400000,
  };
}

export async function clearTaskNotifications(userId, taskTitle) {
  try {
    if (!userId || !taskTitle) return;
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false)
      .ilike('title', `%${taskTitle.slice(0, 40)}%`);
  } catch { /* non-blocking */ }
}

export async function syncTodayStreakCount(userId, completedCount, totalCount) {
  try {
    const today = todayIsoDate();
    await supabase.from('daily_tracker_logs').upsert(
      {
        user_id: userId,
        report_date: today,
        completed_count: completedCount,
        not_completed_count: Math.max(0, totalCount - completedCount),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,report_date' }
    );
  } catch { /* non-blocking */ }
}

function summarizeAttemptResult(att) {
  if (!att) return null;
  const skill = att.tests?.skill || '';
  const aj = att.answers_json || {};
  const band = att.band_score != null ? Number(att.band_score).toFixed(1) : null;

  if (skill === 'reading' || skill === 'listening') {
    const correct = aj.correct ?? att.raw_score ?? null;
    const total = aj.total ?? null;
    const scorePart = correct != null && total != null ? `${correct}/${total}` : null;
    const parts = ['Completed', scorePart, band ? `Band ${band}` : null].filter(Boolean);
    return { status: 'completed', badge: parts.join(' · '), band };
  }

  if (skill === 'writing') {
    const text = [aj.task1, aj.task2, aj.essay, aj.text].filter((v) => typeof v === 'string').join(' ').trim();
    const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
    if (band) {
      return { status: 'completed', badge: `Completed · ${words ? `${words} words · ` : ''}Band ${band}`, band };
    }
    return { status: 'submitted', badge: `Submitted${words ? ` · ${words} words` : ''} · Awaiting Band`, band: null };
  }

  if (skill === 'speaking') {
    const recCount = aj.paths ? Object.keys(aj.paths).length : 0;
    if (band) {
      return { status: 'completed', badge: `Completed · ${recCount ? `${recCount} rec · ` : ''}Band ${band}`, band };
    }
    return { status: 'submitted', badge: `Submitted${recCount ? ` · ${recCount} recording${recCount === 1 ? '' : 's'}` : ''} · Awaiting Band`, band: null };
  }

  return { status: 'completed', badge: band ? `Completed · Band ${band}` : 'Completed', band };
}

/**
 * System-Verified Automatic Completion Check-Up:
 * Scans today's submitted CDI attempts and auto-verifies matching daily skill tasks
 * (`verified_by = 'auto'`), returning exact score/Band/word-count summaries.
 */
export async function loadAndAutoVerifyTodo(profile) {
  const today = todayIsoDate();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  try {
    const [tasksRes, compRes, attRes] = await Promise.all([
      supabase.from('daily_todo_tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('daily_todo_completions').select('*').eq('student_id', profile.id).eq('task_date', today),
      supabase
        .from('attempts')
        .select('id,status,band_score,raw_score,answers_json,completed_at,tests(skill,title)')
        .eq('user_id', profile.id)
        .gte('completed_at', startOfDay.toISOString())
        .order('completed_at', { ascending: false }),
    ]);

    if (tasksRes.error) {
      return { tasks: [], completions: new Map(), skillResults: new Map(), error: tasksRes.error };
    }

    const isStaff = profile?.role === 'teacher' || profile?.role === 'admin';
    const tasks = (tasksRes.data || []).filter((t) =>
      isStaff || t.task_scope === 'global' || t.assigned_to_user_id === profile.id
    );

    const compMap = new Map();
    (compRes.data || []).forEach((c) => {
      // Only trust system-verified completions (`verified_by === 'auto'`)
      if (c.completed && c.verified_by === 'auto') {
        compMap.set(c.task_id, c);
      }
    });

    const skillResults = new Map();
    (attRes.data || []).forEach((a) => {
      const sk = a.tests?.skill;
      if (sk && !skillResults.has(sk)) {
        skillResults.set(sk, summarizeAttemptResult(a));
      }
    });

    const autoUpserts = [];
    for (const t of tasks) {
      const existing = compMap.get(t.id);
      if (existing?.completed) continue;
      if (t.task_category === 'daily_skill_reminder' && t.linked_skill && skillResults.has(t.linked_skill)) {
        const rec = {
          task_id: t.id,
          student_id: profile.id,
          task_date: today,
          completed: true,
          verified_by: 'auto',
          completed_at: new Date().toISOString(),
        };
        autoUpserts.push(rec);
        compMap.set(t.id, rec);
        clearTaskNotifications(profile.id, t.title);
      }
    }

    if (autoUpserts.length) {
      await supabase.from('daily_todo_completions').upsert(autoUpserts, { onConflict: 'task_id,student_id,task_date' });
      const doneTotal = tasks.filter((t) => compMap.get(t.id)?.completed).length;
      await syncTodayStreakCount(profile.id, doneTotal, tasks.length);
    }

    return { tasks, completions: compMap, skillResults, error: null };
  } catch (e) {
    return { tasks: [], completions: new Map(), skillResults: new Map(), error: e };
  }
}

export async function autoVerifyPracticeSet(profile, practiceSetId) {
  if (!profile?.id || !practiceSetId) return;
  try {
    const today = todayIsoDate();
    const { data: tasks } = await supabase
      .from('daily_todo_tasks')
      .select('id,title')
      .eq('linked_practice_set_id', practiceSetId);
    if (!tasks?.length) return;
    const rows = tasks.map((t) => ({
      task_id: t.id,
      student_id: profile.id,
      task_date: today,
      completed: true,
      verified_by: 'auto',
      completed_at: new Date().toISOString(),
    }));
    await supabase.from('daily_todo_completions').upsert(rows, { onConflict: 'task_id,student_id,task_date' });
    for (const t of tasks) await clearTaskNotifications(profile.id, t.title);
  } catch { /* non-blocking */ }
}
