import { isOpenAvailability } from '../common/availability.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import type { Env } from '../config/env.js';
import { studentCanEditDocuments, type ApplicationStatus } from '../common/application-status.js';
import { displayName, sniffFile } from '../common/files.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { StudentsService } from '../students/students.service.js';
import { SupabaseService } from '../supabase/supabase.service.js';
import type { CreateApplicationDto, DocumentType, UpdateApplicationDto } from './applications.schemas.js';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const BUCKET = 'documents';
const MAX_DOCUMENTS = 30;

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService<Env, true>,
    private readonly students: StudentsService,
    private readonly notifications: NotificationsService,
  ) {}

  private get db() {
    return this.supabase.admin;
  }

  private get requiredDocuments(): DocumentType[] {
    return this.config.get('REQUIRED_DOCUMENTS', { infer: true }) as DocumentType[];
  }

  // ---------- helpers ----------

  /** Terms of a program that are open for applications. */
  static openTerms(program: Row): string[] {
    const pricing = Array.isArray(program.pricing) ? (program.pricing as Row[]) : [];
    return pricing
      .filter((p) => isOpenAvailability(p.availability) && typeof p.academicTerm === 'string')
      .map((p) => p.academicTerm as string);
  }

  private async getProgram(programId: number): Promise<Row> {
    const { data, error } = await this.db.from('programs').select('*').eq('program_id', programId).maybeSingle();
    if (error) throw new Error(`Could not load the program: ${error.message}`);
    if (!data) throw new NotFoundException('Program not found');
    return data;
  }

  /** The application, only if it belongs to this student (otherwise 404, never 403). */
  async getOwn(userId: string, id: string): Promise<Row> {
    const { data, error } = await this.db
      .from('applications').select('*').eq('id', id).eq('student_id', userId).maybeSingle();
    if (error) throw new Error(`Could not load the application: ${error.message}`);
    if (!data) throw new NotFoundException('Application not found');
    return data;
  }

  /** Race-safe status change through the database function. Returns null if the status moved meanwhile. */
  async changeStatus(
    id: string, from: ApplicationStatus, to: ApplicationStatus, actorId: string, note?: string | null,
    snapshot?: unknown,
  ): Promise<Row | null> {
    const { data, error } = await this.db.rpc('set_application_status', {
      p_application: id, p_from: from, p_to: to, p_actor: actorId, p_note: note ?? null,
      p_snapshot: snapshot ?? null,
    });
    if (error) throw new Error(`Could not change the status: ${error.message}`);
    return data && (data as Row).id ? (data as Row) : null;
  }

  // ---------- student: applications ----------

  async create(userId: string, dto: CreateApplicationDto) {
    const program = await this.getProgram(dto.program_id);
    const open = ApplicationsService.openTerms(program);
    if (open.length === 0) throw new BadRequestException('This program is not open for applications');
    const term = dto.academic_term ?? open[0]!;
    if (!open.includes(term)) {
      throw new BadRequestException({ message: 'This term is not open for applications', openTerms: open });
    }
    const { data, error } = await this.db
      .from('applications')
      .insert({ student_id: userId, program_id: dto.program_id, academic_term: term })
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') throw new ConflictException('You already have an application for this program');
      throw new Error(`Could not create the application: ${error.message}`);
    }
    return data;
  }

  async listMine(userId: string) {
    const { data, error } = await this.db
      .from('applications')
      .select('*, programs(title,institution,qualification,campus_name,city)')
      .eq('student_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(`Could not list applications: ${error.message}`);
    return data;
  }

  async getMineDetail(userId: string, id: string) {
    const app = await this.getOwn(userId, id);
    const [program, documents, requests, history, readiness] = await Promise.all([
      this.getProgram(app.program_id as number),
      this.db.from('application_documents').select('*').eq('application_id', id).order('created_at'),
      this.db.from('document_requests').select('id,document_type,message,fulfilled_at,created_at').eq('application_id', id).order('created_at'),
      this.db.from('application_status_history').select('from_status,to_status,note,created_at').eq('application_id', id).order('created_at'),
      this.readiness(userId, app),
    ]);
    // storage_path is internal: students download through the signed-URL endpoint.
    const docs = (documents.data ?? []).map(({ storage_path: _p, ...d }: Row) => d);
    return { application: app, program, documents: docs, document_requests: requests.data ?? [], history: history.data ?? [], readiness };
  }

  async update(userId: string, id: string, dto: UpdateApplicationDto) {
    const app = await this.getOwn(userId, id);
    if (app.status !== 'draft') throw new ConflictException('Only a draft application can be edited');
    const patch: Row = {};
    if (dto.current_step !== undefined) patch.current_step = dto.current_step;
    if (dto.academic_term !== undefined) {
      const open = ApplicationsService.openTerms(await this.getProgram(app.program_id as number));
      if (!open.includes(dto.academic_term)) {
        throw new BadRequestException({ message: 'This term is not open for applications', openTerms: open });
      }
      patch.academic_term = dto.academic_term;
    }
    const { data, error } = await this.db
      .from('applications').update(patch).eq('id', id).eq('status', 'draft').select('*').maybeSingle();
    if (error) throw new Error(`Could not update the application: ${error.message}`);
    if (!data) throw new ConflictException('Only a draft application can be edited');
    return data;
  }

  /** What is still missing before the application can be submitted. */
  async readiness(userId: string, app: Row) {
    const [details, docs] = await Promise.all([
      this.students.missingDetails(userId),
      this.db.from('application_documents').select('type,status').eq('application_id', app.id as string),
    ]);
    const have = new Set((docs.data ?? []).filter((d: Row) => d.status !== 'rejected').map((d: Row) => d.type as string));
    const missingDocuments = this.requiredDocuments.filter((t) => !have.has(t));
    return {
      missing_details: details,
      missing_documents: missingDocuments,
      missing_term: app.academic_term ? false : true,
      can_submit: details.length === 0 && missingDocuments.length === 0 && !!app.academic_term,
    };
  }

  async submit(userId: string, id: string) {
    const app = await this.getOwn(userId, id);
    if (app.status !== 'draft') throw new ConflictException('This application was already submitted');
    const program = await this.getProgram(app.program_id as number);
    const term = app.academic_term as string | null;
    if (!term || !ApplicationsService.openTerms(program).includes(term)) {
      throw new BadRequestException('The selected term is no longer open for applications');
    }
    const readiness = await this.readiness(userId, app);
    if (!readiness.can_submit) {
      throw new BadRequestException({ message: 'The application is incomplete', ...readiness });
    }
    const me = await this.students.getMine(userId);
    const snapshot = { student: me, program, academic_term: term, submitted_with: this.requiredDocuments };
    const updated = await this.changeStatus(id, 'draft', 'submitted', userId, null, snapshot);
    if (!updated) throw new ConflictException('This application was already submitted');
    await this.notifications.notify(
      userId, 'درخواست شما دریافت شد', `درخواست شما برای برنامهٔ «${program.title as string}» ارسال شد و به‌زودی بررسی می‌شود.`, id,
    );
    return updated;
  }

  /** After an admin asked for documents: send the application back to review. */
  async resubmit(userId: string, id: string) {
    const app = await this.getOwn(userId, id);
    if (app.status !== 'documents_required') throw new ConflictException('No documents were requested for this application');
    const { data: open } = await this.db
      .from('document_requests').select('document_type').eq('application_id', id).is('fulfilled_at', null);
    if (open?.length) {
      throw new BadRequestException({
        message: 'Some requested documents are still missing',
        missing_documents: open.map((r: Row) => r.document_type),
      });
    }
    const readiness = await this.readiness(userId, app);
    if (readiness.missing_documents.length) {
      throw new BadRequestException({ message: 'The application is incomplete', ...readiness });
    }
    const updated = await this.changeStatus(id, 'documents_required', 'in_review', userId, 'دانشجو مدارک درخواستی را بارگذاری کرد');
    if (!updated) throw new ConflictException('The application status changed, please reload');
    return updated;
  }

  // ---------- documents ----------

  async uploadDocument(userId: string, id: string, type: DocumentType, file: Express.Multer.File) {
    const app = await this.getOwn(userId, id);
    if (!studentCanEditDocuments(app.status as ApplicationStatus)) {
      throw new ConflictException('Documents can no longer be changed for this application');
    }
    const kind = sniffFile(file.buffer);
    if (!kind) throw new BadRequestException('Only PDF, JPG, PNG or WEBP files are accepted');
    const { count } = await this.db
      .from('application_documents').select('id', { count: 'exact', head: true }).eq('application_id', id);
    if ((count ?? 0) >= MAX_DOCUMENTS) throw new BadRequestException('Too many documents on this application');

    const path = `${userId}/${id}/${randomUUID()}.${kind.ext}`; // storage name never comes from the client
    const up = await this.db.storage.from(BUCKET).upload(path, file.buffer, { contentType: kind.mime, upsert: false });
    if (up.error) throw new Error(`Upload failed: ${up.error.message}`);

    const { data, error } = await this.db
      .from('application_documents')
      .insert({ application_id: id, type, file_name: displayName(file.originalname), storage_path: path })
      .select('id,application_id,type,file_name,status,review_comment,created_at')
      .single();
    if (error) {
      await this.db.storage.from(BUCKET).remove([path]);
      throw new Error(`Could not save the document: ${error.message}`);
    }
    // An open request for this document type is now answered.
    await this.db
      .from('document_requests')
      .update({ fulfilled_at: new Date().toISOString() })
      .eq('application_id', id).eq('document_type', type).is('fulfilled_at', null);
    return data;
  }

  async deleteDocument(userId: string, id: string, docId: string) {
    const app = await this.getOwn(userId, id);
    if (!studentCanEditDocuments(app.status as ApplicationStatus)) {
      throw new ConflictException('Documents can no longer be changed for this application');
    }
    const { data: doc } = await this.db
      .from('application_documents').select('id,storage_path,status').eq('id', docId).eq('application_id', id).maybeSingle();
    if (!doc) throw new NotFoundException('Document not found');
    if (doc.status === 'accepted') throw new ConflictException('An accepted document cannot be deleted');
    await this.db.from('application_documents').delete().eq('id', docId);
    await this.db.storage.from(BUCKET).remove([doc.storage_path as string]);
  }

  /** 60-second signed link. Ownership is checked by the caller. */
  async signedUrl(applicationId: string, docId: string, inline = false) {
    const { data: doc } = await this.db
      .from('application_documents')
      .select('storage_path,file_name').eq('id', docId).eq('application_id', applicationId).maybeSingle();
    if (!doc) throw new NotFoundException('Document not found');
    const { data, error } = await this.db.storage
      .from(BUCKET).createSignedUrl(doc.storage_path as string, 60, inline ? undefined : { download: doc.file_name as string });
    if (error?.message.toLowerCase().includes('not found')) {
      // The database row exists but the file is gone from storage (e.g. removed by hand).
      throw new NotFoundException('The file is missing from storage. Ask the student to upload it again.');
    }
    if (error || !data) throw new Error(`Could not create the download link: ${error?.message}`);
    return { url: data.signedUrl, expires_in: 60 };
  }

  async downloadMine(userId: string, id: string, docId: string, inline = false) {
    await this.getOwn(userId, id);
    return this.signedUrl(id, docId, inline);
  }
}
