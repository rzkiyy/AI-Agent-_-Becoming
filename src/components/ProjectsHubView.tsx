import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  PROJECT_CATEGORY_LABELS,
  type CourseAssignment,
  type ProgressLog,
  type ProjectCategory,
  type ProjectItem,
  type ProjectPriority,
  type ProjectStatus,
} from '../types/becoming';
import {
  apiCreateProject,
  apiDeleteProject,
  apiSheetsCreateProject,
  apiSheetsUpdateProject,
  apiUpdateProject,
  formatDateShort,
  SheetsClientError,
} from '../lib/api';

interface ProjectsHubViewProps {
  projects: ProjectItem[];
  progressLogs: ProgressLog[];
  spreadsheetId?: string | null;
  accessToken?: string | null;
  onAuthExpired?: () => void;
  openCreateNonce?: number | null;
  onProjectCreated: (project: ProjectItem) => void;
  onProjectUpdated: (project: ProjectItem) => void;
  onProjectDeleted: (id: string) => void;
}

const CATEGORIES: ProjectCategory[] = ['course', 'individual', 'group', 'reading'];

export function ProjectsHubView({
  projects,
  progressLogs,
  spreadsheetId,
  accessToken,
  onAuthExpired,
  openCreateNonce,
  onProjectCreated,
  onProjectUpdated,
  onProjectDeleted,
}: ProjectsHubViewProps) {
  const isSheetsMode = Boolean(spreadsheetId && accessToken);
  const [activeCategory, setActiveCategory] = useState<ProjectCategory>('course');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectItem | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ProjectCategory>('course');
  const [description, setDescription] = useState('');
  const [goal, setGoal] = useState('');
  const [priority, setPriority] = useState<ProjectPriority>('medium');
  const [status, setStatus] = useState<ProjectStatus>('active');
  const [deadline, setDeadline] = useState('');
  const [estimatedDuration, setEstimatedDuration] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [courseReferences, setCourseReferences] = useState('');
  const [groupMembersRoles, setGroupMembersRoles] = useState('');
  const [authorOrSource, setAuthorOrSource] = useState('');
  const [readingProgress, setReadingProgress] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  // Quick assignment add per course
  const [newAssignmentTitle, setNewAssignmentTitle] = useState('');
  const [newAssignmentDue, setNewAssignmentDue] = useState('');

  const openCreateModal = (cat: ProjectCategory) => {
    setEditing(null);
    setName('');
    setCategory(cat);
    setDescription('');
    setGoal('');
    setPriority('medium');
    setStatus('active');
    setDeadline('');
    setEstimatedDuration('');
    setNextAction('');
    setCourseReferences('');
    setGroupMembersRoles('');
    setAuthorOrSource('');
    setReadingProgress('');
    setFormError(null);
    setModalOpen(true);
  };

  useEffect(() => {
    if (openCreateNonce) {
      openCreateModal(activeCategory);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCreateNonce]);

  const openEditModal = (project: ProjectItem) => {
    setEditing(project);
    setName(project.name);
    setCategory(project.category);
    setDescription(project.description);
    setGoal(project.goal);
    setPriority(project.priority);
    setStatus(project.status);
    setDeadline(project.deadline);
    setEstimatedDuration(project.estimatedDuration);
    setNextAction(project.nextAction);
    setCourseReferences(project.courseReferences);
    setGroupMembersRoles(project.groupMembersRoles);
    setAuthorOrSource(project.authorOrSource);
    setReadingProgress(project.readingProgress);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Nama project wajib diisi.');
      return;
    }
    setSaving(true);
    setFormError(null);
    const payload: Partial<ProjectItem> = {
      name: name.trim(),
      category,
      description,
      goal,
      priority,
      status,
      deadline,
      estimatedDuration,
      nextAction,
      courseReferences,
      groupMembersRoles,
      authorOrSource,
      readingProgress,
    };

    try {
      if (isSheetsMode && spreadsheetId && accessToken) {
        if (editing) {
          const res = await apiSheetsUpdateProject(
            spreadsheetId,
            accessToken,
            editing.id,
            editing.category,
            payload
          );
          if (res.saved) {
            onProjectUpdated(res.project);
            setActiveCategory(res.project.category);
          }
        } else {
          const res = await apiSheetsCreateProject(spreadsheetId, accessToken, payload);
          if (res.saved) {
            onProjectCreated(res.project);
            setActiveCategory(res.project.category);
          }
        }
      } else {
        if (editing) {
          const updated = await apiUpdateProject(editing.id, payload);
          onProjectUpdated(updated);
          setActiveCategory(updated.category);
        } else {
          const created = await apiCreateProject(payload);
          onProjectCreated(created);
          setActiveCategory(created.category);
        }
      }
      setModalOpen(false);
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) onAuthExpired?.();
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan project.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (project: ProjectItem, nextStatus: ProjectStatus) => {
    setPageError(null);
    try {
      if (isSheetsMode && spreadsheetId && accessToken) {
        const res = await apiSheetsUpdateProject(
          spreadsheetId,
          accessToken,
          project.id,
          project.category,
          { status: nextStatus }
        );
        if (res.saved) onProjectUpdated(res.project);
      } else {
        const updated = await apiUpdateProject(project.id, { status: nextStatus });
        onProjectUpdated(updated);
      }
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) onAuthExpired?.();
      setPageError(err instanceof Error ? err.message : 'Gagal memperbarui status.');
    }
  };

  const handleDelete = async (id: string) => {
    if (isSheetsMode) return;
    setPageError(null);
    try {
      await apiDeleteProject(id);
      onProjectDeleted(id);
      if (expandedId === id) setExpandedId(null);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Gagal menghapus project.');
    }
  };

  const handleAddAssignment = async (course: ProjectItem) => {
    const title = newAssignmentTitle.trim();
    if (!title) return;
    const item: CourseAssignment = {
      id: crypto.randomUUID(),
      title,
      deadline: newAssignmentDue,
      status: 'open',
    };
    const nextAssignments = [...course.assignments, item];
    try {
      if (isSheetsMode && spreadsheetId && accessToken) {
        const res = await apiSheetsUpdateProject(
          spreadsheetId,
          accessToken,
          course.id,
          'course',
          { assignments: nextAssignments }
        );
        if (res.saved) onProjectUpdated(res.project);
      } else {
        const updated = await apiUpdateProject(course.id, { assignments: nextAssignments });
        onProjectUpdated(updated);
      }
      setNewAssignmentTitle('');
      setNewAssignmentDue('');
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) onAuthExpired?.();
      setPageError(err instanceof Error ? err.message : 'Gagal menambahkan assignment.');
    }
  };

  const handleToggleAssignment = async (course: ProjectItem, assignmentId: string) => {
    const nextAssignments = course.assignments.map((a) =>
      a.id === assignmentId
        ? { ...a, status: (a.status === 'completed' ? 'open' : 'completed') as CourseAssignment['status'] }
        : a
    );
    try {
      if (isSheetsMode && spreadsheetId && accessToken) {
        const res = await apiSheetsUpdateProject(
          spreadsheetId,
          accessToken,
          course.id,
          'course',
          { assignments: nextAssignments }
        );
        if (res.saved) onProjectUpdated(res.project);
      } else {
        const updated = await apiUpdateProject(course.id, { assignments: nextAssignments });
        onProjectUpdated(updated);
      }
    } catch (err) {
      if (err instanceof SheetsClientError && err.status === 401) onAuthExpired?.();
      setPageError(err instanceof Error ? err.message : 'Gagal memperbarui assignment.');
    }
  };

  const visibleProjects = projects.filter((p) => p.category === activeCategory);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">
            Academic & Project Hub
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Satu tempat untuk mata kuliah, project pribadi, tugas kelompok, dan daftar bacaan.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreateModal(activeCategory)}
          className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Tambah {PROJECT_CATEGORY_LABELS[activeCategory]}
        </button>
      </header>

      {/* 4 Category Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface p-1">
        {CATEGORIES.map((cat) => {
          const count = projects.filter((p) => p.category === cat).length;
          const active = cat === activeCategory;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`whitespace-nowrap shrink-0 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                active ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {PROJECT_CATEGORY_LABELS[cat]}{' '}
              <span className={`font-mono tabular-nums ${active ? 'text-white/80' : 'text-ink-muted'}`}>
                ({count})
              </span>
            </button>
          );
        })}
      </div>

      {pageError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs text-red-800">
          {pageError}
        </div>
      )}

      {/* List */}
      <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {visibleProjects.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-ink-secondary">
              Belum ada item di kategori {PROJECT_CATEGORY_LABELS[activeCategory]}.
            </p>
            <button
              type="button"
              onClick={() => openCreateModal(activeCategory)}
              className="mt-3 text-xs font-semibold text-[#3647A8] hover:text-[#233282] cursor-pointer"
            >
              + Tambah sekarang
            </button>
          </div>
        ) : (
          visibleProjects.map((project) => {
            const expanded = expandedId === project.id;
            const history = progressLogs.filter((l) => l.projectId === project.id);

            return (
              <div key={project.id} className="p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedId(expanded ? null : project.id);
                      setNewAssignmentTitle('');
                      setNewAssignmentDue('');
                    }}
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left cursor-pointer"
                  >
                    {expanded ? (
                      <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <span className="text-[15px] font-semibold text-ink">{project.name}</span>
                        <span className="text-xs text-ink-muted capitalize">{project.priority} priority</span>
                        {project.deadline && (
                          <span className="font-mono text-xs font-medium text-amber-800 tabular-nums">
                            · Due {formatDateShort(project.deadline)}
                          </span>
                        )}
                        {project.estimatedDuration && (
                          <span className="font-mono text-xs text-ink-muted">
                            · Est. {project.estimatedDuration}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-ink-secondary">
                        {project.nextAction
                          ? `Next action: ${project.nextAction}`
                          : project.goal || project.description || 'Klik untuk melihat detail.'}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 pl-6 sm:pl-0 shrink-0">
                    <select
                      aria-label={`Status untuk ${project.name}`}
                      value={project.status}
                      onChange={(e) => void handleStatusChange(project, e.target.value as ProjectStatus)}
                      className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink"
                    >
                      <option value="planned">Planned</option>
                      <option value="active">Active</option>
                      <option value="on_hold">On Hold</option>
                      <option value="completed">Completed</option>
                    </select>
                    <button
                      type="button"
                      aria-label={`Edit ${project.name}`}
                      onClick={() => openEditModal(project)}
                      className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    {!isSheetsMode && (
                      <button
                        type="button"
                        aria-label={`Hapus ${project.name}`}
                        onClick={() => void handleDelete(project.id)}
                        className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="mt-5 space-y-5 border-t border-line pt-5 pl-0 sm:pl-6">
                    <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                      <div>
                        <div className="text-xs text-ink-muted">Deskripsi</div>
                        <p className="mt-1 text-ink-secondary">{project.description || '—'}</p>
                      </div>
                      <div>
                        <div className="text-xs text-ink-muted">Goal</div>
                        <p className="mt-1 text-ink-secondary">{project.goal || '—'}</p>
                      </div>
                    </div>

                    {project.category === 'course' && (
                      <div className="space-y-3 border-t border-line pt-4">
                        <div>
                          <div className="text-xs text-ink-muted">Materi / Referensi</div>
                          <p className="mt-1 text-sm text-ink-secondary">{project.courseReferences || '—'}</p>
                        </div>
                        <div className="space-y-2">
                          <div className="text-xs font-medium text-ink">Assignments</div>
                          {project.assignments.length === 0 ? (
                            <p className="text-xs text-ink-muted">Belum ada tugas tercatat.</p>
                          ) : (
                            <div className="divide-y divide-line border-t border-b border-line">
                              {project.assignments.map((a) => (
                                <div key={a.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleAssignment(project, a.id)}
                                    className={`text-left cursor-pointer ${
                                      a.status === 'completed'
                                        ? 'line-through text-ink-muted'
                                        : 'text-ink'
                                    }`}
                                  >
                                    {a.title}
                                  </button>
                                  <span className="font-mono text-ink-muted tabular-nums">
                                    {a.deadline ? formatDateShort(a.deadline) : 'Tanpa deadline'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={newAssignmentTitle}
                              onChange={(e) => setNewAssignmentTitle(e.target.value)}
                              placeholder="Tambah assignment baru..."
                              className="min-w-[180px] flex-1 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink"
                            />
                            <input
                              type="date"
                              value={newAssignmentDue}
                              onChange={(e) => setNewAssignmentDue(e.target.value)}
                              className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
                            />
                            <button
                              type="button"
                              onClick={() => void handleAddAssignment(project)}
                              className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-subtle cursor-pointer"
                            >
                              Tambah
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {project.category === 'group' && (
                      <div className="border-t border-line pt-4">
                        <div className="text-xs text-ink-muted">Pembagian Tanggung Jawab Tim</div>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-ink-secondary">
                          {project.groupMembersRoles || 'Belum diinput.'}
                        </p>
                      </div>
                    )}

                    {project.category === 'reading' && (
                      <div className="grid grid-cols-1 gap-4 border-t border-line pt-4 sm:grid-cols-2">
                        <div>
                          <div className="text-xs text-ink-muted">Penulis / Sumber</div>
                          <p className="mt-1 text-sm text-ink-secondary">{project.authorOrSource || '—'}</p>
                        </div>
                        <div>
                          <div className="text-xs text-ink-muted">Progres Baca</div>
                          <p className="mt-1 text-sm text-ink-secondary">{project.readingProgress || '—'}</p>
                        </div>
                      </div>
                    )}

                    {/* Progress History from real confirmed logs */}
                    <div className="space-y-2 border-t border-line pt-4">
                      <div className="text-xs font-medium text-ink">
                        Riwayat Progress ({history.length})
                      </div>
                      {history.length === 0 ? (
                        <p className="text-xs text-ink-muted">
                          Belum ada progress log yang terhubung ke project ini. Gunakan Quick Progress Logger di Dashboard atau menu Progress.
                        </p>
                      ) : (
                        <div className="divide-y divide-line border-t border-line">
                          {history.map((log) => (
                            <div key={log.id} className="py-2.5 text-xs">
                              <div className="text-ink">{log.completedActivity}</div>
                              <div className="mt-0.5 text-ink-muted tabular-nums">
                                {new Date(log.confirmedAt).toLocaleDateString('id-ID')}
                                {log.obstaclesOrRemaining ? ` · Tersisa: ${log.obstaclesOrRemaining}` : ''}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1B2B57]/30 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-line bg-surface-elevated p-6 shadow-xl backdrop-blur-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-ink">
                {editing ? 'Edit Project' : 'Tambah Item Baru'}
              </h2>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-subtle cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Kategori</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ProjectCategory)}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {PROJECT_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Nama Project / Mata Kuliah</label>
                  <input
                    type="text"
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-ink-muted">Deskripsi</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-ink-muted">Goal</label>
                <input
                  type="text"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as ProjectPriority)}
                    className="w-full rounded-lg border border-line bg-canvas px-2.5 py-2 text-xs text-ink"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                    className="w-full rounded-lg border border-line bg-canvas px-2.5 py-2 text-xs text-ink"
                  >
                    <option value="planned">Planned</option>
                    <option value="active">Active</option>
                    <option value="on_hold">On Hold</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Deadline</label>
                  <input
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-2.5 py-2 font-mono text-xs text-ink"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Estimasi</label>
                  <input
                    type="text"
                    value={estimatedDuration}
                    onChange={(e) => setEstimatedDuration(e.target.value)}
                    placeholder="cth. 2j / 45m"
                    className="w-full rounded-lg border border-line bg-canvas px-2.5 py-2 text-xs text-ink"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-ink-muted">Next Action</label>
                <input
                  type="text"
                  value={nextAction}
                  onChange={(e) => setNextAction(e.target.value)}
                  placeholder="Langkah konkret berikutnya"
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              {category === 'course' && (
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Materi / Referensi Mata Kuliah</label>
                  <textarea
                    rows={2}
                    value={courseReferences}
                    onChange={(e) => setCourseReferences(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
              )}

              {category === 'group' && (
                <div className="space-y-1">
                  <label className="text-xs text-ink-muted">Pembagian Tanggung Jawab (input manual)</label>
                  <textarea
                    rows={2}
                    value={groupMembersRoles}
                    onChange={(e) => setGroupMembersRoles(e.target.value)}
                    placeholder="Contoh: Anggota A: data cleaning, Saya: modeling..."
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
              )}

              {category === 'reading' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs text-ink-muted">Penulis / Sumber</label>
                    <input
                      type="text"
                      value={authorOrSource}
                      onChange={(e) => setAuthorOrSource(e.target.value)}
                      className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-ink-muted">Progres Baca</label>
                    <input
                      type="text"
                      value={readingProgress}
                      onChange={(e) => setReadingProgress(e.target.value)}
                      placeholder="cth. Bab 2 / hal. 45"
                      className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                    />
                  </div>
                </div>
              )}

              {formError && (
                <div role="alert" className="text-xs font-medium text-red-700">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-line bg-canvas px-4 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-accent px-5 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Buat Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
