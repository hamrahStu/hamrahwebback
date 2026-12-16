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

  /** Numbers for the admin home page. */
  async overview() {
    const count = async (table: string, filter?: (q: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      let q = this.db.from(table).select('*', { count: 'exact', head: true });
      if (filter) q = filter(q);
      const { count: n, error } = await q;
      if (error) throw new Error(`Overview query on ${table} failed: ${error.message}`);
      return n ?? 0;
    };
    const statuses = Object.keys(STATUS_LABELS) as ApplicationStatus[];
    const [programs, universities, students, admins, pendingImports, toReview, ...perStatus] = await Promise.all([
      count('programs'),
      count('universities'),
      count('profiles', (q) => q.eq('role', 'student')),
      count('profiles', (q) => q.eq('role', 'admin')),
      count('import_batches', (q) => q.eq('status', 'pending')),
      count('application_documents', (q) => q.eq('status', 'uploaded')),
      ...statuses.map((st) => count('applications', (q) => q.eq('status', st))),
    ]);
    const applications = Object.fromEntries(statuses.map((st, i) => [st, perStatus[i]]));
    const recent = await this.db
      .from('applications')
      .select('id,status,program_id,academic_term,submitted_at,updated_at')
      .neq('status', 'draft')
      .order('updated_at', { ascending: false })
      .limit(5);
    return {
      programs, universities, students, admins, pending_imports: pendingImports, documents_to_review: toReview,
      applications, recent_applications: recent.data ?? [],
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
    const app = await this.getApplication(id);
    if (app.status === 'draft') throw new NotFoundException('Application not found'); // drafts stay private
    const [program, documents, requests, history, notes, student] = await Promise.all([
      this.db.from('programs').select('*').eq('program_id', app.program_id).maybeSingle(),
      this.db.from('application_documents').select('id,type,file_name,status,review_comment,created_at').eq('application_id', id).order('created_at'),
      this.db.from('document_requests').select('*').eq('application_id', id).order('created_at'),
      this.db.from('application_status_history').select('*').eq('application_id', id).order('created_at'),
      this.db.from('application_notes').select('id,body,created_at,author_id,profiles(full_name)').eq('application_id', id).order('created_at'),
      this.studentDetail(app.student_id as string),
    ]);
    return {
      application: app,
      program: program.data,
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

  async studentDetail(userId: string) {
    const [profile, details, user] = await Promise.all([
      this.db.from('profiles').select('id,role,full_name,phone,created_at').eq('id', userId).maybeSingle(),
      this.db.from('student_details').select('*').eq('user_id', userId).maybeSingle(),
      this.db.auth.admin.getUserById(userId),
    ]);
    if (!profile.data) throw new NotFoundException('Student not found');
    const apps = await this.db
      .from('applications')
      .select('id,program_id,status,academic_term,submitted_at,created_at,programs(title,institution)')
      .eq('student_id', userId).neq('status', 'draft').order('created_at', { ascending: false });
    return {
      profile: profile.data,
      email: user.data.user?.email ?? null,
      details: details.data,
      applications: apps.data ?? [],
    };
  }
}
