import { SwrCache } from '../common/swr-cache.js';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ApplicationsService } from '../applications/applications.service.js';
import { canAdminMove, DOCUMENT_TYPE_LABELS, STATUS_LABELS, type ApplicationStatus } from '../common/application-status.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SupabaseService } from '../supabase/supabase.service.js';
import type {
  ChangeStatusDto, DocumentRequestDto, ListApplicationsQuery, ListStudentsQuery, ReviewDocumentDto,
} from './admin.schemas.js';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

@Injectable()
export class AdminService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly applications: ApplicationsService,
    private readonly notifications: NotificationsService,
  ) {}

  private get db() {
    return this.supabase.admin;
  }

  private async getApplication(id: string): Promise<Row> {
    const { data, error } = await this.db.from('applications').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(`Could not load the application: ${error.message}`);
    if (!data) throw new NotFoundException('Application not found');
    return data;
  }

  // ---------- overview ----------

  /** Numbers for the admin home page (one database call for all counts + one for the latest applications, run together). */
  async overview() {
    const [counts, recent] = await Promise.all([
      this.db.rpc('admin_overview'),
      this.db
        .from('applications')
        .select('id,status,program_id,academic_term,submitted_at,updated_at')
        .neq('status', 'draft')
        .order('updated_at', { ascending: false })
        .limit(5),
    ]);
    if (counts.error) throw new Error(`Overview query failed: ${counts.error.message}`);
    const c = counts.data as Record<string, number | Record<string, number>>;
    const byStatus = c.applications as Record<string, number>;
    const statuses = Object.keys(STATUS_LABELS) as ApplicationStatus[];
    return {
      programs: c.programs, universities: c.universities, students: c.students, admins: c.admins,
      pending_imports: c.pending_imports, documents_to_review: c.documents_to_review,
      applications: Object.fromEntries(statuses.map((st) => [st, byStatus[st] ?? 0])),
      recent_applications: recent.data ?? [],
    };
  }

  // ---------- applications ----------

  async listApplications(q: ListApplicationsQuery) {
    // Drafts are private to the student until submitted.
    let req = this.db
      .from('applications')
      .select('*, programs!inner(title,institution,institution_id,qualification), profiles(full_name,phone)', { count: 'exact' })
      .neq('status', 'draft');
    if (q.status) req = req.eq('status', q.status);
    if (q.program_id !== undefined) req = req.eq('program_id', q.program_id);
    if (q.institution_id !== undefined) req = req.eq('programs.institution_id', q.institution_id);
    const from = (q.page - 1) * q.limit;
    const { data, count, error } = await req
      .order('submitted_at', { ascending: false, nullsFirst: false })
      .range(from, from + q.limit - 1);
    if (error) throw new Error(`Could not list applications: ${error.message}`);
    return { data, page: q.page, limit: q.limit, total: count ?? 0 };
  }

  async applicationDetail(id: string) {
    const [appRes, documents, requests, history, notes] = await Promise.all([
      this.db.from('applications').select('*, program:programs(*)').eq('id', id).maybeSingle(),
      this.db.from('application_documents').select('id,type,file_name,status,review_comment,created_at').eq('application_id', id).order('created_at'),
      this.db.from('document_requests').select('*').eq('application_id', id).order('created_at'),
      this.db.from('application_status_history').select('*').eq('application_id', id).order('created_at'),
      this.db.from('application_notes').select('id,body,created_at,author_id,profiles(full_name)').eq('application_id', id).order('created_at'),
    ]);
    if (appRes.error) throw new Error(`Could not load the application: ${appRes.error.message}`);
    const { program, ...app } = (appRes.data ?? {}) as Row;
    if (!appRes.data || app.status === 'draft') throw new NotFoundException('Application not found'); // drafts stay private
    const student = await this.studentDetail(app.student_id as string);
    return {
      application: app,
      program: program ?? null,
      student,
      documents: documents.data ?? [],
      document_requests: requests.data ?? [],
      history: history.data ?? [],
      notes: notes.data ?? [],
    };
  }

  async changeStatus(adminId: string, id: string, dto: ChangeStatusDto) {
    const app = await this.getApplication(id);
    const from = app.status as ApplicationStatus;
    if (!canAdminMove(from, dto.status)) {
      throw new BadRequestException(`An application that is "${from}" cannot be moved to "${dto.status}"`);
    }
    const updated = await this.applications.changeStatus(id, from, dto.status, adminId, dto.note);
    if (!updated) throw new ConflictException('The application status changed meanwhile, please reload');
    await this.notifications.notify(
      app.student_id as string,
      'وضعیت درخواست شما تغییر کرد',
      `وضعیت جدید: ${STATUS_LABELS[dto.status]}${dto.note ? `. ${dto.note}` : ''}`,
      id,
    );
    return updated;
  }

  async addNote(adminId: string, id: string, body: string) {
    await this.getApplication(id);
    const { data, error } = await this.db
      .from('application_notes').insert({ application_id: id, author_id: adminId, body }).select('*').single();
    if (error) throw new Error(`Could not save the note: ${error.message}`);
    return data;
  }

  /** Ask the student for a document; moves the application to "documents_required". */
  async requestDocument(adminId: string, id: string, dto: DocumentRequestDto) {
    const app = await this.getApplication(id);
    const status = app.status as ApplicationStatus;
    if (!['submitted', 'in_review', 'documents_required'].includes(status)) {
      throw new BadRequestException('Documents can only be requested while the application is being processed');
    }
    const { data, error } = await this.db
      .from('document_requests')
      .insert({ application_id: id, document_type: dto.document_type, message: dto.message ?? null, requested_by: adminId })
      .select('*').single();
    if (error) throw new Error(`Could not save the request: ${error.message}`);
    if (status !== 'documents_required') {
      const moved = await this.applications.changeStatus(id, status, 'documents_required', adminId, `درخواست مدرک: ${DOCUMENT_TYPE_LABELS[dto.document_type] ?? dto.document_type}`);
      if (!moved) throw new ConflictException('The application status changed meanwhile, please reload');
    }
    await this.notifications.notify(
      app.student_id as string, 'مدرک جدیدی از شما خواسته شد',
      `لطفاً این مدرک را بارگذاری کنید: ${DOCUMENT_TYPE_LABELS[dto.document_type] ?? dto.document_type}${dto.message ? `. ${dto.message}` : ''}`, id,
    );
    return data;
  }

  async reviewDocument(adminId: string, id: string, docId: string, dto: ReviewDocumentDto) {
    await this.getApplication(id); // 404 if unknown
    const { data: doc, error } = await this.db
      .from('application_documents')
      .update({ status: dto.status, review_comment: dto.review_comment ?? null })
      .eq('id', docId).eq('application_id', id)
      .select('id,type,file_name,status,review_comment').maybeSingle();
    if (error) throw new Error(`Could not review the document: ${error.message}`);
    if (!doc) throw new NotFoundException('Document not found');

    if (dto.status === 'rejected') {
      // The student must be able to replace it: open a request and reopen uploads.
      await this.requestDocument(adminId, id, {
        document_type: doc.type as DocumentRequestDto['document_type'],
        message: `رد شد: ${dto.review_comment}`,
      }).catch((e: unknown) => {
        if (!(e instanceof BadRequestException)) throw e; // e.g. already approved: just record the review
      });
    }
    return doc;
  }

  downloadDocument(id: string, docId: string, inline = false) {
    return this.applications.signedUrl(id, docId, inline);
  }

  // ---------- students ----------

  async listStudents(q: ListStudentsQuery) {
    let req = this.db
      .from('profiles')
      .select('id,full_name,phone,created_at,student_details(first_name,last_name,nationality)', { count: 'exact' })
      .eq('role', 'student');
    if (q.q) req = req.ilike('full_name', `%${q.q.replace(/[\\%_]/g, '\\$&')}%`);
    const from = (q.page - 1) * q.limit;
    const { data, count, error } = await req.order('created_at', { ascending: false }).range(from, from + q.limit - 1);
    if (error) throw new Error(`Could not list students: ${error.message}`);
    return { data, page: q.page, limit: q.limit, total: count ?? 0 };
  }

  /** E-mail addresses change rarely and the lookup goes through the slow Auth API, so keep them for a few minutes. */
  private readonly emails = new SwrCache<string | null>(5 * 60_000, 500);

  async studentDetail(userId: string) {
    const [profile, details, email, apps] = await Promise.all([
      this.db.from('profiles').select('id,role,full_name,phone,created_at').eq('id', userId).maybeSingle(),
      this.db.from('student_details').select('*').eq('user_id', userId).maybeSingle(),
      this.emails.get(userId, async () => (await this.db.auth.admin.getUserById(userId)).data.user?.email ?? null),
      this.db
        .from('applications')
        .select('id,program_id,status,academic_term,submitted_at,created_at,programs(title,institution)')
        .eq('student_id', userId).neq('status', 'draft').order('created_at', { ascending: false }),
    ]);
    if (!profile.data) throw new NotFoundException('Student not found');
    return { profile: profile.data, email, details: details.data, applications: apps.data ?? [] };
  }
}
