import { AiStudio } from './ai-studio/ai-studio';
import { ApiService } from './api.service';
import type { BackendHealth } from './api.service';

import {
  Component,
  NgZone,
  OnDestroy,
  ChangeDetectorRef
} from '@angular/core';

import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  deleteUser,
  User
} from 'firebase/auth';

import {
  updateDoc,
  deleteDoc,
  doc,
  setDoc,
  getDoc,
  getDocs,
  collection,
  onSnapshot,
  addDoc,
  serverTimestamp,
  query,
  where,
  orderBy,
  limit
} from 'firebase/firestore';

import { getApp } from 'firebase/app';

import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL
} from 'firebase/storage';

import { auth, db } from './firebase';


// =====================================================
// INTERFACES
// =====================================================

interface UserAccount {
  uid: string;
  fullName: string;
  email: string;
  role: string;
  contactNumber: string;
  admissionNumber: string;
  groupNo?: string;
}

interface Project {
  id: string;
  name: string;
  description: string;
  startDate: string;
  deadline: string;
  priority: string;
  status: string;
  createdBy: string;
}

interface TaskAttachment {
  name: string;
  url: string;
  type: string;
  size: number;
  path: string;
  uploadedBy: string;
}

interface ProjectTask {
  id: string;
  projectId: string;
  groupName: string;
  title: string;
  description: string;
  assignedToUid: string;
  assignedToName: string;
  priority: string;
  status: 'To Do' | 'In Progress' | 'Done';
  deadline: string;
  createdBy: string;
  attachments: TaskAttachment[];
  createdAt?: any;
  updatedAt?: any;
}
interface TaskProgressReport {
  id: string;
  taskId: string;
  taskTitle: string;
  groupName: string;
  memberUid: string;
  memberName: string;
  workDone: string;
  learned: string;
  status: 'In Progress' | 'Completed' | 'Blocked';
  evidenceLinks: string[];
  reportDate: string;
  createdAt?: any;
  feedback?: string;
feedbackBy?: string;
feedbackAt?: any;
}
interface ChatMessage {
  id: string;
  groupName: string;
  senderUid: string;
  senderName: string;
  senderRole: string;
  text: string;
  type: 'text' | 'file' | 'voice';
  fileName?: string;
  fileUrl?: string;
  fileType?: string;
  createdAt?: Date | null;
}

type FormQuestionType =
  | 'short-answer'
  | 'paragraph'
  | 'multiple-choice'
  | 'checkboxes'
  | 'dropdown'
  | 'date'
  | 'time'
  | 'file-upload';


interface FormQuestion {
  id: string;
  question: string;
  description: string;
  type: FormQuestionType;
  options: string[];
  required: boolean;
}

interface WorkspaceForm {
  id: string;
  title: string;
  description: string;
  url: string;
  questions: FormQuestion[];

  senderUid: string;
  senderName: string;

  recipients: string[];
  recipientCount: number;

  createdAt?: any;
}
interface WorkspaceFormResponse {
  id: string;
  formId: string;
  formTitle: string;
  respondentUid: string;
  respondentName: string;
  answers: { [questionId: string]: any };
  submittedAt?: any;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [FormsModule, CommonModule, AiStudio],
  templateUrl: './app.html',
  styleUrl: './app.scss'
  
})
export class App implements OnDestroy {
  mobileSidebarOpen = false;

  deletingGroup = '';

  private storage = getStorage(getApp());

  constructor(
  private zone: NgZone,
  private cdr: ChangeDetectorRef,
  private apiService: ApiService
) {
  this.loadSettings();
  if (typeof window !== 'undefined' && window.localStorage) {
  this.googleFormUrl =
    window.localStorage.getItem('googleFormUrl') || '';
}

  void this.initializeAuth();

  if (typeof window !== 'undefined') {
    this.checkBackendConnection();
  }
}

  // =====================================================
  // FASTAPI BACKEND CONNECTION
  // =====================================================

  backendStatus: 'Checking' | 'Connected' | 'Offline' = 'Checking';

  backendMessage = 'Checking backend connection...';

  backendDetails: BackendHealth | null = null;

  checkBackendConnection(): void {
    this.backendStatus = 'Checking';
    this.backendMessage = 'Connecting to FastAPI...';

    this.apiService.checkBackend().subscribe({
      next: (response: BackendHealth) => {
        this.zone.run(() => {
          this.backendStatus = 'Connected';

          this.backendMessage =
            response.message ?? 'FastAPI backend is responding.';

          this.backendDetails = response;

          console.log('FastAPI Connected:', response);

          this.cdr.detectChanges();
        });
      },

      error: (error: unknown) => {
        this.zone.run(() => {
          this.backendStatus = 'Offline';
          this.backendMessage = 'Unable to connect to FastAPI.';
          this.backendDetails = null;

          console.error('FastAPI Connection Error:', error);

          this.cdr.detectChanges();
        });
      }
    });
  }


  // =====================================================
  // FIREBASE LISTENERS
  // =====================================================

  private authListener?: () => void;
  private projectListener?: () => void;
  private taskListener?: () => void;
  private userListener?: () => void;
  private chatListener?: () => void;
  private progressReportListener?: () => void;

  private creatingProfile = false;
  private profileLoadingUid = '';


  // =====================================================
  // SCREEN STATES
  // =====================================================

  selectedRole: string | null = null;

  showLogin = false;
  showDashboard = false;

  showCreateProject = false;
  showCreateTask = false;

  // EDIT PROJECT / TASK
showEditProject = false;
showEditTask = false;

editingProjectId = '';
editingTaskId = '';
newTaskProjectId = '';
newTaskAssignedToUid = '';
editingTaskStatus: 'To Do' | 'In Progress' | 'Done' = 'To Do';
editingTaskAttachments: TaskAttachment[] = [];

  authMode: 'register' | 'login' = 'register';

  showPassword = false;

  authError = '';
  authSuccess = '';

  loading = false;
  uploadingTask = false;

  currentUser: UserAccount | null = null;

dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD' = 'DD/MM/YYYY';
  // =====================================================
  // NAVIGATION
  // =====================================================

  activePage = 'Overview';

readonly navigationItems = [
  'Overview',
  'Group-wise Dashboard',
  'Projects',
  'My Groups',
  'All Tasks',
  'Team Directory',
  'Members Allocation',
  'Communication',
  'Reports & Analytics',
  'Activity Log',
  'Task Progress Reports',
  'Forms',
  'AI Studio',
];
  setPage(page: string): void {
    if (!this.navigationItems.includes(page)) {
      return;
    }

    this.activePage = page;
    this.authError = '';
    if (
  this.isMember &&
  [
    'Group-wise Dashboard',
    'Reports & Analytics',
    'Task Progress Reports'
  ].includes(page)
) {
  void this.loadMemberDashboardData();
}

    if (page === 'Communication') {
      if (
        !this.selectedChatGroup &&
        this.availableChatGroups.length
      ) {
        this.selectedChatGroup =
          this.availableChatGroups[0];
      }

      this.loadChatMessages();
    } else {
      this.stopChatListener();
    }

    this.cdr.detectChanges();
  }

  get pageTitle(): string {
    return this.activePage;
  }
get pageDescription(): string {
  const descriptions: Record<string, string> = {
    'Overview': 'Your project workspace at a glance.',
    'Group-wise Dashboard': 'Monitor group members, allocated tasks, task progress and manager feedback.',
    'Projects': 'Manage and monitor your projects.',
    'My Groups': 'View groups created through task assignments.',
    'All Tasks': 'Track tasks and their current progress.',
    'Team Directory': 'View your project team members.',
    'Members Allocation': 'View member assignments, allocated projects, tasks and completion progress.',
    'Communication': 'Chat and share updates with your groups.',
    'Reports & Analytics': 'Explore project progress and performance.',
    'Activity Log': 'Recent task activity.',
    'Settings': 'Customize your workspace preferences.'
  };

  return descriptions[this.activePage] || '';
}


  // =====================================================
  // MAIN DATA
  // =====================================================

  projects: Project[] = [];
  tasks: ProjectTask[] = [];
  teamMembers: UserAccount[] = [];
  // =====================================================
// GROUP-WISE DASHBOARD DATA
// =====================================================

selectedDashboardGroup: number | null = null;

openGroupDashboard(group: number): void {
  this.selectedDashboardGroup = group;
}

getGroupMembers(group: number): UserAccount[] {
  const groupName = `Group ${group}`;

  const assignedUids = new Set(
    this.tasks
      .filter(task => task.groupName === groupName)
      .map(task => task.assignedToUid)
      .filter((uid): uid is string => !!uid)
  );

  return this.teamMembers.filter(
    member =>
      member.role === 'Member' &&
      assignedUids.has(member.uid)
  );
}

get dashboardGroups(): number[] {
  const groupNames = this.isMember
    ? this.myGroups
    : this.groups;

  const groupNumbers = groupNames
    .map(groupName => {
      const match = groupName.match(/^Group\s+(\d+)$/i);
      return match ? Number(match[1]) : null;
    })
    .filter((group): group is number => group !== null);

  if (this.isManager || this.isAdmin) {
    return [
      ...new Set([
        2, 5, 8, 11, 14, 17,
        ...groupNumbers
      ])
    ].sort((a, b) => a - b);
  }

  return [...new Set(groupNumbers)].sort(
    (a, b) => a - b
  );
}
getGroupTasks(group: number): ProjectTask[] {
  return this.tasks.filter(
    task => task.groupName === `Group ${group}`
  );
}
getGroupTaskProgress(group: number): number {
  
  const groupTasks = this.getGroupTasks(group);

  if (groupTasks.length === 0) {
    return 0;
  }

  const completedTasks = groupTasks.filter(
    task => task.status === 'Done'
  ).length;

  return Math.round(
    (completedTasks / groupTasks.length) * 100
  );
}
getGroupCompletedTaskCount(group: number): number {
  return this.getGroupTasks(group).filter(
    task => task.status === 'Done'
  ).length;
}

getGroupFeedbackCount(group: number): number {
  return this.getGroupReports(group).filter(
    report => !!report.feedback
  ).length;
}

getMemberTasks(group: number, uid: string): ProjectTask[] {
  return this.getGroupTasks(group).filter(
    task => task.assignedToUid === uid
  );
}

getMemberTaskReports(taskId: string, memberUid: string): TaskProgressReport[] {
  return this.taskProgressReports.filter(
    report => report.taskId === taskId && report.memberUid === memberUid
  );
}

getGroupReports(group: number): TaskProgressReport[] {
  return this.taskProgressReports.filter(
    report => report.groupName === `Group ${group}`
  );
}

  selectedProjectId = '';

  selectedFiles: File[] = [];

  searchTerm = '';
  selectedStatusFilter = 'All';


  // =====================================================
  // AUTH FORMS
  // =====================================================

  registerForm = {
  fullName: '',
  email: '',
  password: '',
  contactNumber: '',
  admissionNumber: '',
  groupNo: '',
};
  loginForm = {
    email: '',
    password: ''
  };


  // =====================================================
  // PROJECT AND TASK FORMS
  // =====================================================

  newProject = this.getEmptyProject();
  newTask = this.getEmptyTask();

// =====================================================
// WORKSPACE FORMS
// =====================================================


  // =====================================================
  // WORKSPACE FORMS - QUESTION BUILDER
  // =====================================================

  showFormBuilder = false;

  formTitle = 'Untitled Form';
  formDescription = '';
  googleFormUrl = '';

  formQuestions: FormQuestion[] = [];
// INTERNAL FORM RESPONSE SYSTEM

activeFormForResponse: WorkspaceForm | null = null;

formAnswers: { [questionId: string]: any } = {};

submittingFormResponse = false;

submittedFormIds: string[] = [];

responseNotice = '';

  selectedRecipients: string[] = [];

  createdForms: WorkspaceForm[] = [];
  receivedForms: WorkspaceForm[] = [];
  formResponses: WorkspaceFormResponse[] = [];

  formNotice = '';

  private createdFormsListener?: () => void;
  private receivedFormsListener?: () => void;
  private formResponsesListener?: () => void;

  openFormBuilder(): void {
    if (!this.isManager && !this.isAdmin) {
      return;
    }

    this.formTitle = 'Untitled Form';
    this.formDescription = '';
    this.googleFormUrl = '';
    this.formQuestions = [];
    this.selectedRecipients = [];
    this.formNotice = '';

    this.showFormBuilder = true;
  }

  cancelFormBuilder(): void {
    this.showFormBuilder = false;
    this.formNotice = '';
  }

  addFormQuestion(): void {
    this.formQuestions.push({
      id: crypto.randomUUID(),
      question: '',
      description: '',
      type: 'short-answer',
      options: ['Option 1'],
      required: false
    });
  }

  removeFormQuestion(index: number): void {
    this.formQuestions.splice(index, 1);
  }

  duplicateFormQuestion(index: number): void {
    const question = this.formQuestions[index];

    if (!question) {
      return;
    }

    this.formQuestions.splice(index + 1, 0, {
      ...question,
      id: crypto.randomUUID(),
      options: [...question.options]
    });
  }

  onQuestionTypeChange(index: number): void {
    const question = this.formQuestions[index];

    if (!question) {
      return;
    }
    

    if (
      ['multiple-choice', 'checkboxes', 'dropdown']
        .includes(question.type)
    ) {
      if (!question.options.length) {
        question.options = ['Option 1'];
      }
    } else {
      question.options = [];
    }
  }
  addFormOption(question: FormQuestion): void {
  question.options.push('');
}

removeFormOption(question: FormQuestion, index: number): void {
  if (index >= 0 && index < question.options.length) {
    question.options.splice(index, 1);
  }
}

  addQuestionOption(index: number): void {
    const question = this.formQuestions[index];

    if (!question) {
      return;
    }

    question.options.push(
      `Option ${question.options.length + 1}`
    );
  }

  removeQuestionOption(
    questionIndex: number,
    optionIndex: number
  ): void {
    const question = this.formQuestions[questionIndex];

    if (!question) {
      return;
    }

    question.options.splice(optionIndex, 1);
  }

  toggleRecipient(uid: string, event: Event): void {
    const input = event.target as HTMLInputElement;

    if (input.checked) {
      if (!this.selectedRecipients.includes(uid)) {
        this.selectedRecipients.push(uid);
      }
    } else {
      this.selectedRecipients =
        this.selectedRecipients.filter(id => id !== uid);
    }
  }

  async saveAndSendForm(): Promise<void> {
    if (!this.isManager && !this.isAdmin) {
      return;
    }

    if (!this.currentUser) {
      this.formNotice = 'Please log in first.';
      return;
    }

    const title = this.formTitle.trim();
    const description = this.formDescription.trim();

    if (!title) {
      this.formNotice = 'Please enter the form title.';
      return;
    }

    if (this.formQuestions.length === 0) {
      this.formNotice = 'Please add at least one question.';
      return;
    }

    if (
      this.formQuestions.some(
        question => !question.question.trim()
      )
    ) {
      this.formNotice = 'Please enter all question titles.';
      return;
    }

    if (this.selectedRecipients.length === 0) {
      this.formNotice = 'Please select at least one member.';
      return;
    }

    try {
      await addDoc(collection(db, 'workspaceForms'), {
        title,
        description,
        url: '',
        questions: this.formQuestions.map(question => ({
          ...question,
          question: question.question.trim(),
          description: question.description.trim(),
          options: [...question.options]
        })),

        senderUid: this.currentUser.uid,
        senderName: this.currentUser.fullName,

        recipients: [...this.selectedRecipients],
        recipientCount: this.selectedRecipients.length,

        createdAt: serverTimestamp()
      });

      this.formNotice = 'Form saved and sent successfully!';
      this.showFormBuilder = false;

      this.formTitle = 'Untitled Form';
      this.formDescription = '';
      this.googleFormUrl = '';
      this.formQuestions = [];
      this.selectedRecipients = [];

    } catch (error) {
      console.error('Save and send form error:', error);

      this.formNotice =
        'Unable to save and send the form. Check Firestore permissions.';
    }

    this.cdr.detectChanges();
  }
  // DELETE CREATED FORM

async deleteCreatedForm(formId: string): Promise<void> {
  if (!this.isManager && !this.isAdmin) {
    return;
  }

  if (!this.currentUser) {
    return;
  }

  const form = this.createdForms.find(item => item.id === formId);

  if (!form || form.senderUid !== this.currentUser.uid) {
    return;
  }

  try {
    await deleteDoc(doc(db, 'workspaceForms', formId));

    this.formNotice = 'Form deleted successfully!';
    this.cdr.detectChanges();
  } catch (error) {
    console.error('Delete form error:', error);

    this.formNotice = 'Unable to delete form. Check Firestore permissions.';
  }
}

async deleteFormResponse(responseId: string): Promise<void> {
  if (!this.isManager && !this.isAdmin) {
    return;
  }

  if (!this.currentUser) {
    return;
  }

  try {
    await deleteDoc(
      doc(db, 'workspaceFormResponses', responseId)
    );

    this.formNotice = 'Form response deleted successfully!';
    this.cdr.detectChanges();
  } catch (error) {
    console.error('Delete form response error:', error);

    this.formNotice =
      'Unable to delete response. Check Firestore permissions.';
  }
}


  // OPEN INTERNAL FORM FOR MEMBER

  openInternalForm(form: WorkspaceForm): void {
    if (!this.isMember || !this.currentUser) {
      return;
    }

    if (!form.recipients.includes(this.currentUser.uid)) {
      this.responseNotice = 'You are not authorized to fill this form.';
      return;
    }

    if (this.submittedFormIds.includes(form.id)) {
      this.responseNotice = 'You have already submitted this form.';
      return;
    }

    this.activeFormForResponse = form;
    this.formAnswers = {};
    this.responseNotice = '';

    for (const question of form.questions) {
      this.formAnswers[question.id] =
        question.type === 'checkboxes' ? [] : '';
    }
  }

  // CLOSE INTERNAL FORM

  closeInternalForm(): void {
    this.activeFormForResponse = null;
    this.formAnswers = {};
  }

  // HANDLE CHECKBOX ANSWERS

  toggleFormAnswer(
    questionId: string,
    option: string,
    checked: boolean
  ): void {
    const currentAnswers: string[] =
      this.formAnswers[questionId] || [];

    if (checked) {
      if (!currentAnswers.includes(option)) {
        this.formAnswers[questionId] =
          [...currentAnswers, option];
      }
    } else {
      this.formAnswers[questionId] =
        currentAnswers.filter(item => item !== option);
    }
  }

  // SUBMIT FORM RESPONSE

  async submitInternalFormResponse(): Promise<void> {
    const form = this.activeFormForResponse;

    if (!form || !this.currentUser || this.submittingFormResponse) {
      return;
    }

    if (
      !this.isMember ||
      !form.recipients.includes(this.currentUser.uid)
    ) {
      this.responseNotice = 'You are not authorized to submit this form.';
      return;
    }

    if (this.submittedFormIds.includes(form.id)) {
      this.responseNotice = 'You have already submitted this form.';
      return;
    }

    for (const question of form.questions) {
      const answer = this.formAnswers[question.id];

      if (
        question.required &&
        (
          answer === '' ||
          answer === null ||
          answer === undefined ||
          (Array.isArray(answer) && answer.length === 0)
        )
      ) {
        this.responseNotice =
          `Please answer the required question: ${question.question}`;
        return;
      }
    }

    this.submittingFormResponse = true;
    this.responseNotice = '';

    try {
      await addDoc(
        collection(db, 'workspaceFormResponses'),
        {
          formId: form.id,
          formTitle: form.title,
          respondentUid: this.currentUser.uid,
          respondentName: this.currentUser.fullName,
          answers: { ...this.formAnswers },
          submittedAt: serverTimestamp()
        }
      );

      this.submittedFormIds.push(form.id);

      this.responseNotice = 'Response submitted successfully!';

      this.closeInternalForm();

    } catch (error) {
      console.error('Form response submission error:', error);

      this.responseNotice =
        'Unable to submit your response. Please try again.';
    } finally {
      this.submittingFormResponse = false;
      this.cdr.detectChanges();
    }
  }

  openGoogleFormUrl(url: string): void {
    if (!url || !url.startsWith('https://')) {
      alert('Invalid Google Form URL.');
      return;
    }

    window.open(url, '_blank', 'noopener,noreferrer');
  }

  private startFormsListeners(): void {
    this.createdFormsListener?.();
    this.receivedFormsListener?.();
    this.formResponsesListener?.();

    this.createdForms = [];
    this.receivedForms = [];
    this.formResponses = [];

    if (!this.currentUser) {
      return;
    }

    if (this.isManager || this.isAdmin) {
      const createdQuery = query(
        collection(db, 'workspaceForms'),
        where('senderUid', '==', this.currentUser.uid)
      );

      this.createdFormsListener = onSnapshot(
        createdQuery,
        snapshot => {
          this.zone.run(() => {
            this.createdForms = snapshot.docs.map(item => {
              const data = item.data();

              return {
                id: item.id,
                title: data['title'] || '',
                description: data['description'] || '',
                url: data['url'] || '',
                questions: data['questions'] || [],
                senderUid: data['senderUid'] || '',
                senderName: data['senderName'] || '',
                recipients: data['recipients'] || [],
                recipientCount: data['recipientCount'] || 0,
                createdAt: data['createdAt'] || null
              };
            });

            this.cdr.detectChanges();
          });
        },
        error => {
          console.error('Created forms listener error:', error);
        }
      );
    }
    if (this.isManager || this.isAdmin) {
  this.formResponsesListener = onSnapshot(
    collection(db, 'workspaceFormResponses'),
    snapshot => {
      this.zone.run(() => {
        const createdFormIds = this.createdForms.map(form => form.id);

        this.formResponses = snapshot.docs
          .map(item => {
            const data = item.data();

            return {
              id: item.id,
              formId: data['formId'] || '',
              formTitle: data['formTitle'] || '',
              respondentUid: data['respondentUid'] || '',
              respondentName: data['respondentName'] || '',
              answers: data['answers'] || {},
              submittedAt: data['submittedAt'] || null
            };
          })
          .filter(response => createdFormIds.includes(response.formId));

        this.cdr.detectChanges();
      });
    },
    error => {
      console.error('Form responses listener error:', error);
    }
  );
}

    if (this.isMember) {
      const receivedQuery = query(
        collection(db, 'workspaceForms'),
        where(
          'recipients',
          'array-contains',
          this.currentUser.uid
        )
      );

      this.receivedFormsListener = onSnapshot(
        receivedQuery,
        snapshot => {
          this.zone.run(() => {
            this.receivedForms = snapshot.docs.map(item => {
              const data = item.data();

              return {
                id: item.id,
                title: data['title'] || '',
                description: data['description'] || '',
                url: data['url'] || '',
                questions: data['questions'] || [],
                senderUid: data['senderUid'] || '',
                senderName: data['senderName'] || '',
                recipients: data['recipients'] || [],
                recipientCount: data['recipientCount'] || 0,
                createdAt: data['createdAt'] || null
              };
            });

            this.cdr.detectChanges();
          });
        },
        error => {
          console.error('Received forms listener error:', error);
        }
      );
    }
  }

  private stopFormsListeners(): void {
    this.createdFormsListener?.();
    this.receivedFormsListener?.();
    this.formResponsesListener?.();
    this.createdFormsListener = undefined;
    this.receivedFormsListener = undefined;
    this.formResponsesListener = undefined;
  }

  // =====================================================
  // ROLE HELPERS
  // =====================================================

  get isManager(): boolean {
    return this.currentUser?.role === 'Software Manager';
  }

  get isAdmin(): boolean {
    return this.currentUser?.role === 'Admin';
  }

  get isMember(): boolean {
    return this.currentUser?.role === 'Member';
  }

  get selectedProject(): Project | undefined {
    return this.projects.find(
      project => project.id === this.selectedProjectId
    );
  }

  
get selectedProjectTasks(): ProjectTask[] {

  // Manager and Admin see every task in the selected project.
  if (this.isManager || this.isAdmin) {
    return this.tasks.filter(
      task => task.projectId === this.selectedProjectId
    );
  }

  // Members see all tasks in their assigned groups
  // within the selected project.
  if (this.isMember) {
    const memberGroups = this.myGroups;

    return this.tasks.filter(
      task =>
        task.projectId === this.selectedProjectId &&
        memberGroups.includes(task.groupName)
    );
  }

  return [];
}

  // =====================================================
  // GROUP MANAGEMENT
  // =====================================================

  get groups(): string[] {
    return [
      ...new Set(
        this.tasks
          .map(task => task.groupName?.trim())
          .filter((name): name is string => !!name)
      )
    ].sort((a, b) => a.localeCompare(b));
  }

  get groupCount(): number {
    return this.groups.length;
  }

  get myGroups(): string[] {
    if (!this.isMember) {
      return this.groups;
    }

    return [
      ...new Set(
        this.tasks
          .filter(
            task => task.assignedToUid === this.currentUser?.uid
          )
          .map(task => task.groupName)
          .filter(Boolean)
      )
    ].sort((a, b) => a.localeCompare(b));
  }

  getTasksForGroup(groupName: string): ProjectTask[] {
    return this.tasks.filter(
      task => task.groupName === groupName
    );
  }

  getMembersForGroup(groupName: string): string[] {
    return [
      ...new Set(
        this.getTasksForGroup(groupName)
          .map(task => task.assignedToName)
          .filter(Boolean)
      )
    ];
  }

  getGroupCompletedCount(groupName: string): number {
    return this.getTasksForGroup(groupName)
      .filter(task => task.status === 'Done')
      .length;
  }

  getGroupProgress(groupName: string): number {
    const groupTasks = this.getTasksForGroup(groupName);

    if (!groupTasks.length) {
      return 0;
    }

    return Math.round(
      this.getGroupCompletedCount(groupName) /
      groupTasks.length * 100
    );
  }

  getGroupTaskCount(groupName: string): number {
    return this.getTasksForGroup(groupName).length;
  }


  // =====================================================
  // TEAM DIRECTORY
  // =====================================================

  get directoryMembers(): UserAccount[] {
    return this.teamMembers.filter(user =>
      user.role === 'Member' &&
      user.uid !== this.currentUser?.uid
    );
  }

  get filteredTeamMembers(): UserAccount[] {
    const search = this.searchTerm.trim().toLowerCase();

    return this.directoryMembers.filter(user => {
      const assignedTasks = this.tasks.filter(
        task => task.assignedToUid === user.uid
      );

      const groupNames = assignedTasks
        .map(task => task.groupName)
        .join(' ');

      const projectNames = assignedTasks
        .map(task =>
          this.projects.find(
            project => project.id === task.projectId
          )?.name || ''
        )
        .join(' ');

      return (
        !search ||
        user.fullName.toLowerCase().includes(search) ||
        groupNames.toLowerCase().includes(search) ||
        projectNames.toLowerCase().includes(search)
      );
    });
  }

  get registeredMemberCount(): number {
    return this.directoryMembers.length;
  }

  getMemberGroups(uid: string): string {
    const names = [
      ...new Set(
        this.tasks
          .filter(task => task.assignedToUid === uid)
          .map(task => task.groupName)
          .filter(Boolean)
      )
    ];

    return names.join(', ') || 'Not assigned';
  }

  getMemberProjects(uid: string): string {
    const names = [
      ...new Set(
        this.tasks
          .filter(task => task.assignedToUid === uid)
          .map(task =>
            this.projects.find(
              project => project.id === task.projectId
            )?.name || ''
          )
          .filter(Boolean)
      )
    ];

    return names.join(', ') || 'Not assigned';
  }

  getMemberTaskCount(uid: string): number {
    return this.tasks.filter(
      task => task.assignedToUid === uid
    ).length;
  }

  getMemberCompletedCount(uid: string): number {
    return this.tasks.filter(
      task =>
        task.assignedToUid === uid &&
        task.status === 'Done'
    ).length;
  }

  getMemberProgress(uid: string): number {
    const total = this.getMemberTaskCount(uid);

    return total
      ? Math.round(
          this.getMemberCompletedCount(uid) / total * 100
        )
      : 0;
  }
getMemberPerformanceForGroup(groupName: string) {
  const groupTasks = this.getTasksForGroup(groupName);

  const memberUids = [
    ...new Set(
      groupTasks
        .map(task => task.assignedToUid)
        .filter((uid): uid is string => !!uid)
    )
  ];

  return memberUids.map(uid => {
    const memberTasks = groupTasks.filter(
      task => task.assignedToUid === uid
    );

    const completed = memberTasks.filter(
      task => task.status === 'Done'
    ).length;

    return {
      uid,
      name: memberTasks.find(
        task => task.assignedToName
      )?.assignedToName || 'Member',
      total: memberTasks.length,
      completed,
      inProgress: memberTasks.filter(
        task => task.status === 'In Progress'
      ).length,
      todo: memberTasks.filter(
        task => task.status === 'To Do'
      ).length,
      progress: memberTasks.length
  ? Math.round(
      memberTasks.reduce((total, task) => {
        if (task.status === 'Done') return total + 100;
        if (task.status === 'In Progress') return total + 50;
        return total;
      }, 0) / memberTasks.length
    )
  : 0
    };
  });
}
  getMemberAvailability(uid: string): string {
    const memberTasks = this.tasks.filter(
      task => task.assignedToUid === uid
    );

    if (!memberTasks.length) {
      return 'Not Assigned';
    }

    return memberTasks.some(
      task => task.status === 'In Progress'
    )
      ? 'Active'
      : 'Available';
  }

get allocationRows(): {
  taskId: string;
  memberName: string;
  groupNo: string;
  groupName: string;
  projectName: string;
  taskName: string;
  status: ProjectTask['status'];
  progress: number;
  uid: string;
}[] {
  return this.tasks
    .filter(task => !!task.assignedToUid)
    .map(task => {
      const member = this.teamMembers.find(
        user => user.uid === task.assignedToUid
      );

      const progress =
        task.status === 'Done' ? 100 :
        task.status === 'In Progress' ? 50 : 0;

      return {
       taskId: task.id,

uid: task.assignedToUid || '',

memberName:
  task.assignedToName ||
  member?.fullName ||
  'Unknown Member',

        groupNo: this.extractGroupNumber(task.groupName),

        groupName: task.groupName || 'Not assigned',

        projectName:
          this.projects.find(
            project => project.id === task.projectId
          )?.name || 'Not assigned',

        taskName: task.title || 'Untitled Task',

        status: task.status,

        progress
      };
    });
}

extractGroupNumber(groupName: string): string {
  if (!groupName) {
    return '—';
  }

  const match = groupName.match(
    /\b(?:group|grp)\s*[-#:]?\s*(\d+)\b/i
  );

  if (match) {
    return match[1];
  }

  const numberOnly = groupName.match(/^\s*(\d+)\s*$/);

  return numberOnly ? numberOnly[1] : '—';
}
  // =====================================================
  // TASK FILTERING
  // =====================================================

  get filteredTasks(): ProjectTask[] {
    const search = this.searchTerm.trim().toLowerCase();

    return this.tasks.filter(task => {
      const matchesSearch =
        !search ||
        task.title.toLowerCase().includes(search) ||
        task.description.toLowerCase().includes(search) ||
        task.groupName.toLowerCase().includes(search) ||
        task.assignedToName.toLowerCase().includes(search);

      const matchesStatus =
        this.selectedStatusFilter === 'All' ||
        task.status === this.selectedStatusFilter;

      return matchesSearch && matchesStatus;
    });
  }

  clearFilters(): void {
    this.searchTerm = '';
    this.selectedStatusFilter = 'All';
    
  }
// =====================================================
// TASK PROGRESS REPORTS
// =====================================================

progressReportTaskId = '';
progressReportWorkDone = '';
progressReportLearned = '';
progressReportStatus: 'In Progress' | 'Completed' | 'Blocked' = 'In Progress';
progressReportEvidenceLinks = '';
progressReportNotice = '';

taskProgressReports: TaskProgressReport[] = [];
progressReportLoading = false;
// =====================================================
// SUBMIT TASK PROGRESS REPORT
// =====================================================

async submitTaskProgressReport(): Promise<void> {
  if (!this.currentUser) {
    this.progressReportNotice = 'Please log in first.';
    return;
  }
    if (!this.isMember) {
    this.progressReportNotice =
      'Only members can submit progress reports.';
    return;
  }

  const selectedTask = this.tasks.find(
    task => task.id === this.progressReportTaskId
  );

  if (!selectedTask) {
    this.progressReportNotice = 'Please select an assigned task.';
    return;
  }
if (selectedTask.assignedToUid !== this.currentUser.uid) {
  this.progressReportNotice =
    'You can only submit reports for tasks assigned to you.';
  return;
}
  if (
    !this.progressReportWorkDone.trim() ||
    !this.progressReportLearned.trim()
  ) {
    this.progressReportNotice =
      'Please fill in work done and what you learned.';
    return;
  }

  const evidenceLinks = this.progressReportEvidenceLinks
    .split('\n')
    .map(link => link.trim())
    .filter(link => link.length > 0);

  this.progressReportLoading = true;
  this.progressReportNotice = '';

  try {
    await addDoc(collection(db, 'taskProgressReports'), {
      taskId: selectedTask.id,
      taskTitle: selectedTask.title,
      groupName: selectedTask.groupName,

      memberUid: this.currentUser.uid,
      memberName: this.currentUser.fullName,

      workDone: this.progressReportWorkDone.trim(),
      learned: this.progressReportLearned.trim(),
      status: this.progressReportStatus,

      evidenceLinks,
      reportDate: this.getTodayString(),

      createdAt: serverTimestamp()
    });

    this.progressReportNotice =
      'Progress report submitted successfully!';

    this.progressReportTaskId = '';
    this.progressReportWorkDone = '';
    this.progressReportLearned = '';
    this.progressReportStatus = 'In Progress';
    this.progressReportEvidenceLinks = '';

await this.loadMemberDashboardData();
  } catch (error) {
    console.error('Progress report submission error:', error);

    this.progressReportNotice =
      'Unable to submit report. Check Firestore permissions.';
  }

    this.progressReportLoading = false;
  this.cdr.detectChanges();
}

// =====================================================
// LISTEN TO TASK PROGRESS REPORTS
// =====================================================

private startProgressReportListener(): void {
  this.progressReportListener?.();
  this.taskProgressReports = [];

  if (!this.currentUser) {
    return;
  }

  const reportsQuery = this.isManager || this.isAdmin
    ? query(
        collection(db, 'taskProgressReports'),
        orderBy('createdAt', 'desc')
      )
    : query(
        collection(db, 'taskProgressReports'),
        where('memberUid', '==', this.currentUser.uid)
      );

  this.progressReportListener = onSnapshot(
    reportsQuery,
    snapshot => {
      this.zone.run(() => {
        this.taskProgressReports = snapshot.docs.map(item => {
          const data = item.data();

          return {
            id: item.id,
            taskId: data['taskId'] || '',
            taskTitle: data['taskTitle'] || '',
            groupName: data['groupName'] || '',
            memberUid: data['memberUid'] || '',
            memberName: data['memberName'] || '',
            workDone: data['workDone'] || '',
            learned: data['learned'] || '',
            status: data['status'] || 'In Progress',
            evidenceLinks: data['evidenceLinks'] || [],
            reportDate: data['reportDate'] || '',
            createdAt: data['createdAt'] || null,
            feedback: data['feedback'] || '',
            feedbackBy: data['feedbackBy'] || '',
            feedbackAt: data['feedbackAt'] || null
          } as TaskProgressReport;
        });

        // Sort Member reports by newest first.
        if (!this.isManager && !this.isAdmin) {
          this.taskProgressReports.sort((a, b) => {
            const dateA = a.createdAt?.toDate
              ? a.createdAt.toDate().getTime()
              : 0;

            const dateB = b.createdAt?.toDate
              ? b.createdAt.toDate().getTime()
              : 0;

            return dateB - dateA;
          });
        }

        this.cdr.detectChanges();
      });
    },
    error => {
      console.error('Progress reports listener error:', error);

      this.zone.run(() => {
        this.progressReportNotice =
          'Unable to load reports. Please contact the manager.';

        this.cdr.detectChanges();
      });
    }
  );
}
// =====================================================
// SEND FEEDBACK TO MEMBER
// =====================================================

async sendProgressReportFeedback(
  report: TaskProgressReport
): Promise<void> {
  const feedback = window.prompt(
    `Write feedback for ${report.memberName}:`
  );

  if (feedback === null || feedback.trim() === '') {
    return;
  }

  try {
    await updateDoc(
      doc(db, 'taskProgressReports', report.id),
      {
        feedback: feedback.trim(),
        feedbackBy: this.currentUser?.fullName || 'Manager/Admin',
        feedbackAt: serverTimestamp()
      }
    );

    alert('Feedback sent successfully!');
  } catch (error) {
    console.error('Error sending feedback:', error);
    alert('Failed to send feedback.');
  }
}
// =====================================================
// DELETE PROGRESS REPORT AND FEEDBACK
// =====================================================

async deleteProgressReport(
  report: TaskProgressReport
): Promise<void> {
  if (!this.isManager && !this.isAdmin) {
    return;
  }

  const confirmed = window.confirm(
    `Are you sure you want to delete the progress report of "${report.memberName}" along with its feedback?`
  );

  if (!confirmed) {
    return;
  }

  try {
    await deleteDoc(
      doc(db, 'taskProgressReports', report.id)
    );

    this.taskProgressReports =
      this.taskProgressReports.filter(
        item => item.id !== report.id
      );

    this.cdr.detectChanges();

    alert('Progress report and feedback deleted successfully!');
  } catch (error) {
    console.error('Error deleting progress report:', error);

    alert(
      'Failed to delete report. Check Firestore permissions and console.'
    );
  }
}
// =====================================================
// LIVE TASK STATISTICS
// ========================================================================================================

  get totalTasks(): number {
    return this.tasks.length;
  }

  get completedTasks(): number {
    return this.tasks.filter(
      task => task.status === 'Done'
    ).length;
  }

  get inProgressTasks(): number {
    return this.tasks.filter(
      task => task.status === 'In Progress'
    ).length;
  }

  get todoTasks(): number {
    return this.tasks.filter(
      task => task.status === 'To Do'
    ).length;
  }

  get overdueTasks(): number {
    const today = this.getTodayString();

    return this.tasks.filter(task =>
      task.deadline &&
      task.deadline < today &&
      task.status !== 'Done'
    ).length;
  }

  get completionPercentage(): number {
    return this.totalTasks
      ? Math.round(
          this.completedTasks / this.totalTasks * 100
        )
      : 0;
  }

  get totalProjects(): number {
    return this.projects.length;
  }

  get projectReport(): {
    name: string;
    total: number;
    completed: number;
    progress: number;
  }[] {
    return this.projects.map(project => {
      const projectTasks = this.tasks.filter(
        task => task.projectId === project.id
      );

      const completed = projectTasks.filter(
        task => task.status === 'Done'
      ).length;

      return {
        name: project.name,
        total: projectTasks.length,
        completed,
        progress: projectTasks.length
          ? Math.round(
              completed / projectTasks.length * 100
            )
          : 0
      };
    });
  }

  getPriorityCount(priority: string): number {
    return this.tasks.filter(
      task => task.priority === priority
    ).length;
  }

  get recentActivity(): ProjectTask[] {
    return [...this.tasks]
      .sort((a, b) => {
        const getTime = (value: any): number => {
          if (!value) {
            return 0;
          }

          if (typeof value.toMillis === 'function') {
            return value.toMillis();
          }

          const parsed = new Date(value).getTime();

          return Number.isNaN(parsed) ? 0 : parsed;
        };

        const dateA =
          getTime(a.updatedAt) || getTime(a.createdAt);

        const dateB =
          getTime(b.updatedAt) || getTime(b.createdAt);

        return dateB - dateA;
      })
      .slice(0, 10);
  }

  get todayTasks(): ProjectTask[] {
    const today = this.getTodayString();

    return this.tasks.filter(
      task => task.deadline === today
    );
  }

  get upcomingTasks(): ProjectTask[] {
    const today = this.getTodayString();

    return this.tasks
      .filter(task =>
        task.deadline &&
        task.deadline >= today &&
        task.status !== 'Done'
      )
      .sort((a, b) =>
        a.deadline.localeCompare(b.deadline)
      )
      .slice(0, 5);
  }


  // =====================================================
  // ANALYTICS CHART VALUES
  // =====================================================

  get taskDonutStyle(): string {
    if (!this.totalTasks) {
      return 'conic-gradient(#334155 0% 100%)';
    }

    const done =
      this.completedTasks / this.totalTasks * 100;

    const progress =
      this.inProgressTasks / this.totalTasks * 100;

    const todo =
      this.todoTasks / this.totalTasks * 100;

    return `conic-gradient(
      #22c55e 0% ${done}%,
      #facc15 ${done}% ${done + progress}%,
      #ef4444 ${done + progress}% ${done + progress + todo}%
    )`;
  }

  get priorityTotal(): number {
    return this.totalTasks || 1;
  }

  get highPriorityPercent(): number {
    return this.getPriorityCount('High') /
      this.priorityTotal * 100;
  }

  get mediumPriorityPercent(): number {
    return this.getPriorityCount('Medium') /
      this.priorityTotal * 100;
  }

  get lowPriorityPercent(): number {
    return this.getPriorityCount('Low') /
      this.priorityTotal * 100;
  }


  
  
  // =====================================================
  // COMMUNICATION CENTER
  // =====================================================

  selectedChatGroup = '';

  chatMessages: ChatMessage[] = [];

  chatText = '';

  chatLoading = false;
  chatError = '';

  chatSelectedFile: File | null = null;

  voiceRecorder?: MediaRecorder;

  voiceChunks: BlobPart[] = [];

  voiceBlob: Blob | null = null;

  isRecordingVoice = false;

  voicePreviewUrl = '';

  get availableChatGroups(): string[] {
    return this.myGroups;
  }

  selectChatGroup(groupName: string): void {
    if (
      !this.availableChatGroups.includes(groupName)
    ) {
      return;
    }

    this.selectedChatGroup = groupName;
    this.chatError = '';

    if (this.activePage === 'Communication') {
      this.loadChatMessages();
    }
  }

  private safeStorageName(value: string): string {
    return value
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 80) || 'group';
  }

  private stopChatListener(): void {
    this.chatListener?.();
    this.chatListener = undefined;

    this.chatMessages = [];
    this.chatLoading = false;
  }

  private loadChatMessages(): void {
    this.stopChatListener();

    if (
      !this.currentUser ||
      !this.selectedChatGroup ||
      this.activePage !== 'Communication'
    ) {
      return;
    }

    if (
      !this.availableChatGroups.includes(
        this.selectedChatGroup
      )
    ) {
      this.selectedChatGroup = '';
      return;
    }

    this.chatLoading = true;
    this.chatError = '';

    const messagesRef = collection(db, 'messages');

    const messagesQuery = query(
      messagesRef,
      where('groupName', '==', this.selectedChatGroup),
      orderBy('createdAt', 'asc'),
      limit(150)
    );

    this.chatListener = onSnapshot(
      messagesQuery,
      snapshot => {
        this.zone.run(() => {
          this.chatMessages = snapshot.docs.map(item => {
            const data = item.data();

            return {
              id: item.id,
              groupName: data['groupName'] || '',
              senderUid: data['senderUid'] || '',
              senderName: data['senderName'] || '',
              senderRole: data['senderRole'] || '',
              text: data['text'] || '',
              type: data['type'] || 'text',
              fileName: data['fileName'] || '',
              fileUrl: data['fileUrl'] || '',
              fileType: data['fileType'] || '',
              createdAt:
                data['createdAt']?.toDate?.() || null
            } as ChatMessage;
          });

          this.chatLoading = false;
          this.cdr.detectChanges();
        });
      },
      error => {
        console.error('Chat listener error:', error);

        this.zone.run(() => {
          this.chatError =
            'Unable to load messages. Check Firestore permissions and indexes.';

          this.chatLoading = false;
          this.cdr.detectChanges();
        });
      }
    );
  }

  async sendChatMessage(): Promise<void> {
    if (
      !this.currentUser ||
      !this.selectedChatGroup
    ) {
      return;
    }

    if (
      !this.availableChatGroups.includes(
        this.selectedChatGroup
      )
    ) {
      this.chatError =
        'You do not have access to this group.';
      return;
    }

    const message = this.chatText.trim();

    if (!message) {
      return;
    }

    try {
      await addDoc(collection(db, 'messages'), {
        groupName: this.selectedChatGroup,
        senderUid: this.currentUser.uid,
        senderName: this.currentUser.fullName,
        senderRole: this.currentUser.role,
        text: message,
        type: 'text',
        createdAt: serverTimestamp()
      });

      this.chatText = '';
      this.chatError = '';
    } catch (error) {
      console.error('Send message error:', error);
      this.chatError = 'Message could not be sent.';
    }
  }

  onChatFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;

    const file = input.files?.[0] || null;

    if (!file) {
      this.chatSelectedFile = null;
      return;
    }

    if (file.size > 100 * 1024 * 1024) {
      this.chatError =
        'File must be smaller than 100 MB.';

      this.chatSelectedFile = null;
      input.value = '';
      return;
    }

    this.chatSelectedFile = file;
    this.chatError = '';
  }

  async sendChatFile(): Promise<void> {
    if (
      !this.currentUser ||
      !this.selectedChatGroup ||
      !this.chatSelectedFile
    ) {
      return;
    }

    if (
      !this.availableChatGroups.includes(
        this.selectedChatGroup
      )
    ) {
      this.chatError =
        'You do not have access to this group.';
      return;
    }

    const file = this.chatSelectedFile;

    if (file.size > 100 * 1024 * 1024) {
      this.chatError =
        'File must be smaller than 100 MB.';
      return;
    }

    try {
      const safeGroup = this.safeStorageName(
        this.selectedChatGroup
      );

      const safeName = file.name.replace(
        /[^a-zA-Z0-9._-]/g,
        '_'
      );

      const path =
        `chat-files/${safeGroup}/${Date.now()}_${safeName}`;

      const storageRef = ref(this.storage, path);

      await uploadBytes(storageRef, file, {
        contentType:
          file.type || 'application/octet-stream'
      });

      const url = await getDownloadURL(storageRef);

      await addDoc(collection(db, 'messages'), {
        groupName: this.selectedChatGroup,
        senderUid: this.currentUser.uid,
        senderName: this.currentUser.fullName,
        senderRole: this.currentUser.role,
        text: '',
        type: 'file',
        fileName: file.name,
        fileUrl: url,
        fileType: file.type,
        createdAt: serverTimestamp()
      });

      this.chatSelectedFile = null;
      this.chatError = '';
    } catch (error) {
      console.error('Chat file upload error:', error);
      this.chatError = 'Unable to share this file.';
    }
  }

  async startVoiceRecording(): Promise<void> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      this.chatError =
        'Voice recording is not supported by this browser.';
      return;
    }

    if (!this.currentUser || !this.selectedChatGroup) {
      this.chatError = 'Select a group first.';
      return;
    }

    if (
      !this.availableChatGroups.includes(
        this.selectedChatGroup
      )
    ) {
      this.chatError =
        'You do not have access to this group.';
      return;
    }

    try {
      const stream =
        await navigator.mediaDevices.getUserMedia({
          audio: true
        });

      this.voiceChunks = [];
      this.voiceBlob = null;
      this.clearVoicePreview();

      const mimeType =
        MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      this.voiceRecorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      this.voiceRecorder.ondataavailable = event => {
        if (event.data.size > 0) {
          this.voiceChunks.push(event.data);
        }
      };

      this.voiceRecorder.onstop = () => {
        const recordingType =
          this.voiceRecorder?.mimeType || 'audio/webm';

        this.voiceBlob = new Blob(
          this.voiceChunks,
          { type: recordingType }
        );

        this.voicePreviewUrl =
          URL.createObjectURL(this.voiceBlob);

        stream.getTracks().forEach(
          track => track.stop()
        );

        this.zone.run(() => {
          this.isRecordingVoice = false;
          this.cdr.detectChanges();
        });
      };

      this.voiceRecorder.start();

      this.isRecordingVoice = true;
      this.chatError = '';
    } catch (error) {
      console.error('Microphone error:', error);

      this.chatError =
        'Microphone permission was denied or is unavailable.';
    }
  }

  stopVoiceRecording(): void {
    if (
      this.voiceRecorder &&
      this.voiceRecorder.state !== 'inactive'
    ) {
      this.voiceRecorder.stop();
    }

    this.isRecordingVoice = false;
  }

  async sendVoiceMessage(): Promise<void> {
    if (
      !this.currentUser ||
      !this.selectedChatGroup ||
      !this.voiceBlob
    ) {
      return;
    }

    if (
      !this.availableChatGroups.includes(
        this.selectedChatGroup
      )
    ) {
      this.chatError =
        'You do not have access to this group.';
      return;
    }

    try {
      const safeGroup = this.safeStorageName(
        this.selectedChatGroup
      );

      const extension =
        this.voiceBlob.type.includes('ogg')
          ? 'ogg'
          : 'webm';

      const path =
        `chat-voice/${safeGroup}/${Date.now()}_voice.${extension}`;

      const storageRef = ref(this.storage, path);

      await uploadBytes(storageRef, this.voiceBlob, {
        contentType:
          this.voiceBlob.type || 'audio/webm'
      });

      const url = await getDownloadURL(storageRef);

      await addDoc(collection(db, 'messages'), {
        groupName: this.selectedChatGroup,
        senderUid: this.currentUser.uid,
        senderName: this.currentUser.fullName,
        senderRole: this.currentUser.role,
        text: 'Voice message',
        type: 'voice',
        fileName: 'Voice message',
        fileUrl: url,
        fileType: this.voiceBlob.type,
        createdAt: serverTimestamp()
      });

      this.clearVoicePreview();
      this.chatError = '';
    } catch (error) {
      console.error('Voice upload error:', error);
      this.chatError = 'Unable to send voice message.';
    }
  }

  clearVoicePreview(): void {
    if (this.voicePreviewUrl) {
      URL.revokeObjectURL(this.voicePreviewUrl);
    }

    this.voicePreviewUrl = '';
    this.voiceBlob = null;
    this.voiceChunks = [];
  }

  isOwnMessage(message: ChatMessage): boolean {
    return message.senderUid === this.currentUser?.uid;
  }


  // =====================================================
  // FIREBASE AUTH INITIALIZATION
  // =====================================================

  private async initializeAuth(): Promise<void> {
    try {
      await setPersistence(
        auth,
        browserLocalPersistence
      );

      this.authListener = onAuthStateChanged(
        auth,
        user => {
          if (user && !this.creatingProfile) {
            if (this.profileLoadingUid !== user.uid) {
              void this.loadUserProfile(user);
            }
          } else if (!user) {
            this.profileLoadingUid = '';

            this.stopDataListeners();
            this.stopChatListener();

            this.zone.run(() => {
              this.currentUser = null;

              this.projects = [];
              this.tasks = [];
              this.teamMembers = [];

              this.selectedProjectId = '';
              this.selectedChatGroup = '';

              this.showDashboard = false;
              this.loading = false;

              this.activePage = 'Overview';

              this.cdr.detectChanges();
            });
          }
        }
      );
    } catch (error) {
      console.error(
        'Firebase initialization error:',
        error
      );
    }
  }


  // =====================================================
  // LOAD USER PROFILE
  // =====================================================

  private async loadUserProfile(user: User): Promise<void> {
    if (this.profileLoadingUid === user.uid) {
      return;
    }

    this.profileLoadingUid = user.uid;

    try {
      const snapshot = await getDoc(
        doc(db, 'users', user.uid)
      );

      if (!snapshot.exists()) {
        this.profileLoadingUid = '';
        await signOut(auth);
        return;
      }

      const data = snapshot.data();

      const account: UserAccount = {
  uid: user.uid,
  fullName: data['fullName'] || '',
  email: data['email'] || user.email || '',
  role: data['role'] || 'Member',
  contactNumber: data['contactNumber'] || '',
  admissionNumber: data['admissionNumber'] || '',
  groupNo: String(data['groupNo'] || '')
};
      this.zone.run(() => {
        this.currentUser = account;

        this.selectedRole = account.role;

        this.showLogin = false;
        this.showDashboard = true;

        this.loading = false;
        this.activePage = 'Overview';

        this.startDataListeners();

        this.cdr.detectChanges();
      });
    } catch (error) {
      console.error('Profile loading error:', error);

      this.profileLoadingUid = '';

      this.zone.run(() => {
        this.authError =
          'Unable to load your profile.';

        this.loading = false;

        this.cdr.detectChanges();
        
      });
    }
  }


  // =====================================================
  // LOAD PROJECTS FROM FASTAPI
  // =====================================================

  private async loadProjectsFromApi(): Promise<void> {
    if (!this.currentUser) {
      return;
    }

    try {
      const response = await this.apiService.get<{
        status: string;
        projects: Project[];
      }>('/api/projects/');

      this.zone.run(() => {
        this.projects = response.projects || [];

        if (
          !this.selectedProjectId ||
          !this.projects.some(
            project => project.id === this.selectedProjectId
          )
        ) {
          this.selectedProjectId =
            this.projects[0]?.id || '';
        }

        this.cdr.detectChanges();
      });
    } catch (error) {
      console.error(
        'FastAPI project loading error:',
        error
      );

      this.zone.run(() => {
        this.authError =
          'Unable to load projects from the backend.';

        this.cdr.detectChanges();
      });
    }
  }


  // =====================================================
  // LOAD TASKS FROM FASTAPI
  // =====================================================

  private async loadTasksFromApi(): Promise<void> {
    if (!this.currentUser) {
      return;
    }

    try {
      const response = await this.apiService.get<{
        status: string;
        tasks: ProjectTask[];
      }>('/api/tasks/');

      this.zone.run(() => {
        this.tasks = (response.tasks || []).map(task => ({
          ...task,
          attachments: task.attachments || [],
          createdAt: task.createdAt
            ? new Date(task.createdAt)
            : null,
          updatedAt: task.updatedAt
            ? new Date(task.updatedAt)
            : null
        }));

        if (
          this.selectedChatGroup &&
          !this.availableChatGroups.includes(
            this.selectedChatGroup
          )
        ) {
          this.selectedChatGroup = '';
          this.stopChatListener();
        }

        if (
          this.activePage === 'Communication' &&
          !this.selectedChatGroup &&
          this.availableChatGroups.length
        ) {
          this.selectedChatGroup =
            this.availableChatGroups[0];

          this.loadChatMessages();
        }

        this.cdr.detectChanges();
      });
    } catch (error) {
      console.error(
        'FastAPI task loading error:',
        error
      );

      this.zone.run(() => {
        this.authError =
          'Unable to load tasks from the backend.';

        this.cdr.detectChanges();
      });
    }
  }

private async loadMemberDashboardData(): Promise<void> {
  if (!this.currentUser || !this.isMember) {
    return;
  }

  try {
    const response = await this.apiService.get<{
      status: string;
      groups: number[];
      members: UserAccount[];
      reports: TaskProgressReport[];
    }>('/api/groups/dashboard');

    this.zone.run(() => {
      this.teamMembers = response.members || [];

      this.taskProgressReports = (
        response.reports || []
      ).map(report => ({
        ...report,
        evidenceLinks: report.evidenceLinks || [],
        feedback: report.feedback || '',
        feedbackBy: report.feedbackBy || '',
        createdAt: report.createdAt || null,
        feedbackAt: report.feedbackAt || null
      }));

      // Keep the selected group valid for this member.
      if (
        this.selectedDashboardGroup !== null &&
        !this.dashboardGroups.includes(
          this.selectedDashboardGroup
        )
      ) {
        this.selectedDashboardGroup = null;
      }

      this.cdr.detectChanges();
    });

  } catch (error) {
    console.error(
      'Member dashboard loading error:',
      error
    );

    this.zone.run(() => {
      this.progressReportNotice =
        'Unable to load group members and progress reports.';

      this.cdr.detectChanges();
    });
  }
}


  // =====================================================
  // REAL-TIME DATA LISTENERS
  // =====================================================
// =====================================================
// REAL-TIME DATA LISTENERS
// =====================================================

private startDataListeners(): void {
  this.stopDataListeners();

  if (!this.currentUser) {
    return;
  }

  // PROJECTS - FASTAPI
  void this.loadProjectsFromApi();

  // TASKS - FASTAPI
  void this.loadTasksFromApi();

  // TEAM MEMBERS
  if (this.isManager || this.isAdmin) {

    // MANAGER / ADMIN - FIRESTORE
    this.userListener = onSnapshot(
      collection(db, 'users'),
      snapshot => {
        this.zone.run(() => {
          this.teamMembers = snapshot.docs.map(item => {
            const data = item.data();

            return {
              uid: item.id,
              fullName: data['fullName'] || '',
              email: data['email'] || '',
              role: data['role'] || 'Member',
              contactNumber: data['contactNumber'] || '',
              admissionNumber: data['admissionNumber'] || '',
              groupNo: String(data['groupNo'] || '')
            };
          });

          this.cdr.detectChanges();
        });
      },
      error => {
        console.error(
          'Users listener error:',
          error
        );
      }
    );

  } else if (this.isMember) {

    // MEMBER - FASTAPI GROUP DASHBOARD
    void this.loadMemberDashboardData();

  } else {
    this.teamMembers = [];
  }

  this.startFormsListeners();
  this.startProgressReportListener();
}
 private stopDataListeners(): void {
  this.projectListener?.();
  this.taskListener?.();
  this.userListener?.();
  this.progressReportListener?.();

  this.projectListener = undefined;
  this.taskListener = undefined;
  this.userListener = undefined;
  this.progressReportListener = undefined;

  this.taskProgressReports = [];

  this.stopFormsListeners();
}

  // =====================================================
  // ROLE SELECTION
  // =====================================================

selectRole(role: string): void {
  if (
    !['Software Manager', 'Admin', 'Member'].includes(role)
  ) {
    return;
  }

  this.selectedRole = role;

  this.showLogin = false;
  this.showDashboard = false;

  this.authMode = 'register';

  this.resetAuthForms();
}

continueToLogin(): void {
  if (!this.selectedRole) {
    return;
  }

  this.showDashboard = false;
  this.showLogin = true;

  this.authMode = 'register';

  this.resetAuthForms();
}

switchAuthMode(mode: 'register' | 'login'): void {
  this.authMode = mode;

  this.authError = '';
  this.authSuccess = '';

  this.showPassword = false;

  this.resetAuthForms();
}


  // =====================================================
  // REGISTER MEMBER
  // =====================================================

  

async registerAccount(): Promise<void> {
  this.authError = '';
  this.authSuccess = '';

  if (this.loading) {
    return;
  }

  if (
    !this.selectedRole ||
    !['Software Manager', 'Admin', 'Member'].includes(this.selectedRole)
  ) {
    this.authError = 'Please select a valid role.';
    return;
  }

  const name = this.registerForm.fullName.trim();
  const email = this.registerForm.email.trim().toLowerCase();
  const password = this.registerForm.password;
  const contact = this.registerForm.contactNumber.trim();
  const admission = this.registerForm.admissionNumber.trim();

  const isAdmin = this.selectedRole === 'Admin';

  // Validate required fields
  if (!name || !email || !password) {
    this.authError = 'Please fill in all required fields.';
    return;
  }

  // Validate contact and admission details
  if (!isAdmin && (!contact || !admission)) {
    this.authError =
      'Please fill in your contact number and admission number.';
    return;
  }

  // Validate email
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    this.authError = 'Please enter a valid email address.';
    return;
  }

  // Validate password
  if (password.length < 8) {
    this.authError =
      'Password must contain at least 8 characters.';
    return;
  }

  // Validate contact number
  if (!isAdmin && !/^[0-9]{10}$/.test(contact)) {
    this.authError =
      'Enter a valid 10-digit contact number.';
    return;
  }

  this.loading = true;
  this.creatingProfile = true;
  this.cdr.detectChanges();

  let createdUser: User | null = null;

  try {
    // STEP 1: Create Firebase account FIRST
    const credential = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

    createdUser = credential.user;

    // STEP 2: Ensure Firebase user is authenticated
    await credential.user.getIdToken(true);

   await this.apiService.post('/api/auth/register', {
  fullName: name,
  contactNumber: isAdmin ? '' : contact,
  admissionNumber: isAdmin ? '' : admission,
  groupNo: this.selectedRole === 'Member'
    ? this.registerForm.groupNo
    : '',
  selectedRole: this.selectedRole
});
    // STEP 4: Load the user's Firestore profile
    this.creatingProfile = false;
    this.profileLoadingUid = '';

    await this.loadUserProfile(credential.user);

    // STEP 5: Reset registration form
    this.resetRegisterForm();

  } catch (error: any) {
   console.error('Registration error status:', error.status);
console.error('Registration error message:', error.error);
console.error('Registration error detail:', error.error?.detail);
alert(error.error?.detail || JSON.stringify(error.error));

    this.creatingProfile = false;
    this.profileLoadingUid = '';

    // Remove Firebase account if registration failed
    if (
      createdUser &&
      auth.currentUser?.uid === createdUser.uid
    ) {
      try {
        await deleteUser(createdUser);
      } catch (cleanupError) {
        console.error(
          'Could not remove incomplete account:',
          cleanupError
        );

        await signOut(auth).catch(() => undefined);
      }
    }

    let message = 'Registration failed. Please try again.';

    if (error.code === 'auth/email-already-in-use') {
      message =
        'This email is already registered. Please log in.';
    } else if (error.code === 'auth/weak-password') {
      message =
        'Please choose a stronger password.';
    } else if (error.error?.detail) {
      message = error.error.detail;
    } else if (error.message) {
      message = error.message;
    }

    this.zone.run(() => {
      this.authError = message;
      this.loading = false;
      this.cdr.detectChanges();
    });
  }
}


  // =====================================================
  // LOGIN
  // =====================================================

  async loginAccount(): Promise<void> {
    this.authError = '';
    this.authSuccess = '';

    if (this.loading) {
      return;
    }

    const email =
      this.loginForm.email.trim().toLowerCase();

    const password =
      this.loginForm.password;

    if (!email || !password || !this.selectedRole) {
      this.authError =
        'Please enter your email and password.';
      return;
    }

    this.loading = true;
    this.cdr.detectChanges();

    try {
      const credential =
        await signInWithEmailAndPassword(
          auth,
          email,
          password
        );

      const snapshot = await getDoc(
        doc(db, 'users', credential.user.uid)
      );

      if (!snapshot.exists()) {
        await signOut(auth);

        throw new Error(
          'User profile not found.'
        );
      }

      if (
        snapshot.data()['role'] !== this.selectedRole
      ) {
        await signOut(auth);

        throw new Error(
          'Please select the correct role for this account.'
        );
      }

      this.profileLoadingUid = '';

      await this.loadUserProfile(credential.user);
    } catch (error: any) {
      this.zone.run(() => {
        this.authError =
          error.code === 'auth/invalid-credential'
            ? 'Incorrect email or password.'
            : error.message || 'Login failed.';

        this.loading = false;

        this.cdr.detectChanges();
      });
    }
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  async logout(): Promise<void> {
    try {
      this.stopDataListeners();
      this.stopChatListener();

      if (
        this.voiceRecorder &&
        this.voiceRecorder.state !== 'inactive'
      ) {
        this.voiceRecorder.stop();
      }

      this.clearVoicePreview();

      await signOut(auth);

      this.zone.run(() => {
        this.currentUser = null;

        this.projects = [];
        this.tasks = [];
        this.teamMembers = [];

        this.selectedProjectId = '';
        this.selectedChatGroup = '';

        this.showDashboard = false;
        this.showLogin = false;

        this.selectedRole = null;

        this.activePage = 'Overview';

        this.resetAuthForms();

        this.cdr.detectChanges();
      });
    } catch (error) {
      console.error('Logout error:', error);
    }
  }

  backToRoles(): void {
    this.showLogin = false;
    this.showDashboard = false;

    this.selectedRole = null;

    this.resetAuthForms();
  }

  resetRegisterForm(): void {
  this.registerForm = {
    fullName: '',
    email: '',
    password: '',
    contactNumber: '',
    admissionNumber: '',
    groupNo: '',
  };
}

  resetAuthForms(): void {
    this.authError = '';
    this.authSuccess = '';

    this.showPassword = false;

    this.resetRegisterForm();

    this.loginForm = {
      email: '',
      password: ''
    };
  }


  // =====================================================
  // PROJECT MANAGEMENT - FASTAPI
  // =====================================================

  openCreateProject(): void {
    if (!this.isManager) {
      return;
    }

    this.newProject = this.getEmptyProject();

    this.authError = '';

    this.showCreateProject = true;
  }

  closeCreateProject(): void {
    this.showCreateProject = false;
  }

  async createProject(): Promise<void> {
    if (!this.isManager || !this.currentUser) {
      return;
    }

    if (!this.newProject.name.trim()) {
      this.authError = 'Enter a project name.';
      return;
    }

    try {
      await this.apiService.post(
        '/api/projects/',
        {
          name: this.newProject.name.trim(),
          description: this.newProject.description.trim(),
          startDate: this.newProject.startDate,
          deadline: this.newProject.deadline,
          priority: this.newProject.priority,
          status: this.newProject.status
        }
      );

      await this.loadProjectsFromApi();

      this.showCreateProject = false;

      this.newProject = this.getEmptyProject();

      this.authError = '';
    } catch (error) {
      console.error(
        'Project creation error:',
        error
      );

      this.authError =
        'Unable to create project through the backend.';
    }

    this.cdr.detectChanges();
  }

  selectProject(projectId: string): void {
    this.selectedProjectId = projectId;
  }

  async deleteProject(projectId: string): Promise<void> {
    if (!this.isManager) {
      return;
    }

    try {
      await this.apiService.delete(
        `/api/projects/${projectId}`
      );

      await this.loadProjectsFromApi();

      if (this.selectedProjectId === projectId) {
        this.selectedProjectId = '';
      }

      this.authError = '';
    } catch (error) {
      console.error(
        'Delete project error:',
        error
      );

      this.authError =
        'Unable to delete project through the backend.';
    }

    this.cdr.detectChanges();
  }
  openEditProject(project: Project): void {
  if (!this.isManager && !this.isAdmin) return;

  this.editingProjectId = project.id;

  this.newProject = {
    name: project.name || '',
    description: project.description || '',
    startDate: project.startDate || '',
    deadline: project.deadline || '',
    priority: project.priority || 'Medium',
    status: project.status || 'Planning'
  };

  this.authError = '';
  this.showEditProject = true;
}

closeEditProject(): void {
  this.showEditProject = false;
  this.editingProjectId = '';
  this.authError = '';
}

async saveProjectChanges(): Promise<void> {
  if (
    (!this.isManager && !this.isAdmin) ||
    !this.currentUser ||
    !this.editingProjectId
  ) return;

  if (!this.newProject.name.trim()) {
    this.authError = 'Enter a project name.';
    return;
  }

  try {
    await this.apiService.put(
      `/api/projects/${this.editingProjectId}`,
      {
        name: this.newProject.name.trim(),
        description: this.newProject.description.trim(),
        startDate: this.newProject.startDate,
        deadline: this.newProject.deadline,
        priority: this.newProject.priority,
        status: this.newProject.status
      }
    );

    await this.loadProjectsFromApi();

    this.closeEditProject();
    this.authError = '';
  } catch (error: any) {
    console.error('Project update error:', error);
    this.authError = error.message || 'Unable to update project.';
  }

  this.cdr.detectChanges();
}
  // =====================================================
// MEMBER MANAGEMENT - DELETE MEMBER
// =====================================================

async deleteMember(row: any): Promise<void> {
  if (!this.isManager && !this.isAdmin) {
    return;
  }

  const confirmed = window.confirm(
    `Are you sure you want to delete member "${row.memberName}" and all their progress reports and feedback? This action cannot be undone.`
  );

  if (!confirmed) {
    return;
  }

  try {
    this.authError = '';

    // 1. Find all progress reports submitted by this member
    const memberReportsQuery = query(
      collection(db, 'taskProgressReports'),
      where('memberUid', '==', row.uid)
    );

    const memberReportsSnapshot = await getDocs(
      memberReportsQuery
    );

    // 2. Delete all reports (feedback is stored inside these documents)
    await Promise.all(
      memberReportsSnapshot.docs.map(report =>
        deleteDoc(
          doc(db, 'taskProgressReports', report.id)
        )
      )
    );

    // 3. Remove deleted reports from the local UI immediately
    this.taskProgressReports =
      this.taskProgressReports.filter(
        report => report.memberUid !== row.uid
      );

    // 4. Delete the member from Firebase Authentication
    await this.apiService.delete(
      `/api/auth/members/${encodeURIComponent(row.uid)}`
    );

    // 5. Refresh tasks once
    await this.loadTasksFromApi();

    this.authError = '';

    alert(
      `Member "${row.memberName}", their progress reports, and feedback have been deleted successfully.`
    );

  } catch (error) {
    console.error('Delete member error:', error);

    this.authError =
      'Deletion failed. Check the console for details.';
  }

  this.cdr.detectChanges();
}
 // =====================================================
  // GROUP MANAGEMENT - DELETE GROUP
  // =====================================================

  async deleteGroup(groupName: string): Promise<void> {
    if (!this.isManager || !groupName || this.deletingGroup) {
      return;
    }

    const groupTasks = this.tasks.filter(
      task =>
        task.groupName.trim().toLowerCase() ===
        groupName.trim().toLowerCase()
    );

    if (groupTasks.length === 0) {
      this.authError = 'No tasks found for this group.';
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to delete "${groupName}" and all ${groupTasks.length} tasks belonging to it? This action cannot be undone.`
    );

    if (!confirmed) {
      return;
    }

    this.deletingGroup = groupName;
    this.authError = '';

    try {
      for (const task of groupTasks) {
        await this.apiService.delete(
          `/api/tasks/${encodeURIComponent(task.id)}`
        );
      }

      if (this.selectedChatGroup === groupName) {
        this.stopChatListener();
        this.selectedChatGroup = '';
      }

      await this.loadTasksFromApi();

    } catch (error) {
      console.error('Error deleting group:', error);

      this.authError =
        'Unable to completely delete this group. Please refresh and check the remaining tasks.';

      try {
        await this.loadTasksFromApi();
      } catch (reloadError) {
        console.error('Error refreshing tasks:', reloadError);
      }

    } finally {
      this.deletingGroup = '';
      this.cdr.detectChanges();
    }
  }
  // =====================================================
  // TASK MANAGEMENT - FASTAPI
  // =====================================================

  openCreateTask(): void {
    if (
      !this.isManager ||
      !this.selectedProjectId
    ) {
      return;
    }

    this.newTask = this.getEmptyTask();

    this.selectedFiles = [];

    this.authError = '';

    this.showCreateTask = true;
  }

  closeCreateTask(): void {
    if (this.uploadingTask) {
      return;
    }

    this.showCreateTask = false;

    this.selectedFiles = [];
  }

  onFilesSelected(event: Event): void {
    const input =
      event.target as HTMLInputElement;

    if (!input.files) {
      return;
    }

    const newFiles = Array.from(input.files);

    const maxSize = 100 * 1024 * 1024;

    for (const file of newFiles) {
      if (file.size > maxSize) {
        this.authError =
          `${file.name} is larger than 100 MB.`;

        input.value = '';
        return;
      }
    }

    this.selectedFiles = [
      ...this.selectedFiles,
      ...newFiles
    ];

    this.authError = '';

    input.value = '';
  }

  removeSelectedFile(index: number): void {
    this.selectedFiles.splice(index, 1);

    this.selectedFiles = [
      ...this.selectedFiles
    ];
  }

  async createTask(): Promise<void> {
    if (
      !this.isManager ||
      !this.currentUser ||
      this.uploadingTask
    ) {
      return;
    }

    this.authError = '';

    if (!this.selectedProjectId) {
      this.authError =
        'Select a project first.';
      return;
    }

    const groupName =
      this.newTask.groupName.trim();

    const title =
      this.newTask.title.trim();

    const memberName =
      this.newTask.assignedToName.trim();

    if (!groupName || !title || !memberName) {
      this.authError =
        'Enter the group name, task title and assigned member.';
      return;
    }

    if (this.selectedFiles.length > 0) {
      this.authError =
        'File attachments are temporarily unavailable. Remove the selected files and create the task without attachments.';
      return;
    }

    this.uploadingTask = true;

    this.cdr.detectChanges();

    try {
      const memberQuery = query(
        collection(db, 'users'),
        where('fullName', '==', memberName)
      );

      const results = await getDocs(memberQuery);

      const matching = results.docs.filter(
        item => item.data()['role'] === 'Member'
      );

      if (matching.length === 0) {
        throw new Error(
          'No registered Member found with that exact name.'
        );
      }

      if (matching.length > 1) {
        throw new Error(
          'More than one Member has this name. Use a unique full name.'
        );
      }

      const member = matching[0];

      await this.apiService.post(
        '/api/tasks/',
        {
          projectId: this.selectedProjectId,
          groupName,
          title,
          description: this.newTask.description.trim(),
          assignedToUid: member.id,
          assignedToName:
            member.data()['fullName'] || memberName,
          priority: this.newTask.priority,
          status: 'To Do',
          deadline: this.newTask.deadline,
          attachments: []
        }
      );

      await this.loadTasksFromApi();

      this.showCreateTask = false;

      this.newTask = this.getEmptyTask();

      this.selectedFiles = [];

      this.authError = '';
    } catch (error: any) {
      console.error(
        'Task creation error:',
        error
      );

      this.authError =
        error.message || 'Unable to create task.';
    } finally {
      this.uploadingTask = false;

      this.cdr.detectChanges();
    }
  }

openEditTask(task: ProjectTask): void {
  if (!this.isManager && !this.isAdmin) return;

  this.editingTaskId = task.id;

  this.newTaskProjectId = task.projectId || '';
  this.newTaskAssignedToUid = task.assignedToUid || '';

  this.newTask = {
    groupName: task.groupName || '',
    title: task.title || '',
    description: task.description || '',
    assignedToName: task.assignedToName || '',
    priority: task.priority || 'Medium',
    deadline: task.deadline || ''
  };

  this.editingTaskStatus = task.status || 'To Do';
  this.editingTaskAttachments = task.attachments || [];

  this.authError = '';
  this.showEditTask = true;
}

editTaskById(taskId: string): void {
  const task = this.tasks.find(item => item.id === taskId);

  if (!task) {
    this.authError = 'Task not found.';
    return;
  }

  this.openEditTask(task);
}

closeEditTask(): void {
  this.showEditTask = false;
  this.editingTaskId = '';
  this.newTaskProjectId = '';
  this.newTaskAssignedToUid = '';
  this.editingTaskAttachments = [];
  this.authError = '';
}

async saveTaskChanges(): Promise<void> {
  if (
    (!this.isManager && !this.isAdmin) ||
    !this.currentUser ||
    !this.editingTaskId
  ) return;

  this.authError = '';

  if (!this.newTaskProjectId) {
    this.authError = 'Select a project.';
    return;
  }

  if (
    !this.newTask.groupName.trim() ||
    !this.newTask.title.trim() ||
    !this.newTaskAssignedToUid
  ) {
    this.authError = 'Enter the group name, task title and assigned member.';
    return;
  }

  const selectedMember = this.teamMembers.find(
    member => member.uid === this.newTaskAssignedToUid
  );

  if (!selectedMember) {
    this.authError = 'Selected member was not found. Please select a valid member.';
    return;
  }

  try {
    await this.apiService.put(
      `/api/tasks/${this.editingTaskId}`,
      {
        projectId: this.newTaskProjectId,
        groupName: this.newTask.groupName.trim(),
        title: this.newTask.title.trim(),
        description: this.newTask.description.trim(),
        assignedToUid: selectedMember.uid,
        assignedToName: selectedMember.fullName,
        priority: this.newTask.priority,
        status: this.editingTaskStatus,
        deadline: this.newTask.deadline,
        attachments: this.editingTaskAttachments
      }
    );

    await this.loadTasksFromApi();

    this.closeEditTask();
    this.authError = '';
  } catch (error: any) {
    console.error('Task update error:', error);
    this.authError = error.message || 'Unable to update task.';
  }

  this.cdr.detectChanges();
}
  // =====================================================
  // TASK STATUS - FASTAPI
  // =====================================================

  tasksForStatus(
    status: 'To Do' | 'In Progress' | 'Done'
  ): ProjectTask[] {
    return this.selectedProjectTasks.filter(
      task => task.status === status
    );
  }

 canUpdateTask(task: ProjectTask): boolean {
  if (this.isManager || this.isAdmin) {
    return true;
  }

  return !!(
    this.isMember &&
    this.currentUser &&
    task.assignedToUid === this.currentUser.uid
  );
}

  async changeTaskStatus(
    task: ProjectTask,
    status: 'To Do' | 'In Progress' | 'Done'
  ): Promise<void> {
    if (!this.canUpdateTask(task)) {
      return;
    }

    try {
      await this.apiService.put(
        `/api/tasks/${task.id}`,
        { status }
      );

      await this.loadTasksFromApi();

      this.authError = '';
    } catch (error) {
      console.error(
        'Task status update error:',
        error
      );

      this.authError =
        'Unable to update task status through the backend.';
    }

    this.cdr.detectChanges();
  }


  // =====================================================
  // DISPLAY HELPERS
  // =====================================================

  getInitials(name: string): string {
    return (name || 'User')
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map(word => word[0].toUpperCase())
      .join('');
  }

  projectProgress(projectId: string): number {
    const projectTasks = this.tasks.filter(
      task => task.projectId === projectId
    );

    if (!projectTasks.length) {
      return 0;
    }

    const done = projectTasks.filter(
      task => task.status === 'Done'
    ).length;

    return Math.round(
      done / projectTasks.length * 100
    );
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) {
      return `${bytes} B`;
    }

    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

 formatDate(dateValue: string): string {
  if (!dateValue) {
    return 'Not set';
  }

  const parts = dateValue.split('-');

  if (parts.length !== 3) {
    return dateValue;
  }

  const [year, month, day] = parts;

  if (this.dateFormat === 'MM/DD/YYYY') {
    return `${month}/${day}/${year}`;
  }

  if (this.dateFormat === 'YYYY-MM-DD') {
    return `${year}-${month}-${day}`;
  }

  return `${day}/${month}/${year}`;
}

  formatMessageTime(
    date: Date | null | undefined
  ): string {
    if (!date) {
      return 'Sending...';
    }

    return date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  isImage(attachment: TaskAttachment): boolean {
    return attachment.type.startsWith('image/');
  }

  isVideo(attachment: TaskAttachment): boolean {
    return attachment.type.startsWith('video/');
  }

  getTodayString(): string {
    const now = new Date();

    const year = now.getFullYear();

    const month = String(
      now.getMonth() + 1
    ).padStart(2, '0');

    const day = String(
      now.getDate()
    ).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }


  // =====================================================
  // EMPTY FORMS
  // =====================================================

  private getEmptyProject() {
    return {
      name: '',
      description: '',
      startDate: '',
      deadline: '',
      priority: 'Medium',
      status: 'Planning'
    };
  }

  private getEmptyTask() {
    return {
      groupName: '',
      title: '',
      description: '',
      assignedToName: '',
      priority: 'Medium',
      deadline: ''
    };
  }
// =====================================================
// SETTINGS
// =====================================================

loadSettings(): void {
  if (typeof localStorage === 'undefined') {
    return;
  }

  const savedDateFormat = localStorage.getItem('dateFormat');

  if (
    savedDateFormat === 'DD/MM/YYYY' ||
    savedDateFormat === 'MM/DD/YYYY' ||
    savedDateFormat === 'YYYY-MM-DD'
  ) {
    this.dateFormat = savedDateFormat;
  }
}

saveDateFormat(format: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD'): void {
  this.dateFormat = format;

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('dateFormat', format);
  }
}

  // =====================================================
  // CLEANUP
  // =====================================================

  ngOnDestroy(): void {
    this.authListener?.();

    this.stopDataListeners();
    this.stopChatListener();

    if (
      this.voiceRecorder &&
      this.voiceRecorder.state !== 'inactive'
    ) {
      this.voiceRecorder.stop();
    }

    this.clearVoicePreview();
  }
}
