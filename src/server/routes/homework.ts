import { Router } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import { supabaseAdmin, supabaseForUser } from '../lib/supabase';
import type { TableUpdate } from '../lib/supabase';
import type { TableInsert } from '../lib/supabase';
import { requireAuth, requireRole, getBearerToken } from '../auth/session';
import { extractTextFromFile, extractQuestionsFromText } from '../lib/homeworkExtraction';
import { notifyUsers } from '../lib/notify';
import type { Request } from 'express';
import type { SubjectId } from '../../types';

export const homeworkRouter = Router();

const SUBJECT_IDS: SubjectId[] = [
  'mathematics',
  'english',
  'physics',
  'chemistry',
  'biology',
  'uzbek',
  'history',
  'geography',
  'computer_science',
  'russian',
  'uzbekistan_history',
];
function isSubjectId(value: unknown): value is SubjectId {
  return typeof value === 'string' && (SUBJECT_IDS as string[]).includes(value);
}

/** Matches the fixedQuestionIds cap on POST /api/b2b/mock-exams — an
 * unbounded text[] here is both a storage and a hydration-cost hole. */
const MAX_HOMEWORK_QUESTIONS = 100;

function userClient(req: Request) {
  const token = getBearerToken(req);
  if (!token) throw Object.assign(new Error('missing_token'), { status: 401 });
  return supabaseForUser(token);
}

const homeworkFileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    cb(
      null,
      [
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/msword',
      ].includes(file.mimetype)
    );
  },
});

interface HomeworkRow {
  id: string;
  center_id: string;
  created_by: string | null;
  title: string;
  description: string | null;
  kind: 'topic_practice' | 'mock_exam';
  subject_id: SubjectId;
  question_ids: string[] | null;
  mock_exam_id: string | null;
  source_file_url: string | null;
  visible_from: string;
  visible_until: string | null;
  created_at: string;
  profiles?: { name: string } | null;
  homework_assignment_groups?: { group_id: string; duration_minutes_override: number | null; groups: { name: string } | null }[];
}

function mapHomeworkRow(row: HomeworkRow, completion?: { assignedCount: number; completedCount: number }) {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    kind: row.kind,
    subjectId: row.subject_id,
    questionIds: row.question_ids ?? [],
    mockExamId: row.mock_exam_id,
    sourceFileUrl: row.source_file_url,
    visibleFrom: row.visible_from,
    visibleUntil: row.visible_until,
    createdAt: row.created_at,
    createdByName: row.profiles?.name ?? undefined,
    groups: (row.homework_assignment_groups ?? []).map((g) => ({
      groupId: g.group_id,
      groupName: g.groups?.name ?? '',
      durationMinutesOverride: g.duration_minutes_override,
    })),
    assignedCount: completion?.assignedCount ?? undefined,
    completedCount: completion?.completedCount ?? undefined,
  };
}

const HOMEWORK_SELECT = '*, profiles(name), homework_assignment_groups(group_id, groups(name))';

// ============================================================================
// Staff — create/list/detail/delete
// ============================================================================

// POST /api/b2b/homework — multipart. Either references existing content
// (questionIds for topic_practice / mockExamId for mock_exam) or uploads a
// file for AI extraction (creates fresh is_b2b_custom questions, or a fresh
// b2b_custom mock, then uses that). Never both.
//
// SECURITY NOTE: homework-files bucket MUST be configured as private with RLS enabled.
// All URLs returned are signed URLs with 7-day expiry; never fall back to public URLs.
// Signed URLs are enforced by bucket RLS policies that restrict access to authenticated users
// in the same center.
homeworkRouter.post(
  '/b2b/homework',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  homeworkFileUpload.single('file'),
  async (req, res, next) => {
    try {
      if (!req.user!.centerId) {
        res.status(400).json({ error: 'no_center' });
        return;
      }
      const body = req.body ?? {};
      if (typeof body.title !== 'string' || !body.title.trim()) {
        res.status(400).json({ error: 'invalid_title' });
        return;
      }
      if (body.kind !== 'topic_practice' && body.kind !== 'mock_exam') {
        res.status(400).json({ error: 'invalid_kind' });
        return;
      }
      if (!isSubjectId(body.subjectId)) {
        res.status(400).json({ error: 'invalid_subject_id' });
        return;
      }
      const topicId = body.topicId ?? `${body.subjectId}_homework`;
      if (typeof topicId !== 'string' || !topicId.trim()) {
        res.status(400).json({ error: 'invalid_topic_id' });
        return;
      }
      const visibleFrom = new Date(body.visibleFrom);
      const visibleUntil = body.visibleUntil ? new Date(body.visibleUntil) : null;
      if (Number.isNaN(visibleFrom.getTime()) || (visibleUntil && (Number.isNaN(visibleUntil.getTime()) || visibleUntil <= visibleFrom))) {
        res.status(400).json({ error: 'invalid_visibility_window' });
        return;
      }
      let groupIds: string[];
      try {
        groupIds = JSON.parse(body.groupIds ?? '[]');
      } catch {
        groupIds = [];
      }
      if (!Array.isArray(groupIds) || groupIds.length === 0 || !groupIds.every((g) => typeof g === 'string')) {
        res.status(400).json({ error: 'invalid_group_ids' });
        return;
      }
      let groupDurationMinutes: Record<string, number | null> = {};
      try {
        const parsed = JSON.parse(body.groupDurationMinutes ?? '{}');
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) groupDurationMinutes = parsed as Record<string, number | null>;
      } catch {
        res.status(400).json({ error: 'invalid_group_duration_minutes' });
        return;
      }
      for (const groupId of groupIds) {
        const value = groupDurationMinutes[groupId];
        if (value != null && (!Number.isInteger(value) || value < 1 || value > 300)) {
          res.status(400).json({ error: 'invalid_group_duration_minutes' });
          return;
        }
      }

      const db = userClient(req);
      // RLS-scoped: every group id must actually be visible/owned by this
      // caller's center — a foreign group id silently drops out here rather
      // than being included, so the count check below catches it as a 404.
      const { data: ownedGroups, error: groupsError } = await db.from('groups').select('id').in('id', groupIds);
      if (groupsError) throw groupsError;
      if (!ownedGroups || ownedGroups.length !== groupIds.length) {
        res.status(404).json({ error: 'group_not_found' });
        return;
      }

      let sourceFileUrl: string | null = null;
      let questionIds: string[] | null = null;
      let mockExamId: string | null = null;

      if (req.file) {
        const text = await extractTextFromFile(req.file.buffer, req.file.mimetype);
        const subjectName = body.subjectId;
        const extracted = await extractQuestionsFromText(text, subjectName);

        const ext = req.file.mimetype === 'application/pdf' ? 'pdf' : 'docx';
        const storagePath = `${req.user!.centerId}/${Date.now()}_${crypto.randomUUID().slice(0, 8)}.${ext}`;
        const { error: uploadError } = await supabaseAdmin.storage
          .from('homework-files')
          .upload(storagePath, req.file.buffer, { contentType: req.file.mimetype });
        if (uploadError) throw uploadError;
        // Use signed URL (7 days expiry) instead of public URL for security
        const { data: signedUrlData, error: signedUrlError } = await supabaseAdmin.storage
          .from('homework-files')
          .createSignedUrl(storagePath, 7 * 24 * 60 * 60); // 7 days
        if (signedUrlError) throw signedUrlError;
        sourceFileUrl = signedUrlData.signedUrl;

        const questionRows: TableInsert<'questions'>[] = extracted.map((q) => ({
          id: `hw_q_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`,
          subject_id: body.subjectId,
          topic_id: topicId,
          difficulty: 'medium',
          question_text: q.questionText,
          options: q.options,
          correct_option_id: q.correctOptionId,
          explanation: q.explanation,
          is_b2b_custom: true,
          created_by: req.user!.id,
          center_id: req.user!.centerId,
        }));
        const { data: insertedQuestions, error: qInsertError } = await supabaseAdmin.from('questions').insert(questionRows).select('id');
        if (qInsertError) throw qInsertError;
        const insertedIds = (insertedQuestions as { id: string }[]).map((q) => q.id);

        if (body.kind === 'topic_practice') {
          questionIds = insertedIds;
        } else {
          const newMockId = `hw_mock_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
          const { error: mockInsertError } = await db.from('mock_exam_definitions').insert({
            id: newMockId,
            title: body.title.trim(),
            subject_id: body.subjectId,
            type: 'b2b_custom',
            question_count: insertedIds.length,
            duration_minutes: Math.max(15, insertedIds.length * 2),
            description: `Extracted from uploaded file for homework "${body.title.trim()}".`,
            passing_score: 60,
            created_by: req.user!.id,
            center_id: req.user!.centerId,
            is_public: false,
          });
          if (mockInsertError) throw mockInsertError;
          mockExamId = newMockId;
        }
      } else if (body.kind === 'topic_practice') {
        let ids: unknown;
        try {
          ids = JSON.parse(body.questionIds ?? '[]');
        } catch {
          ids = [];
        }
        if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === 'string' && Boolean(id.trim()))) {
          res.status(400).json({ error: 'invalid_question_ids' });
          return;
        }
        const uniqueQuestionIds = [...new Set(ids as string[])];
        if (uniqueQuestionIds.length !== ids.length || uniqueQuestionIds.length > MAX_HOMEWORK_QUESTIONS) {
          res.status(400).json({ error: 'invalid_question_ids' });
          return;
        }
        // SECURITY: question_ids is a bare text[] with no FK (0014_homework.sql)
        // and it is later hydrated through the service-role client, so this is
        // the only place the assigner's right to these questions is checked.
        // The rule is exactly applyQuestionVisibility's (student.ts): the
        // shared standard bank is open to everyone, a B2B custom question only
        // to its own center, and within that center only if it is shared
        // (visibility='center'), authored by this caller, or the caller
        // administers the center. Mirrors POST /api/b2b/mock-exams'
        // fixedQuestionIds check, which is stricter only because a B2B mock
        // may not draw on the standard bank at all.
        const { data: questionRows, error: questionsError } = await supabaseAdmin
          .from('questions')
          .select('id, center_id, created_by, visibility, is_b2b_custom')
          .in('id', uniqueQuestionIds);
        if (questionsError) throw questionsError;
        const assignable = (questionRows ?? []).filter((question) =>
          !question.is_b2b_custom
          || (question.center_id === req.user!.centerId
            && (question.visibility === 'center'
              || question.created_by === req.user!.id
              || req.user!.role === 'center_admin'
              || req.user!.role === 'superadmin'))
        );
        if (assignable.length !== uniqueQuestionIds.length) {
          res.status(400).json({ error: 'invalid_question_ids' });
          return;
        }
        questionIds = uniqueQuestionIds;
      } else {
        if (typeof body.mockExamId !== 'string' || !body.mockExamId) {
          res.status(400).json({ error: 'invalid_mock_exam_id' });
          return;
        }
        const { data: mock, error: mockError } = await db.from('mock_exam_definitions').select('id').eq('id', body.mockExamId).maybeSingle();
        if (mockError) throw mockError;
        if (!mock) {
          res.status(404).json({ error: 'mock_not_found' });
          return;
        }
        mockExamId = body.mockExamId;
      }

      const id = `hw_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
      const { error: insertError } = await db.from('homework_assignments').insert({
        id,
        center_id: req.user!.centerId,
        created_by: req.user!.id,
        title: body.title.trim(),
        description: typeof body.description === 'string' ? body.description : null,
        kind: body.kind,
        subject_id: body.subjectId,
        question_ids: questionIds,
        mock_exam_id: mockExamId,
        source_file_url: sourceFileUrl,
        visible_from: visibleFrom.toISOString(),
        visible_until: visibleUntil?.toISOString() ?? null,
      });
      if (insertError) throw insertError;

      const { error: groupsInsertError } = await db
        .from('homework_assignment_groups')
        .insert(groupIds.map((groupId) => ({
          assignment_id: id,
          group_id: groupId,
          duration_minutes_override: groupDurationMinutes[groupId] ?? null,
        })));
      if (groupsInsertError) throw groupsInsertError;

      const { data: created, error: fetchError } = await db.from('homework_assignments').select(HOMEWORK_SELECT).eq('id', id).single();
      if (fetchError) throw fetchError;

      // Tell every student in the assigned groups on both channels. A
      // scheduled assignment used to appear silently at its opening time;
      // notify immediately with the opening time so students are never left
      // wondering why a task suddenly appeared in their dashboard.
      const { data: memberRows } = await supabaseAdmin
        .from('group_students')
        .select('student_id')
        .in('group_id', groupIds);
      const studentIds = Array.from(new Set(((memberRows ?? []) as { student_id: string }[]).map((r) => r.student_id)));
      const deadline = visibleUntil ? visibleUntil.toLocaleDateString('uz-UZ') : 'ochiq muddat';
      const isVisibleNow = visibleFrom.getTime() <= Date.now();
      const opensAt = visibleFrom.toLocaleString('uz-UZ');
      await notifyUsers({
        userIds: studentIds,
        title: isVisibleNow ? 'Yangi uy vazifasi' : 'Rejalashtirilgan uy vazifasi',
        message: isVisibleNow
          ? `${body.title.trim()} — muddat: ${deadline}`
          : `${body.title.trim()} — ${opensAt} dan ochiladi.`,
        type: 'b2b',
        telegramText: isVisibleNow
          ? `📝 Yangi uy vazifasi: "${body.title.trim()}"\n\nMuddat: ${deadline}\n\nSaytdagi "Uy vazifa" bo'limiga kirib bajarishingiz mumkin.`
          : `📝 Yangi uy vazifasi rejalashtirildi: "${body.title.trim()}"\n\n${opensAt} dan ochiladi.\nMuddat: ${deadline}\n\nVaqti kelganda saytdagi "Uy vazifa" bo'limida paydo bo'ladi.`,
      });

      res.status(201).json(mapHomeworkRow(created as unknown as HomeworkRow));
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/b2b/homework — staff, center-scoped list with per-assignment
// completion counts (assigned = distinct students across its groups;
// completed = distinct students with a tagged practice_results/
// mock_exam_results row).
homeworkRouter.get('/b2b/homework', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const db = userClient(req);
    const { data, error } = await db.from('homework_assignments').select(HOMEWORK_SELECT).order('created_at', { ascending: false });
    if (error) throw error;

    const rows = (data ?? []) as unknown as HomeworkRow[];
    const items = await Promise.all(
      rows.map(async (row) => {
        const groupIds = (row.homework_assignment_groups ?? []).map((g) => g.group_id);
        if (groupIds.length === 0) return mapHomeworkRow(row, { assignedCount: 0, completedCount: 0 });

        const { data: studentRows } = await supabaseAdmin.from('group_students').select('student_id').in('group_id', groupIds);
        const studentIds = Array.from(new Set((studentRows ?? []).map((s) => s.student_id as string)));

        let completedCount = 0;
        if (studentIds.length > 0) {
          const table = row.kind === 'topic_practice' ? 'practice_results' : 'mock_exam_results';
          const { data: completedRows } = await supabaseAdmin
            .from(table)
            .select('user_id')
            .eq('homework_assignment_id', row.id)
            .in('user_id', studentIds);
          completedCount = new Set((completedRows ?? []).map((r) => r.user_id as string)).size;
        }

        return mapHomeworkRow(row, { assignedCount: studentIds.length, completedCount });
      })
    );

    res.json({ items });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/b2b/homework/:id — Auth: teacher/superadmin.
// Update a homework assignment. Can update: title, description, visibleFrom, visibleUntil, groupIds.
// RLS already scopes this to assignments owned by the caller's center.
homeworkRouter.patch('/b2b/homework/:id', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const { title, description, visibleFrom, visibleUntil, groupIds: newGroupIds, groupDurationMinutes } = req.body;
    const db = userClient(req);

    // Build update object with only provided fields
    const updates: TableUpdate<'homework_assignments'> = {};
    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ error: 'invalid_title' });
        return;
      }
      updates.title = title.trim();
    }
    if (description !== undefined) {
      updates.description = typeof description === 'string' ? description : null;
    }
    if (visibleFrom !== undefined || visibleUntil !== undefined) {
      const from = visibleFrom ? new Date(visibleFrom) : null;
      const until = visibleUntil ? new Date(visibleUntil) : null;
      if ((from && Number.isNaN(from.getTime())) || (until && Number.isNaN(until.getTime()))) {
        res.status(400).json({ error: 'invalid_visibility_window' });
        return;
      }
      if (from && until && until <= from) {
        res.status(400).json({ error: 'invalid_visibility_window' });
        return;
      }
      if (from) updates.visible_from = from.toISOString();
      if (visibleUntil !== undefined) updates.visible_until = until?.toISOString() ?? null;
    }

    if (Object.keys(updates).length === 0 && newGroupIds === undefined && groupDurationMinutes === undefined) {
      res.status(400).json({ error: 'no_updates' });
      return;
    }

    // Update homework_assignments
    if (Object.keys(updates).length > 0) {
      const { error: updateError } = await db.from('homework_assignments').update(updates).eq('id', req.params.id);
      if (updateError) throw updateError;
    }

    // Update groups if provided
    if (newGroupIds !== undefined && !Array.isArray(newGroupIds)) {
      res.status(400).json({ error: 'invalid_group_ids' });
      return;
    }
    if (Array.isArray(newGroupIds)) {
      if (!newGroupIds.every((g) => typeof g === 'string')) {
        res.status(400).json({ error: 'invalid_group_ids' });
        return;
      }
      if (newGroupIds.length === 0) {
        res.status(400).json({ error: 'invalid_group_ids' });
        return;
      }
      // SECURITY: Verify the assignment belongs to this user's center before allowing group reassignment
      const { data: assignment, error: assignmentError } = await db
        .from('homework_assignments')
        .select('id')
        .eq('id', req.params.id)
        .maybeSingle();
      if (assignmentError) throw assignmentError;
      if (!assignment) {
        res.status(404).json({ error: 'assignment_not_found' });
        return;
      }

      // Verify all groups exist and belong to the caller's center
      const { data: ownedGroups, error: groupsError } = await db.from('groups').select('id').in('id', newGroupIds);
      if (groupsError) throw groupsError;
      if (!ownedGroups || ownedGroups.length !== newGroupIds.length) {
        res.status(404).json({ error: 'group_not_found' });
        return;
      }
      // Delete old assignments and insert new ones
      const { error: deleteError } = await db.from('homework_assignment_groups').delete().eq('assignment_id', req.params.id);
      if (deleteError) throw deleteError;
      const normalizedDurations = groupDurationMinutes && typeof groupDurationMinutes === 'object' && !Array.isArray(groupDurationMinutes)
        ? groupDurationMinutes as Record<string, number | null>
        : {};
      for (const groupId of newGroupIds) {
        const value = normalizedDurations[groupId];
        if (value != null && (!Number.isInteger(value) || value < 1 || value > 300)) {
          res.status(400).json({ error: 'invalid_group_duration_minutes' });
          return;
        }
      }
      const { error: insertError } = await db
        .from('homework_assignment_groups')
        .insert(newGroupIds.map((groupId) => ({
          assignment_id: req.params.id,
          group_id: groupId,
          duration_minutes_override: normalizedDurations[groupId] ?? null,
        })));
      if (insertError) throw insertError;
    } else if (groupDurationMinutes !== undefined) {
      if (!groupDurationMinutes || typeof groupDurationMinutes !== 'object' || Array.isArray(groupDurationMinutes)) {
        res.status(400).json({ error: 'invalid_group_duration_minutes' });
        return;
      }
      const { data: existingGroups, error: existingGroupsError } = await db
        .from('homework_assignment_groups')
        .select('group_id')
        .eq('assignment_id', req.params.id);
      if (existingGroupsError) throw existingGroupsError;
      for (const row of existingGroups ?? []) {
        const value = (groupDurationMinutes as Record<string, number | null>)[row.group_id];
        if (value != null && (!Number.isInteger(value) || value < 1 || value > 300)) {
          res.status(400).json({ error: 'invalid_group_duration_minutes' });
          return;
        }
        const { error: durationError } = await db
          .from('homework_assignment_groups')
          .update({ duration_minutes_override: value ?? null })
          .eq('assignment_id', req.params.id)
          .eq('group_id', row.group_id);
        if (durationError) throw durationError;
      }
    }

    // Fetch and return the updated assignment
    const { data: updated, error: fetchError } = await db.from('homework_assignments').select(HOMEWORK_SELECT).eq('id', req.params.id).single();
    if (fetchError) throw fetchError;
    if (!updated) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    res.json(mapHomeworkRow(updated as unknown as HomeworkRow));
  } catch (err) {
    next(err);
  }
});

// DELETE /api/b2b/homework/:id
homeworkRouter.delete('/b2b/homework/:id', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const db = userClient(req);
    const { data: deleted, error } = await db.from('homework_assignments').delete().eq('id', req.params.id).select('id');
    if (error) throw error;
    if (!deleted || deleted.length === 0) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Student — visible-now homework across their groups
// ============================================================================

// GET /api/b2b/homework/:id/submissions — per-student homework completion
// visibility. Auth: teacher/center_admin/superadmin. Returns array of students
// with completion status, score, and accuracy for this homework assignment.
homeworkRouter.get(
  '/b2b/homework/:id/submissions',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const db = userClient(req);
      // Ownership check: does this homework belong to this caller's center?
      const { data: homework, error: hwError } = await db
        .from('homework_assignments')
        .select('id')
        .eq('id', req.params.id)
        .maybeSingle();
      if (hwError) throw hwError;
      if (!homework) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      // Get all groups assigned to this homework
      const { data: hwGroups, error: hwGroupsError } = await supabaseAdmin
        .from('homework_assignment_groups')
        .select('group_id')
        .eq('assignment_id', req.params.id);
      if (hwGroupsError) throw hwGroupsError;

      const groupIds = (hwGroups ?? []).map((g) => g.group_id as string);
      if (groupIds.length === 0) {
        res.json({ items: [] });
        return;
      }

      // Get all students in these groups
      const { data: groupStudents, error: gsError } = await supabaseAdmin
        .from('group_students')
        .select('student_id, profiles(id, name)')
        .in('group_id', groupIds);
      if (gsError) throw gsError;

      const studentIds = Array.from(new Set((groupStudents ?? []).map((gs) => gs.student_id as string)));
      const studentNameById = new Map(
        (groupStudents ?? []).map((gs) => [gs.student_id as string, gs.profiles?.name ?? 'Student'])
      );

      // Get completion data for this homework
      const { data: hwAssignment, error: hwDetailError } = await supabaseAdmin
        .from('homework_assignments')
        .select('kind')
        .eq('id', req.params.id)
        .single();
      if (hwDetailError) throw hwDetailError;

      // The two result tables do not share a column shape: practice_results has
      // total_questions, mock_exam_results has score/max_score instead. Selecting
      // total_questions against mock_exam_results made PostgREST reject the query,
      // so this endpoint threw for every mock-exam homework.
      const isPractice = hwAssignment.kind === 'topic_practice';
      const completionByStudent = new Map<string, { completedAt: string; score: number; accuracy: number }>();

      if (isPractice) {
        const { data: completions, error: completionsError } = await supabaseAdmin
          .from('practice_results')
          .select('user_id, completed_at, correct_answers, total_questions')
          .eq('homework_assignment_id', req.params.id)
          .in('user_id', studentIds);
        if (completionsError) throw completionsError;

        for (const comp of completions ?? []) {
          const accuracy = comp.total_questions > 0 ? Math.round((comp.correct_answers / comp.total_questions) * 100) : 0;
          completionByStudent.set(comp.user_id, {
            completedAt: comp.completed_at,
            score: comp.correct_answers,
            accuracy,
          });
        }
      } else {
        const { data: completions, error: completionsError } = await supabaseAdmin
          .from('mock_exam_results')
          .select('user_id, completed_at, score, max_score, percentage')
          .eq('homework_assignment_id', req.params.id)
          .in('user_id', studentIds);
        if (completionsError) throw completionsError;

        for (const comp of completions ?? []) {
          const accuracy =
            comp.percentage ?? (comp.max_score > 0 ? Math.round((comp.score / comp.max_score) * 100) : 0);
          completionByStudent.set(comp.user_id, {
            completedAt: comp.completed_at,
            score: comp.score,
            accuracy: Math.round(accuracy),
          });
        }
      }

      const items = studentIds.map((studentId) => {
        const completion = completionByStudent.get(studentId);
        return {
          studentId,
          name: studentNameById.get(studentId) ?? 'Student',
          completed: completion !== undefined,
          completedAt: completion?.completedAt ?? null,
          score: completion?.score ?? null,
          accuracy: completion?.accuracy ?? null,
        };
      });

      res.json({ items });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/my-groups — the caller's OWN group memberships. Powers the
// student-side "Kurslaringiz" view and, more importantly, the nav gate:
// whether those B2B tabs unlock is a question of "am I actually in a
// group?", not "does my profile carry a center_id" (an invited-but-
// unassigned student has the latter and no groups, and used to see unlocked
// tabs with nothing in them). Read via the service-role client filtered by
// the caller's own id — group_students has no student-facing select policy,
// and the filter IS the authorization here.
homeworkRouter.get('/my-groups', requireAuth, async (req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('group_students')
      .select('joined_at, groups!inner(id, name, subject_id, cover_image_url, profiles:teacher_id(name), centers:center_id(name))')
      .eq('student_id', req.user!.id);
    if (error) throw error;

    const rows = (data ?? []) as unknown as {
      joined_at: string;
      groups: {
        id: string;
        name: string;
        subject_id: string;
        cover_image_url: string | null;
        profiles: { name: string } | null;
        centers: { name: string } | null;
      } | null;
    }[];

    const groupIds = rows.map((r) => r.groups?.id).filter((id): id is string => Boolean(id));
    const counts = new Map<string, number>();
    if (groupIds.length > 0) {
      const { data: peers, error: peersError } = await supabaseAdmin
        .from('group_students')
        .select('group_id')
        .in('group_id', groupIds);
      if (peersError) throw peersError;
      for (const p of (peers ?? []) as { group_id: string }[]) {
        counts.set(p.group_id, (counts.get(p.group_id) ?? 0) + 1);
      }
    }

    const items = rows
      .filter((r) => r.groups)
      .map((r) => ({
        id: r.groups!.id,
        name: r.groups!.name,
        subjectId: r.groups!.subject_id,
        coverImageUrl: r.groups!.cover_image_url,
        teacherName: r.groups!.profiles?.name ?? null,
        centerName: r.groups!.centers?.name ?? null,
        studentCount: counts.get(r.groups!.id) ?? 0,
        joinedAt: r.joined_at,
      }));

    res.json({ items });
  } catch (err) {
    next(err);
  }
});

// GET /api/my-groups/:groupId — everything the student-side group detail
// page ("Kurslaringiz" → tap a group) renders, in one round trip: next
// lesson, their own attendance, their own payment status, the teacher's
// announcements, the shared materials, and per-homework "my score vs class
// average", plus the upcoming-deadline strip.
//
// ISOLATION. The first thing this does is prove membership: a row in
// group_students for (this group, THIS caller). A non-member — including a
// teacher poking at a student route, or a student of another center — gets
// 404 and learns nothing. After that gate:
//   * announcements, materials, sessions, own attendance and own payment all
//     go through the RLS-scoped userClient, so 0043's student policies are
//     the enforcement, not this code. Attendance and subscriptions are
//     `student_id = auth.uid()` in the database — a classmate's row is
//     unreachable here even if this handler had a bug in its filters.
//   * the class average is the one genuine aggregate. It needs every group
//     member's homework result, which no student may read individually, so
//     it uses supabaseAdmin — filtered to the member ids of THIS group and
//     to the assignments of THIS group, and reduced to a single averaged
//     number per assignment before it leaves the server. No per-classmate
//     value is ever returned. The membership gate above is what authorizes
//     it; the filter is what bounds it.
homeworkRouter.get('/my-groups/:groupId', requireAuth, async (req, res, next) => {
  try {
    const groupId = req.params.groupId;
    const me = req.user!.id;

    const { data: membership, error: membershipError } = await supabaseAdmin
      .from('group_students')
      .select('student_id')
      .eq('group_id', groupId)
      .eq('student_id', me)
      .maybeSingle();
    if (membershipError) throw membershipError;
    if (!membership) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const db = userClient(req);

    const { data: groupRow, error: groupError } = await supabaseAdmin
      .from('groups')
      .select('id, name, subject_id, cover_image_url, profiles:teacher_id(name), centers:center_id(name)')
      .eq('id', groupId)
      .single();
    if (groupError) throw groupError;

    const { data: memberRows, error: membersError } = await supabaseAdmin
      .from('group_students')
      .select('student_id')
      .eq('group_id', groupId);
    if (membersError) throw membersError;
    const memberIds = (memberRows ?? []).map((r) => r.student_id as string);

    // --- schedule + own attendance -----------------------------------------
    const { data: sessionRows, error: sessionsError } = await db
      .from('group_class_sessions')
      .select('id, scheduled_at, held_at, cancelled_at')
      .eq('group_id', groupId)
      .order('scheduled_at', { ascending: true });
    if (sessionsError) throw sessionsError;
    const sessions = (sessionRows ?? []) as { id: string; scheduled_at: string; held_at: string | null; cancelled_at: string | null }[];

    const nowMs = Date.now();
    const nextSessionRow = sessions.find((s) => !s.cancelled_at && Date.parse(s.scheduled_at) >= nowMs) ?? null;
    const heldSessionIds = sessions.filter((s) => s.held_at && !s.cancelled_at).map((s) => s.id);

    let attendedCount = 0;
    if (heldSessionIds.length > 0) {
      const { data: myAttendance, error: attendanceError } = await db
        .from('group_class_attendance')
        .select('session_id, attended')
        .eq('student_id', me)
        .in('session_id', heldSessionIds);
      if (attendanceError) throw attendanceError;
      attendedCount = (myAttendance ?? []).filter((a) => a.attended).length;
    }

    // --- own payment status -------------------------------------------------
    const { data: subs, error: subsError } = await db
      .from('subscriptions')
      .select('id, status, amount_paid, paid_at, expires_at, notes')
      .eq('group_id', groupId)
      .eq('student_id', me)
      .order('created_at', { ascending: false })
      .limit(1);
    if (subsError) throw subsError;
    const sub = (subs ?? [])[0] ?? null;

    // --- announcements + materials ------------------------------------------
    const { data: announcementRows, error: announcementsError } = await db
      .from('group_announcements')
      .select('id, body, created_at, author_id')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (announcementsError) throw announcementsError;

    const { data: materialRows, error: materialsError } = await db
      .from('group_materials')
      .select('id, title, file_type, created_at, uploaded_by')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (materialsError) throw materialsError;

    // Author names: a student cannot read staff `profiles` rows, so the
    // PostgREST embed above comes back null and every card would say the
    // generic "O'qituvchi". Resolve them with the service-role client,
    // strictly for the author ids that appear on THIS group's own
    // announcements/materials — i.e. the staff whose names this student
    // already sees on the group card. Names only, nothing else.
    const staffIds = Array.from(
      new Set([
        ...(announcementRows ?? []).map((a) => a.author_id as string),
        ...(materialRows ?? []).map((m) => m.uploaded_by as string),
      ])
    );
    const staffNameById = new Map<string, string>();
    if (staffIds.length > 0) {
      const { data: staffRows, error: staffError } = await supabaseAdmin
        .from('profiles')
        .select('id, name')
        .in('id', staffIds);
      if (staffError) throw staffError;
      for (const s of staffRows ?? []) staffNameById.set(s.id as string, s.name as string);
    }

    // --- homework: my score vs class average --------------------------------
    const { data: hwLinks, error: hwLinksError } = await supabaseAdmin
      .from('homework_assignment_groups')
      .select('assignment_id')
      .eq('group_id', groupId);
    if (hwLinksError) throw hwLinksError;
    const assignmentIds = (hwLinks ?? []).map((r) => r.assignment_id as string);

    let homework: Array<{
      id: string;
      title: string;
      kind: string;
      subjectId: string;
      visibleFrom: string;
      visibleUntil: string | null;
      myScorePercent: number | null;
      classAveragePercent: number | null;
      completedCount: number;
      assignedCount: number;
    }> = [];

    if (assignmentIds.length > 0) {
      const { data: assignments, error: assignmentsError } = await supabaseAdmin
        .from('homework_assignments')
        .select('id, title, kind, subject_id, visible_from, visible_until')
        .in('id', assignmentIds)
        .order('visible_until', { ascending: true });
      if (assignmentsError) throw assignmentsError;

      const [{ data: practiceRows, error: practiceError }, { data: mockRows, error: mockError }] = await Promise.all([
        supabaseAdmin
          .from('practice_results')
          .select('homework_assignment_id, user_id, correct_answers, total_questions')
          .in('homework_assignment_id', assignmentIds)
          .in('user_id', memberIds),
        supabaseAdmin
          .from('mock_exam_results')
          .select('homework_assignment_id, user_id, correct_answers, score, max_score, percentage')
          .in('homework_assignment_id', assignmentIds)
          .in('user_id', memberIds),
      ]);
      if (practiceError) throw practiceError;
      if (mockError) throw mockError;

      // assignmentId -> { userId -> percent }. Only aggregates leave here.
      const percentsByAssignment = new Map<string, Map<string, number>>();
      const put = (assignmentId: string, userId: string, percent: number) => {
        if (!percentsByAssignment.has(assignmentId)) percentsByAssignment.set(assignmentId, new Map());
        percentsByAssignment.get(assignmentId)!.set(userId, percent);
      };
      for (const r of practiceRows ?? []) {
        const total = Number(r.total_questions) || 0;
        if (total <= 0) continue;
        put(r.homework_assignment_id as string, r.user_id, Math.round((Number(r.correct_answers) / total) * 100));
      }
      for (const r of mockRows ?? []) {
        const pct =
          r.percentage != null
            ? Math.round(Number(r.percentage))
            : Number(r.max_score) > 0
              ? Math.round((Number(r.score) / Number(r.max_score)) * 100)
              : null;
        if (pct == null) continue;
        put(r.homework_assignment_id as string, r.user_id, pct);
      }

      homework = (assignments ?? []).map((a) => {
        const byUser = percentsByAssignment.get(a.id) ?? new Map<string, number>();
        const values = [...byUser.values()];
        return {
          id: a.id as string,
          title: a.title as string,
          kind: a.kind as string,
          subjectId: a.subject_id as string,
          visibleFrom: a.visible_from as string,
          visibleUntil: a.visible_until as string | null,
          myScorePercent: byUser.has(me) ? byUser.get(me)! : null,
          classAveragePercent: values.length > 0 ? Math.round(values.reduce((s, v) => s + v, 0) / values.length) : null,
          completedCount: values.length,
          assignedCount: memberIds.length,
        };
      });
    }

    const DAY_MS = 24 * 60 * 60 * 1000;
    const upcomingDeadlines = homework
      .filter((h) => h.visibleUntil && h.myScorePercent === null && Date.parse(h.visibleUntil) >= nowMs && Date.parse(h.visibleFrom) <= nowMs)
      .map((h) => ({
        homeworkId: h.id,
        title: h.title,
        dueAt: h.visibleUntil!,
        daysLeft: Math.max(0, Math.ceil((Date.parse(h.visibleUntil!) - nowMs) / DAY_MS)),
      }))
      .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));

    const g = groupRow;
    res.json({
      group: {
        id: g.id,
        name: g.name,
        subjectId: g.subject_id,
        coverImageUrl: g.cover_image_url,
        teacherName: g.profiles?.name ?? null,
        centerName: g.centers?.name ?? null,
        studentCount: memberIds.length,
      },
      nextSession: nextSessionRow ? { id: nextSessionRow.id, scheduledAt: nextSessionRow.scheduled_at } : null,
      attendance: { attendedCount, heldCount: heldSessionIds.length },
      payment: sub
        ? {
            status: sub.status as string,
            amountPaid: sub.amount_paid as number | null,
            paidAt: sub.paid_at as string | null,
            expiresAt: sub.expires_at as string | null,
            notes: sub.notes as string | null,
          }
        : null,
      announcements: (announcementRows ?? []).map((a) => ({
        id: a.id,
        body: a.body,
        createdAt: a.created_at,
        authorName: staffNameById.get(a.author_id) ?? null,
      })),
      materials: (materialRows ?? []).map((m) => ({
        id: m.id,
        title: m.title,
        fileType: m.file_type ?? null,
        createdAt: m.created_at,
        uploadedByName: staffNameById.get(m.uploaded_by) ?? null,
      })),
      homework,
      upcomingDeadlines,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/homework — RLS already scopes this to homework assigned to a
// group the caller belongs to; the visible_from/visible_until window is
// filtered here (product-level "what shows up now", not a security gate).
homeworkRouter.get('/homework', requireAuth, async (req, res, next) => {
  try {
    const db = userClient(req);
    const nowIso = new Date().toISOString();
    const { data, error } = await db
      .from('homework_assignments')
      .select(HOMEWORK_SELECT)
      .lte('visible_from', nowIso)
      .or(`visible_until.is.null,visible_until.gte.${nowIso}`)
      .order('visible_until', { ascending: true });
    if (error) throw error;

    const rows = (data ?? []) as unknown as HomeworkRow[];
    const assignmentGroupIds = Array.from(new Set(rows.flatMap((row) => (row.homework_assignment_groups ?? []).map((group) => group.group_id))));
    const myGroupIds = new Set<string>();
    if (assignmentGroupIds.length > 0) {
      const { data: memberships, error: membershipError } = await supabaseAdmin
        .from('group_students')
        .select('group_id')
        .eq('student_id', req.user!.id)
        .in('group_id', assignmentGroupIds);
      if (membershipError) throw membershipError;
      for (const membership of memberships ?? []) myGroupIds.add(membership.group_id as string);
    }
    const table = 'practice_results';
    const { data: myPracticeCompletions } = await db.from(table).select('homework_assignment_id').eq('user_id', req.user!.id);
    const { data: myMockCompletions } = await db.from('mock_exam_results').select('homework_assignment_id').eq('user_id', req.user!.id);
    const completedIds = new Set([
      ...(myPracticeCompletions ?? []).map((r) => r.homework_assignment_id).filter(Boolean),
      ...(myMockCompletions ?? []).map((r) => r.homework_assignment_id).filter(Boolean),
    ]);

    res.json({
      items: rows.map((row) => {
        const myGroups = (row.homework_assignment_groups ?? []).filter((group) => myGroupIds.has(group.group_id));
        const durationMinutesOverride = myGroups.find((group) => group.duration_minutes_override != null)?.duration_minutes_override ?? null;
        return {
          ...mapHomeworkRow({ ...row, homework_assignment_groups: myGroups }),
          durationMinutesOverride,
          completedByMe: completedIds.has(row.id),
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});
